import type { Platform } from '../types';

/**
 * 사용자가 붙여 넣은 글에서 영상 링크를 골라 쓸 수 있는 주소로 바꾼다.
 * - 앱 "링크 복사"는 `3.07 复制打开抖音… https://v.douyin.com/xxx/ …` 처럼 글이 섞여 온다 → 링크만 뽑는다
 * - 짧은 링크(v.douyin.com, xhslink.com, vt.tiktok.com …)는 따라가서 진짜 영상 주소로 바꾼다 (무료, TikHub 안 씀)
 */

export type LinkFail = { link: string; reason: string };
export type GoodLink = { platform: Platform; url: string };

const MAX_LINKS = 10;

/** 글 속 링크들 (https:// 가 없는 xhslink.com/… 같은 것도). 중복·뒤 문장부호 제거.
 *  한글·한자는 링크에 쓰이지 않으니, 띄어쓰기 없이 붙어 있어도 거기서 끊는다 */
export function extractLinks(text: string): string[] {
  const found = text.match(/(?:https?:\/\/|\b(?:www\.|m\.|v\.|vt\.|vm\.)?(?:douyin|iesdouyin|xiaohongshu|rednote|xhslink|tiktok|youtube|youtu|instagram)\.(?:com|be)\/)[^\s"'<>，。！？、；：（）【】「」《》ㄱ-ㆎ가-힣一-鿿]+/gi) ?? [];
  const out: string[] = [];
  for (let raw of found) {
    raw = raw.replace(/[),.!?;:'"\]]+$/, '');
    const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    if (!out.includes(url)) out.push(url);
  }
  return out.slice(0, MAX_LINKS);
}

const SHORT_HOSTS = /^(v\.douyin\.com|xhslink\.com|www\.xhslink\.com|vt\.tiktok\.com|vm\.tiktok\.com)$/i;
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

export const isShortLink = (url: string) => {
  try { return SHORT_HOSTS.test(new URL(url).hostname); } catch { return false; }
};

/** 짧은 링크 → 진짜 주소. 짧은 링크 주소에서만 따라가고(다른 곳은 열지 않음), 최대 5번 */
export async function expandShortLink(url: string): Promise<string | null> {
  let cur = url;
  for (let i = 0; i < 5 && isShortLink(cur); i++) {
    const res = await fetch(cur, { redirect: 'manual', headers: { 'user-agent': UA }, signal: AbortSignal.timeout(10_000) }).catch(() => null);
    if (!res) return null;
    const loc = res.headers.get('location');
    if (loc) { cur = new URL(loc, cur).toString(); continue; }
    // 일부 짧은 링크는 302 대신 페이지 안에서 옮겨 간다 → 페이지 속 영상 주소를 찾는다
    const html = res.ok ? await res.text().catch(() => '') : '';
    const inPage = html.match(/https?:(?:\\?\/){2}(?:www\.)?(?:xiaohongshu\.com|rednote\.com|iesdouyin\.com|douyin\.com|tiktok\.com)[^"'<>\s]+/i)?.[0];
    return inPage ? inPage.replace(/\\\//g, '/').replace(/\\u0026|&amp;/gi, '&') : null;
  }
  return isShortLink(cur) ? null : cur;
}

/** 진짜 주소 → 플랫폼과 우리가 쓰는 모양의 주소. 영상 화면 주소가 아니면 null */
export function normalizeLink(url: string): GoodLink | null {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  const h = u.hostname.toLowerCase();
  if (/(^|\.)(douyin|iesdouyin)\.com$/.test(h)) {
    const m = u.pathname.match(/\/(?:share\/)?(video|note|slides)\/(\d{8,})/);
    const id = m?.[2] ?? u.searchParams.get('modal_id') ?? u.searchParams.get('vid');
    if (!id || !/^\d{8,}$/.test(id)) return null;
    return { platform: 'douyin', url: `https://www.douyin.com/${m?.[1] === 'note' ? 'note' : 'video'}/${id}` };
  }
  // rednote.com = 샤오홍슈 해외판. 글 번호가 같아 본 주소로 바꿔 씀
  if (/(^|\.)(xiaohongshu|rednote)\.com$/.test(h)) {
    // 로그인 안 된 PC 등에서 뜨는 404 화면 주소에는 원래 영상 주소가 redirectPath 로 들어 있다
    const moved = u.pathname.startsWith('/404') && u.searchParams.get('redirectPath');
    if (moved) return normalizeLink(/^https?:/i.test(moved) ? moved : `https://www.xiaohongshu.com/${moved.replace(/^\/+/, '')}`);
    // 검색 결과(search_result)·프로필(user/profile/작성자)에서 연 영상 주소도 끝에 글 번호가 있다
    const m = u.pathname.match(/\/(?:explore|discovery\/item|items?|search_result|user\/profile\/[0-9a-f]+)\/([0-9a-f]{16,})/i);
    if (!m) return null;
    // xsec_token 은 남긴다 (없으면 상세 정보를 못 받는 경우가 있다)
    const token = u.searchParams.get('xsec_token');
    return { platform: 'xiaohongshu', url: `https://www.xiaohongshu.com/explore/${m[1]}${token ? `?xsec_token=${encodeURIComponent(token)}` : ''}` };
  }
  if (/(^|\.)tiktok\.com$/.test(h)) {
    const m = u.pathname.match(/^\/(@[^/]+)\/(?:video|photo)\/(\d+)/) ?? u.pathname.match(/\/video\/(\d+)/);
    if (!m) return null;
    return { platform: 'tiktok', url: m.length === 3 ? `https://www.tiktok.com/${m[1]}/video/${m[2]}` : `https://www.tiktok.com/@user/video/${m[1]}` };
  }
  if (/(^|\.)instagram\.com$/.test(h)) {
    const m = u.pathname.match(/^\/(?:[^/]+\/)?(reel|reels|p|tv)\/([\w-]+)/);
    if (!m) return null;
    return { platform: 'instagram', url: `https://www.instagram.com/${m[1] === 'p' ? 'p' : 'reel'}/${m[2]}/` };
  }
  if (/(^|\.)(youtube\.com|youtu\.be)$/.test(h)) {
    // media/ytdlp 의 normalizeYoutubeUrl 과 같은 규칙 (테스트에서 무거운 모듈을 안 불러오려고 여기 둔다)
    const host = h.replace(/^(www\.|m\.|music\.)/, '');
    const id = host === 'youtu.be' ? u.pathname.slice(1).split('/')[0]
      : u.pathname === '/watch' ? u.searchParams.get('v') : u.pathname.match(/^\/(shorts|embed|live)\/([^/?#]+)/)?.[2];
    return id && /^[\w-]{6,}$/.test(id) ? { platform: 'youtube', url: `https://www.youtube.com/watch?v=${id}` } : null;
  }
  return null;
}

/**
 * 첫 화면에 넣은 글 → 시작할 영상 주소. 링크가 없으면 null.
 * 더우인·샤오홍슈는 공유 문구·짧은 링크·해외판 주소를 영상 주소로 바꾸고, 다른 곳은 넣은 주소 그대로 쓴다
 */
export async function readStartUrl(text: string): Promise<string | null> {
  const link = extractLinks(text)[0];
  if (!link) return null;
  if (/^https?:\/\/([^/]+\.)?(douyin|iesdouyin|xiaohongshu|rednote|xhslink)\.com\//i.test(link)) {
    const real = await expandShortLink(link);
    return (real && normalizeLink(real)?.url) || link;
  }
  return /^https?:\/\/\S+$/.test(text.trim()) ? text.trim() : link;
}

/** 샤오홍슈 검색 화면 주소. 해외판(rednote.com)은 화면이 한국어로 나오고 구글 계정으로 로그인할 수 있다 */
export const xhsSearchUrl = (keyword: string) => `https://www.rednote.com/search_result?keyword=${encodeURIComponent(keyword.trim())}`;

/** 샤오홍슈 로그인 순서 (2026-12-30 rednote.com 로그인 창 기준) */
export const XHS_LOGIN_STEPS = [
  '「샤오홍슈에서 직접 찾기」를 누르면 새 창에 로그인 칸이 떠요. 안 뜨면 왼쪽의 빨간 「로그인」을 누르세요.',
  '「Google로 계속하기」를 누르고 평소 쓰는 구글 계정을 고르세요. Apple 계정이나 전화번호로도 할 수 있어요.',
  '처음이면 가입 안내가 나올 수 있어요. 화면에 나오는 대로 마치세요.',
  '검색 결과가 보이면 위쪽의 「동영상」을 눌러 영상만 보세요. 검색 결과가 안 보이면 「샤오홍슈에서 직접 찾기」를 다시 누르세요.',
];

export const LINK_HELP = '더우인·샤오홍슈·TikTok·유튜브·인스타그램 영상 링크만 넣을 수 있어요.';

/** 붙여 넣은 글 → 쓸 수 있는 링크들과 못 쓰는 링크들 (짧은 링크는 따라가서 바꾼다) */
export async function readLinks(text: string): Promise<{ good: GoodLink[]; failed: LinkFail[] }> {
  const links = extractLinks(text);
  if (!links.length) return { good: [], failed: [{ link: text.trim().slice(0, 60), reason: `링크를 찾지 못했어요. ${LINK_HELP}` }] };
  const read = await Promise.all(links.map(async (link): Promise<GoodLink | LinkFail> => {
    const real = isShortLink(link) ? await expandShortLink(link) : link;
    if (!real) return { link, reason: '짧은 링크를 열지 못했어요. 앱에서 링크를 다시 복사해 넣어 주세요.' };
    const n = normalizeLink(real);
    if (n) return n;
    const known = /(douyin|xiaohongshu|rednote|xhslink|tiktok|youtube|youtu\.be|instagram)\./i.test(real);
    return { link, reason: known ? '영상 화면의 링크가 아니에요. 영상을 연 화면에서 링크를 복사해 주세요. (프로필·검색 화면 링크는 안 돼요)' : LINK_HELP };
  }));
  // 붙여 넣은 순서대로, 같은 영상은 한 번만
  const good: GoodLink[] = [];
  const failed: LinkFail[] = [];
  for (const r of read) {
    if ('reason' in r) failed.push(r);
    else if (!good.some((g) => g.url === r.url)) good.push(r);
  }
  return { good, failed };
}
