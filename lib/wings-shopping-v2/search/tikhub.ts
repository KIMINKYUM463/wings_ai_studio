import type { SearchResult } from '../types';
import { bestBitRates } from './bit-rate';
import { tikhubApiKey } from '../tikhub-key';
import { cachedSearch } from './result-cache';
import { SABANG_ONLY, sabangOn, sabangReason, searchApiFetch } from '@/lib/sabang';
import { freeLinkVideo } from '@/lib/free-link-video';

/**
 * TikHub (https://api.tikhub.io) — 더우인·샤오홍슈·TikTok 검색과 원본 영상 주소.
 * 응답 구조가 엔드포인트·버전마다 달라서, 응답 전체를 훑어 aweme(더우인/TikTok)·note(샤오홍슈) 객체를 찾는다.
 */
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
    // 앱 응답은 images_list[].url, 웹 응답(web_v3 상세)은 imageList[].urlDefault 처럼 이름이 다르다
    const images = Array.isArray(o.images_list) ? o.images_list : Array.isArray(o.images) ? o.images : Array.isArray(o.imageList) ? o.imageList : Array.isArray(o.image_list) ? o.image_list : [];
    const img0 = isObj(images[0]) ? (images[0] as Obj) : {};
    const imgUrl = [img0.url, img0.urlDefault, img0.url_default, img0.urlPre, img0.url_pre, img0.original].find((v): v is string => typeof v === 'string' && /^https?:/.test(v));
    const cover =
      imgUrl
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
    // 화질: bit_rate 목록(1080p 등)에서 가장 큰 H.264 를 먼저. play_addr 는 보통 720p 이하
    for (const b of bestBitRates(o.bit_rate)) add(b);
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
  if (/(^|\.)(xiaohongshu|rednote)\.com$/.test(h)) {
    const m = u.pathname.match(/\/(?:explore|discovery\/item)\/([0-9a-f]{16,})/i);
    return m ? { platform: 'xiaohongshu', id: m[1] } : null;
  }
  return null;
}

function key(): string | undefined {
  return tikhubApiKey() || (sabangOn() ? SABANG_ONLY : undefined);
}

export class TikhubError extends Error {
  constructor(public status: number, body: string) {
    super(`TikHub ${status}: ${body}`);
  }
}

const LABEL = { douyin: '더우인', xiaohongshu: '샤오홍슈', tiktok: 'TikTok' } as const;

function warningFor(platform: keyof typeof LABEL, e: unknown): string {
  // 사방의 안내문에는 플랫폼 이름이 이미 들어 있다
  const sabang = e instanceof TikhubError ? sabangReason(e.status, e.message) : undefined;
  return sabang ?? `${LABEL[platform]}: TikHub ${tikhubReason(e)}`;
}

/** TikHub 오류를 사용자에게 보여 줄 한국어 이유로 바꾼다 */
export function tikhubReason(e: unknown): string {
  const status = e instanceof TikhubError ? e.status : e instanceof OutOfTime ? 400 : 0;
  const detail = e instanceof Error ? e.message : '';
  return sabangReason(status, detail)
    ?? (status === 402 ? '잔액이 부족합니다 (유료 충전 필요)'
    : /expired|过期|만료/i.test(detail) ? 'API 키가 만료되었습니다. TikHub에서 새 키를 발급받아 설정에 다시 저장하세요'
    : status === 401 || status === 403 ? 'API 키를 거부했습니다. 설정의 TikHub 키를 다시 확인하고 저장한 뒤 다시 검색하세요'
    : status === 400 ? `서버가 지금 응답하지 않습니다(400). 여러 번 다시 시도했지만 실패했습니다. 실패한 요청은 요금이 없습니다. 해결: ① 5~10분 뒤 「다시 찾기」를 누르면 실패한 것만 무료로 다시 찾습니다 ② 급하면 지금 나온 YouTube·TikTok 영상으로 진행하세요 ③ 계속 실패하면 검색어를 더 짧은 중국어로 바꿔 보세요`
    : `요청 실패 (${status || (e instanceof Error ? e.message.slice(0, 60) : '알 수 없음')})`);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 400·429·5xx 는 TikHub 쪽 일시 장애. 키·잔액 문제(401·402·403)는 다시 해도 똑같이 실패한다. */
const TRANSIENT = (e: unknown) => !(e instanceof TikhubError) || e.status === 400 || e.status === 429 || e.status >= 500;
/** 일시 장애 뒤 다음 요청까지 쉬는 시간 (TikHub 서버가 숨 돌릴 틈) */
const PAUSE_AFTER_FAIL_MS = 1200;

/**
 * TikHub 400 응답 본문: "Request failed. Please retry … You won't be charged for this request."
 * 400 은 요금이 없으므로 400 일 때만 잠깐 쉬고 다시 시도한다. 성공한 1번만 돈이 나간다.
 * 다른 오류(키·잔액·5xx 등)는 요금 여부가 확인되지 않아 다시 시도하지 않는다.
 */
const FREE_TRIES = 3;
/** 한 플랫폼에 쓰는 최대 시간. 무료라도 사용자를 오래 기다리게 하지 않는다 */
const PLATFORM_BUDGET_MS = 60_000;
const is400 = (e: unknown) => e instanceof TikhubError && e.status === 400;

class OutOfTime extends Error {}

/** 400 일 때만 무료로 다시 시도 (최대 FREE_TRIES 번, deadline 넘으면 멈춤) */
async function callFree400(deadline: number, pathAndQuery: string, init?: { body: unknown }): Promise<unknown> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < FREE_TRIES; attempt++) {
    if (attempt > 0) {
      const wait = 1500 * attempt;
      if (Date.now() + wait > deadline) break;
      await sleep(wait);
    }
    try {
      return await call(pathAndQuery, init);
    } catch (e) {
      if (!is400(e)) throw e;
      lastErr = e;
    }
  }
  throw lastErr ?? new OutOfTime();
}

/**
 * 더우인 검색 창구들. 앞 창구가 400(무료 실패)이면 다음 창구로 넘어간다.
 * 성공한 창구 1번만 요금이 나가므로 창구를 여러 개 시도해도 비용은 그대로다.
 * 성공했는데 결과가 비면(요금 나감) 다음 창구로 넘어가지 않는다.
 */
const DOUYIN_SEARCHES: Array<{ path: string; body: (keyword: string) => Record<string, unknown> }> = [
  { path: '/api/v1/douyin/search/fetch_video_search_v2', body: (keyword) => ({ keyword, cursor: 0, sort_type: '0', publish_time: '0', filter_duration: '0-1', content_type: '1', search_id: '', backtrace: '' }) },
  { path: '/api/v1/douyin/search/fetch_video_search_v1', body: (keyword) => ({ keyword, cursor: 0, sort_type: '0', publish_time: '0', filter_duration: '0-1', content_type: '1', search_id: '', backtrace: '' }) },
  // 응답에 aweme_id 가 들어 있다고 문서에 적힌 창구만 쓴다. (video_search_v4 는 응답 형식이 문서에 없어
  // 성공(요금)해도 영상을 못 읽고 0개가 될 수 있어 뺐다.)
  { path: '/api/v1/douyin/search/fetch_general_search_v3', body: (keyword) => ({ keyword, offset: 0, page: 1, search_id: '', backtrace: '' }) },
];

/** 성공한 응답 기록 (어느 창구가 몇 개를 줬는지, 0개면 응답 모양). 다음 문제를 바로 찾기 위해 */
function logOk(platform: string, path: string, count: number, res: unknown): void {
  const route = path.split('/').slice(-2).join('/');
  const shape = count ? '' : ` shape=${JSON.stringify(res).slice(0, 300)}`;
  console.log(`[tikhub ok] ${platform} ${route} videos=${count}${shape}`);
}

async function searchDouyinOnce(keyword: string, deadline: number): Promise<SearchResult[]> {
  let lastErr: unknown;
  for (const s of DOUYIN_SEARCHES) {
    if (Date.now() > deadline) break;
    try {
      const res = await callFree400(deadline, s.path, { body: s.body(keyword) });
      const videos = extractAwemes(res);
      logOk('douyin', s.path, videos.length, res);
      return videos.map((a) => ({
        platform: 'douyin' as const, url: `https://www.douyin.com/video/${a.id}`, title: a.desc || '더우인 영상', thumbnail: a.cover, author: a.author,
      }));
    } catch (e) {
      if (!is400(e) && !(e instanceof OutOfTime)) throw e; // 키·잔액 문제: 다른 창구도 똑같이 실패
      lastErr = is400(e) ? e : lastErr;
    }
  }
  throw lastErr ?? new OutOfTime();
}

/** 요청 1번. 재시도는 callFree400(400 전용, 무료)만 한다. */
async function call(pathAndQuery: string, init?: { body: unknown }): Promise<unknown> {
  const res = await searchApiFetch(pathAndQuery, key(), init?.body);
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
  search: (keyword: string, deadline: number) => Promise<SearchResult[]>,
): Promise<SearchResult[]> {
  const out: SearchResult[] = [];
  let lastErr: unknown;
  let anyOk = false;
  const deadline = Date.now() + PLATFORM_BUDGET_MS;
  for (const keyword of keywords) {
    if (Date.now() > deadline && lastErr) break;
    try {
      out.push(...(await cachedSearch(`tikhub:${platform}`, keyword, () => search(keyword, deadline))));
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
 * TikHub 샤오홍슈 검색 (검색어 1개). TikHub 에 샤오홍슈 노트 검색 창구는 이것 하나뿐이다.
 * 400(무료 실패)이면 callFree400 이 다시 시도하고, 그래도 안 되면 다른 조합으로. 결과가 비어도 다른 조합으로.
 */
async function searchXhsNotesOnce(keyword: string, deadline: number): Promise<SearchResult[]> {
  const attempts: Array<Record<string, string | number>> = [
    // 공식 가이드 기본값: source=explore_feed, note_type=不限
    { keyword, page: 1, sort_type: 'general', note_type: '不限', source: 'explore_feed', ai_mode: 0 },
    { keyword, page: 1, sort_type: 'general', note_type: '视频笔记', source: 'explore_feed', ai_mode: 0 },
    { keyword, page: 1, sort_type: 'popularity_descending', note_type: '不限', source: 'explore_feed' },
  ];
  let lastErr: unknown;
  for (const [i, params] of attempts.entries()) {
    if (Date.now() > deadline) break;
    if (i > 0 && lastErr) await sleep(PAUSE_AFTER_FAIL_MS);
    try {
      const res = await callFree400(deadline, `/api/v1/xiaohongshu/app_v2/search_notes?${qs(params)}`);
      const notes = extractXhsNotes(res);
      logOk('xiaohongshu', `app_v2/search_notes#${i + 1}`, notes.length, res);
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
      if (e instanceof OutOfTime) break;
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
    tag('douyin', runKeywordsInTurn('douyin', q.douyin.slice(0, PER_PLATFORM_QUERIES), searchDouyinOnce)),
    tag('xiaohongshu', runKeywordsInTurn('xiaohongshu', q.xiaohongshu.slice(0, PER_PLATFORM_QUERIES), searchXhsNotesOnce)),
    tag('tiktok', runKeywordsInTurn('tiktok', q.tiktok.slice(0, PER_PLATFORM_QUERIES), async (keyword, deadline) => {
      const res = await callFree400(deadline, `/api/v1/tiktok/app/v3/fetch_video_search_result?${qs({ keyword, offset: 0, count: 20, sort_type: 0, publish_time: 0 })}`);
      return extractAwemes(res).map((a) => ({
        platform: 'tiktok' as const, url: `https://www.tiktok.com/@${a.authorId ?? 'user'}/video/${a.id}`, title: a.desc || 'TikTok 영상', thumbnail: a.cover, author: a.author,
      }));
    })),
  ];
  const settled = await Promise.allSettled(jobs);
  const warned = new Set<string>();
  // 오류는 없는데 영상이 0개인 경우도 알려 준다 (예전엔 아무 안내 없이 비어 있었다). TikTok 은 search.ts 가 알려 준다.
  const order: Array<keyof typeof LABEL> = ['douyin', 'xiaohongshu'];
  order.forEach((platform, i) => {
    const s = settled[i];
    if (s?.status === 'fulfilled' && s.value.length === 0 && q[platform].length) {
      const w = `${LABEL[platform]}: 검색은 됐지만 영상을 찾지 못했습니다. 해결: ① 검색어를 더 짧은 중국어 상품명으로 바꿔 「다시 찾기」 ② 지금 나온 YouTube·TikTok 영상으로 진행하세요`;
      warned.add(w); onWarn?.(w); console.error('[tikhub search]', w);
    }
  });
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

/** 더우인·TikTok·샤오홍슈 URL → 내려받을 수 있는 원본 mp4 주소 (+ CDN이 요구하는 Referer). 공개 페이지(무료)를 먼저 본다 */
export async function resolveDirectVideoUrl(url: string, skipFree = false): Promise<{ url: string; urls?: string[]; referer: string } | null> {
  const c = parseContentId(url);
  if (!c) return null;
  const free = skipFree ? null : await freeLinkVideo(url);
  if (free) return { url: free.urls[0]!, urls: free.urls, referer: free.referer };
  if (!key()) return null;
  // 400(무료 실패)만 다시 시도하고 예비 창구로 넘어간다. 키·잔액 오류는 다시 요청하지 않는다
  const deadline = Date.now() + LINK_BUDGET_MS;
  if (c.platform === 'douyin') {
    let urls = findPlayUrls(await callFree400(deadline, `/api/v1/douyin/app/v3/fetch_one_video?${qs({ aweme_id: c.id })}`).catch((e) => { if (is400(e)) return null; throw e; }));
    if (!urls.length) urls = findPlayUrls(await callFree400(deadline, `/api/v1/douyin/web/fetch_one_video?${qs({ aweme_id: c.id })}`));
    return urls.length ? { url: urls[0]!, urls, referer: 'https://www.douyin.com/' } : null;
  }
  if (c.platform === 'tiktok') {
    const urls = findPlayUrls(await callFree400(deadline, `/api/v1/tiktok/app/v3/fetch_one_video?${qs({ aweme_id: c.id })}`));
    return urls.length ? { url: urls[0]!, urls, referer: 'https://www.tiktok.com/' } : null;
  }
  const u = findXhsVideoUrl(await fetchXhsNote(url, c.id, deadline));
  return u ? { url: u, referer: 'https://www.xiaohongshu.com/' } : null;
}

/** 샤오홍슈 상세: 400(무료 실패)이 계속될 때만 다음 창구로 (web_v3 는 주소의 xsec_token 이 있을 때만) */
async function fetchXhsNote(url: string, noteId: string, deadline: number): Promise<unknown> {
  const token = xsecTokenOf(url);
  const paths = [
    `/api/v1/xiaohongshu/app_v2/get_video_note_detail?${qs({ note_id: noteId })}`,
    ...(token ? [`/api/v1/xiaohongshu/web_v3/fetch_note_detail?${qs({ note_id: noteId, xsec_token: token })}`] : []),
    `/api/v1/xiaohongshu/app_v2/get_note_detail?${qs({ note_id: noteId })}`,
  ];
  let lastErr: unknown;
  for (const path of paths) {
    try {
      return await callFree400(deadline, path);
    } catch (e) {
      if (!is400(e)) throw e;
      lastErr = e;
    }
  }
  throw lastErr;
}

/** 링크 정보 가져오기에서 무료 재시도를 이어 가는 최대 시간 */
const LINK_BUDGET_MS = 20_000;

/**
 * 직접 넣은 더우인·샤오홍슈 링크의 정보 (제목·표지·재생 주소). 공개 페이지(무료)를 먼저 보고, 안 되면 요청 1번(유료)으로 다 받아
 * 재생 주소를 저장해 두므로, 나중에 내려받을 때 다시 부르지 않는다. 실패하면 null (링크는 그래도 담는다)
 */
export async function fetchLinkInfo(url: string): Promise<{ title?: string; author?: string; cover?: string; directUrl?: string } | null> {
  const c = parseContentId(url);
  if (!c || c.platform === 'tiktok') return null;
  const free = await freeLinkVideo(url);
  if (free) return { title: free.title, author: free.author, cover: free.cover, directUrl: free.urls[0] };
  if (!key()) return null;
  const deadline = Date.now() + LINK_BUDGET_MS;
  try {
    if (c.platform === 'douyin') {
      const res = await callFree400(deadline, `/api/v1/douyin/app/v3/fetch_one_video?${qs({ aweme_id: c.id })}`);
      const a = extractAwemes(res).find((x) => x.id === c.id) ?? extractAwemes(res)[0];
      return { title: a?.desc || undefined, author: a?.author, cover: a?.cover, directUrl: findPlayUrls(res)[0] };
    }
    const res = await fetchXhsNote(url, c.id, deadline);
    const n = extractXhsNotes(res)[0];
    return { title: n?.title && n.title !== '샤오홍슈 영상' ? n.title : undefined, author: n?.author, cover: n?.cover ?? findXhsImage(res), directUrl: findXhsVideoUrl(res) };
  } catch (e) {
    console.error('[tikhub link]', c.platform, e instanceof Error ? e.message.slice(0, 200) : e);
    return null;
  }
}

/** 응답 어딘가의 첫 샤오홍슈 그림 주소 (표지 칸 이름을 못 찾았을 때). 영상·프로필 사진은 뺀다 */
export function findXhsImage(res: unknown): string | undefined {
  let found: string | undefined;
  walk(res, (o) => {
    if (found) return true;
    for (const v of Object.values(o)) {
      if (typeof v !== 'string' || !/^https?:\/\/[^/]*(xhscdn\.com|xiaohongshu\.com)\//.test(v)) continue;
      if (/avatar|\.mp4|sns-video|stream/i.test(v)) continue;
      if (/sns-webpic|sns-img|ci\.xiaohongshu|picasso|webpic|spectrum|notes_pre_post|!nd_/i.test(v)) { found = v; return true; }
    }
  });
  return found;
}

/** 샤오홍슈 주소의 ?xsec_token= (검색 결과에서 붙여 둔 열람 토큰) */
function xsecTokenOf(url: string): string | undefined {
  try { return new URL(url).searchParams.get('xsec_token') || undefined; } catch { return undefined; }
}
