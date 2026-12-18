import type { SearchResult } from '../types';
import { tikhubApiKey } from '../tikhub-key';
import { cachedSearch } from './result-cache';

/**
 * TikHub (https://api.tikhub.io) — 더우인·샤오홍슈·TikTok 검색과 원본 영상 주소.
 * 응답 구조가 엔드포인트·버전마다 달라서, 응답 전체를 훑어 aweme(더우인/TikTok)·note(샤오홍슈) 객체를 찾는다.
 */
const BASE = 'https://api.tikhub.io';
const PER_PLATFORM_QUERIES = 2; // 검색어 수 × 플랫폼 = 요청 수(=비용)

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null;

function walk(v: unknown, fn: (o: Obj) => boolean | void, seen = new Set<unknown>()): void {
  if (!isObj(v) || seen.has(v)) return;
  seen.add(v);
  if (!Array.isArray(v) && fn(v) === true) return; // true = 이 아래는 더 보지 않음
  for (const child of Array.isArray(v) ? v : Object.values(v)) walk(child, fn, seen);
}

const firstUrl = (v: unknown): string | undefined => {
  if (!isObj(v)) return undefined;
  const list = (v as { url_list?: unknown }).url_list;
  return Array.isArray(list) && typeof list[0] === 'string' ? list[0] : undefined;
};

export type Aweme = { id: string; desc: string; author?: string; authorId?: string; cover?: string; duration?: number };

export function extractAwemes(res: unknown): Aweme[] {
  const out = new Map<string, Aweme>();
  walk(res, (o) => {
    const id = o.aweme_id;
    if ((typeof id === 'string' || typeof id === 'number') && (isObj(o.video) || typeof o.desc === 'string')) {
      const key = String(id);
      if (!out.has(key)) {
        const video = isObj(o.video) ? o.video : {};
        const author = isObj(o.author) ? o.author : {};
        const ms = typeof video.duration === 'number' ? video.duration : undefined;
        out.set(key, {
          id: key,
          desc: typeof o.desc === 'string' ? o.desc : '',
          author: typeof author.nickname === 'string' ? author.nickname : undefined,
          authorId: typeof author.unique_id === 'string' && author.unique_id ? author.unique_id : undefined,
          cover: firstUrl(video.cover) ?? firstUrl(video.origin_cover),
          duration: ms === undefined ? undefined : ms > 1000 ? Math.round(ms / 1000) : ms,
        });
      }
      return true;
    }
  });
  return [...out.values()];
}

/** videoUrl·xsecToken: 검색 응답에 이미 들어 있는 재생 주소와 열람 토큰 (상세 API 가 자주 400 이라 이걸로 바로 받는다) */
export type XhsNote = { id: string; title: string; author?: string; cover?: string; videoUrl?: string; xsecToken?: string };

function isXhsVideoNote(o: Obj): boolean {
  const t = o.type ?? o.note_type ?? o.model_type;
  if (t === 'video' || t === '视频' || t === '视频笔记' || t === 1 || t === '1') return true;
  // 검색 응답에 type 없이 video 객체만 있는 경우
  if (isObj(o.video) || isObj(o.video_info) || typeof o.video_url === 'string') return true;
  return false;
}

export function extractXhsNotes(res: unknown): XhsNote[] {
  const out = new Map<string, XhsNote>();
  walk(res, (o) => {
    const rawId = o.id ?? o.note_id;
    const id = typeof rawId === 'string' || typeof rawId === 'number' ? String(rawId) : '';
    const titleRaw = o.title ?? o.display_title ?? o.desc ?? o.desc_html;
    const title = typeof titleRaw === 'string' ? titleRaw : '';
    if (!id || id.length < 8 || !isXhsVideoNote(o)) return;
    if (out.has(id)) return true;
    const user = isObj(o.user) ? o.user : {};
    const images = Array.isArray(o.images_list) ? o.images_list : Array.isArray(o.images) ? o.images : [];
    const cover =
      (isObj(images[0]) && typeof (images[0] as Obj).url === 'string' ? String((images[0] as Obj).url) : undefined)
      ?? (isObj(o.cover) && typeof o.cover.url === 'string' ? o.cover.url : undefined)
      ?? (isObj(o.cover) && typeof o.cover.url_default === 'string' ? o.cover.url_default : undefined)
      ?? (typeof o.cover === 'string' ? o.cover : undefined)
      ?? (isObj(o.video) ? firstUrl((o.video as Obj).cover) : undefined);
    const author =
      typeof user.nickname === 'string' ? user.nickname
        : typeof user.nick_name === 'string' ? user.nick_name
          : undefined;
    const xsecToken = typeof o.xsec_token === 'string' && o.xsec_token ? o.xsec_token : undefined;
    out.set(id, { id, title: title || '샤오홍슈 영상', author, cover, videoUrl: findXhsVideoUrl(o), xsecToken });
    return true;
  });
  return [...out.values()];
}

/** 더우인·TikTok 상세 응답에서 워터마크 없는 재생 주소(play_addr) */
export function findPlayUrl(res: unknown): string | undefined {
  return findPlayUrls(res)[0];
}

/** 같은 영상의 미러 주소 전부 (H.264 우선). 첫 주소가 막혀도 다음 주소로 받을 수 있게 */
function findPlayUrls(res: unknown): string[] {
  const urls: string[] = [];
  const add = (v: unknown) => {
    const list = isObj(v) ? (v as { url_list?: unknown }).url_list : undefined;
    if (Array.isArray(list)) for (const u of list) if (typeof u === 'string' && u && !urls.includes(u)) urls.push(u);
  };
  walk(res, (o) => {
    if (!o.play_addr && !o.play_addr_h264) return;
    add(o.play_addr_h264);
    add(o.play_addr);
    return true;
  });
  return urls;
}

/** 샤오홍슈 영상 노트 상세 응답에서 mp4 주소 */
export function findXhsVideoUrl(res: unknown): string | undefined {
  let found: string | undefined;
  // H.265 는 PC 브라우저에서 검정 화면이 나오는 경우가 많아 H.264 스트림을 먼저 찾는다
  walk(res, (o) => {
    if (found) return true;
    if (Array.isArray(o.h264)) {
      const hit = (o.h264 as unknown[]).find((x) => isObj(x) && typeof (x as Obj).master_url === 'string' && (x as Obj).master_url);
      if (hit) { found = (hit as Obj).master_url as string; return true; }
    }
  });
  if (!found) walk(res, (o) => {
    if (found) return true;
    if (typeof o.master_url === 'string' && o.master_url) { found = o.master_url; return true; }
  });
  if (!found) {
    walk(res, (o) => {
      if (found) return true;
      if (typeof o.url === 'string' && /\.mp4(\?|$)|sns-video/.test(o.url)) { found = o.url; return true; }
    });
  }
  return found;
}

export function parseContentId(url: string): { platform: 'douyin' | 'tiktok' | 'xiaohongshu'; id: string } | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const h = u.hostname;
  if (/(^|\.)douyin\.com$/.test(h)) {
    const m = u.pathname.match(/\/(?:video|note|shipin)\/(\d+)/) ?? null;
    const q = u.searchParams.get('modal_id');
    return m ? { platform: 'douyin', id: m[1] } : q ? { platform: 'douyin', id: q } : null;
  }
  if (/(^|\.)tiktok\.com$/.test(h)) {
    const m = u.pathname.match(/\/video\/(\d+)/);
    return m ? { platform: 'tiktok', id: m[1] } : null;
  }
  if (/(^|\.)xiaohongshu\.com$/.test(h)) {
    const m = u.pathname.match(/\/(?:explore|discovery\/item)\/([0-9a-f]{16,})/i);
    return m ? { platform: 'xiaohongshu', id: m[1] } : null;
  }
  return null;
}

function key(): string | undefined {
  return tikhubApiKey() || undefined;
}

export class TikhubError extends Error {
  constructor(public status: number, body: string) {
    super(`TikHub ${status}: ${body}`);
  }
}

const LABEL = { douyin: '더우인', xiaohongshu: '샤오홍슈', tiktok: 'TikTok' } as const;

function warningFor(platform: keyof typeof LABEL, e: unknown): string {
  return `${LABEL[platform]}: TikHub ${tikhubReason(e)}`;
}

/** TikHub 오류 본문에서 짧은 이유 한 줄 (다음에 원인을 알 수 있게) */
function tikhubDetail(message: string): string {
  const m = message.match(/"(?:message_zh|message|msg)"\s*:\s*"([^"]{1,80})/);
  return m ? ` (TikHub: ${m[1]})` : '';
}

/** TikHub 오류를 사용자에게 보여 줄 한국어 이유로 바꾼다 */
export function tikhubReason(e: unknown): string {
  const status = e instanceof TikhubError ? e.status : 0;
  const detail = e instanceof Error ? e.message : '';
  return status === 402 ? '잔액이 부족합니다 (유료 충전 필요)'
    : /expired|过期|만료/i.test(detail) ? 'API 키가 만료되었습니다. TikHub에서 새 키를 발급받아 설정에 다시 저장하세요'
    : status === 401 || status === 403 ? 'API 키를 거부했습니다. 설정의 TikHub 키를 다시 확인하고 저장한 뒤 다시 검색하세요'
    : status === 400 ? `일시 오류(400). TikHub 중국 서버가 잠시 응답하지 못했습니다${tikhubDetail(detail)}. 다른 플랫폼 결과로 진행하거나 잠시 후 「다시 찾기」를 누르세요 (이미 찾은 결과는 다시 돈을 내지 않습니다)`
    : `요청 실패 (${status || (e instanceof Error ? e.message.slice(0, 60) : '알 수 없음')})`;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 400·429·5xx 는 TikHub 쪽 일시 장애. 키·잔액 문제(401·402·403)는 다시 해도 똑같이 실패한다. */
const TRANSIENT = (e: unknown) => !(e instanceof TikhubError) || e.status === 400 || e.status === 429 || e.status >= 500;
/** 일시 장애 뒤 다음 요청까지 쉬는 시간 (TikHub 서버가 숨 돌릴 틈) */
const PAUSE_AFTER_FAIL_MS = 1200;

/** 요청 1번 = 비용 1번. 여기서 다시 시도하지 않는다 (재시도로 요청 수가 늘지 않게). */
async function call(pathAndQuery: string, init?: { body: unknown }): Promise<unknown> {
  const res = await fetch(`${BASE}${pathAndQuery}`, {
    method: init ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${key()}`, 'content-type': 'application/json' },
    body: init ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) throw new TikhubError(res.status, (await res.text().catch(() => '')).slice(0, 300));
  return res.json();
}

/**
 * 검색어를 동시에 보내지 않고 차례로 보낸다. 요청 수는 검색어 수 그대로(추가 비용 없음).
 * 일시 장애로 실패하면 잠깐 쉬었다가 다음 검색어를 보내서, 남은 칸이 사실상 재시도 역할을 한다.
 * 성공한 검색어는 6시간 보관해 「다시 찾기」 때 다시 돈을 내지 않는다.
 * 하나라도 성공하면 그 결과를, 전부 실패하면 마지막 오류를 던진다.
 */
async function runKeywordsInTurn(
  platform: keyof typeof LABEL,
  keywords: string[],
  search: (keyword: string) => Promise<SearchResult[]>,
): Promise<SearchResult[]> {
  const out: SearchResult[] = [];
  let lastErr: unknown;
  let anyOk = false;
  for (const keyword of keywords) {
    try {
      out.push(...(await cachedSearch(`tikhub:${platform}`, keyword, () => search(keyword))));
      anyOk = true;
    } catch (e) {
      lastErr = e;
      if (!TRANSIENT(e)) break; // 키·잔액 문제: 남은 검색어도 똑같이 실패하니 돈 쓰지 않고 멈춘다
      await sleep(PAUSE_AFTER_FAIL_MS);
    }
  }
  if (!anyOk && lastErr) throw lastErr;
  return out;
}

/**
 * TikHub 샤오홍슈 검색 (검색어 1개). 결과가 비거나 일시 장애면 다른 조합으로 최대 3번.
 * 예전(조합마다 2번씩, 최대 6번)보다 요청이 적다.
 */
async function searchXhsNotesOnce(keyword: string): Promise<SearchResult[]> {
  const attempts: Array<Record<string, string | number>> = [
    // 공식 가이드 기본값: source=explore_feed, note_type=不限
    { keyword, page: 1, sort_type: 'general', note_type: '不限', source: 'explore_feed', ai_mode: 0 },
    { keyword, page: 1, sort_type: 'general', note_type: '视频笔记', source: 'explore_feed', ai_mode: 0 },
    { keyword, page: 1, sort_type: 'popularity_descending', note_type: '不限', source: 'explore_feed' },
  ];
  let lastErr: unknown;
  for (const [i, params] of attempts.entries()) {
    if (i > 0 && lastErr) await sleep(PAUSE_AFTER_FAIL_MS);
    try {
      const res = await call(`/api/v1/xiaohongshu/app_v2/search_notes?${qs(params)}`);
      const notes = extractXhsNotes(res);
      if (notes.length) {
        return notes.map((n) => ({
          platform: 'xiaohongshu' as const,
          url: `https://www.xiaohongshu.com/explore/${n.id}${n.xsecToken ? `?xsec_token=${encodeURIComponent(n.xsecToken)}` : ''}`,
          title: n.title || '샤오홍슈 영상',
          thumbnail: n.cover,
          author: n.author,
          directUrl: n.videoUrl,
        }));
      }
    } catch (e) {
      lastErr = e;
      if (!TRANSIENT(e)) break; // 키·잔액 문제는 다른 조합도 똑같이 실패
    }
  }
  if (lastErr) throw lastErr;
  return [];
}

const qs = (o: Record<string, string | number>) => new URLSearchParams(Object.entries(o).map(([k, v]) => [k, String(v)])).toString();

export type CnQueries = { douyin: string[]; xiaohongshu: string[]; tiktok: string[] };

/** TikHub로 더우인·샤오홍슈·TikTok을 검색한다. 키가 없으면 빈 결과, 실패한 검색은 건너뛴다. */
export async function searchTikhub(q: CnQueries, onWarn?: (message: string) => void): Promise<SearchResult[]> {
  if (!key()) {
    onWarn?.('더우인·샤오홍슈·TikTok: 설정에 저장한 TikHub 키를 아직 못 받았습니다. 설정에서 한 번 더 저장한 뒤 다시 검색하세요.');
    return [];
  }
  const tag = <T>(platform: keyof typeof LABEL, p: Promise<T>) => p.catch((e) => { throw Object.assign(new Error(), { platform, cause: e }); });
  // 플랫폼끼리는 동시에, 한 플랫폼 안의 검색어는 차례로 (runKeywordsInTurn)
  const jobs: Promise<SearchResult[]>[] = [
    tag('douyin', runKeywordsInTurn('douyin', q.douyin.slice(0, PER_PLATFORM_QUERIES), async (keyword) => {
      const res = await call('/api/v1/douyin/search/fetch_video_search_v2', {
        body: { keyword, cursor: 0, sort_type: '0', publish_time: '0', filter_duration: '0-1', content_type: '1', search_id: '' },
      });
      return extractAwemes(res).map((a) => ({
        platform: 'douyin' as const, url: `https://www.douyin.com/video/${a.id}`, title: a.desc || '더우인 영상', thumbnail: a.cover, author: a.author,
      }));
    })),
    tag('xiaohongshu', runKeywordsInTurn('xiaohongshu', q.xiaohongshu.slice(0, PER_PLATFORM_QUERIES), searchXhsNotesOnce)),
    tag('tiktok', runKeywordsInTurn('tiktok', q.tiktok.slice(0, PER_PLATFORM_QUERIES), async (keyword) => {
      const res = await call(`/api/v1/tiktok/app/v3/fetch_video_search_result?${qs({ keyword, offset: 0, count: 20, sort_type: 0, publish_time: 0 })}`);
      return extractAwemes(res).map((a) => ({
        platform: 'tiktok' as const, url: `https://www.tiktok.com/@${a.authorId ?? 'user'}/video/${a.id}`, title: a.desc || 'TikTok 영상', thumbnail: a.cover, author: a.author,
      }));
    })),
  ];
  const settled = await Promise.allSettled(jobs);
  const warned = new Set<string>();
  return settled.flatMap((s) => {
    if (s.status === 'rejected') {
      const { platform, cause } = s.reason as { platform: keyof typeof LABEL; cause: unknown };
      const w = warningFor(platform, cause);
      if (!warned.has(w)) { warned.add(w); onWarn?.(w); console.error('[tikhub search]', w, cause instanceof Error ? cause.message : cause); }
      return [];
    }
    return s.value;
  });
}

/** 더우인·TikTok·샤오홍슈 URL → 내려받을 수 있는 원본 mp4 주소 (+ CDN이 요구하는 Referer) */
export async function resolveDirectVideoUrl(url: string): Promise<{ url: string; urls?: string[]; referer: string } | null> {
  const c = parseContentId(url);
  if (!c || !key()) return null;
  if (c.platform === 'douyin') {
    let urls = findPlayUrls(await call(`/api/v1/douyin/app/v3/fetch_one_video?${qs({ aweme_id: c.id })}`).catch(() => null));
    if (!urls.length) urls = findPlayUrls(await call(`/api/v1/douyin/web/fetch_one_video?${qs({ aweme_id: c.id })}`));
    return urls.length ? { url: urls[0]!, urls, referer: 'https://www.douyin.com/' } : null;
  }
  if (c.platform === 'tiktok') {
    const u = findPlayUrl(await call(`/api/v1/tiktok/app/v3/fetch_one_video?${qs({ aweme_id: c.id })}`));
    return u ? { url: u, referer: 'https://www.tiktok.com/' } : null;
  }
  // 샤오홍슈: app_v2 상세가 400 을 자주 내서, 실패하면 web_v3 상세(검색 결과의 xsec_token 필요)로 한 번 더
  let u: string | undefined;
  try {
    u = findXhsVideoUrl(await call(`/api/v1/xiaohongshu/app_v2/get_video_note_detail?${qs({ note_id: c.id })}`));
  } catch (e) {
    const token = xsecTokenOf(url);
    if (!token) throw e;
    u = findXhsVideoUrl(await call(`/api/v1/xiaohongshu/web_v3/fetch_note_detail?${qs({ note_id: c.id, xsec_token: token })}`));
  }
  return u ? { url: u, referer: 'https://www.xiaohongshu.com/' } : null;
}

/** 샤오홍슈 주소의 ?xsec_token= (검색 결과에서 붙여 둔 열람 토큰) */
function xsecTokenOf(url: string): string | undefined {
  try { return new URL(url).searchParams.get('xsec_token') || undefined; } catch { return undefined; }
}
