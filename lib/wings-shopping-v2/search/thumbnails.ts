import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import type { SearchResult } from '../types';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36';

function ogImage(html: string): string | undefined {
  const m = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)
    ?? html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
  return m ? m[1].replace(/&amp;/g, '&') : undefined;
}

/** 틱톡 영상 페이지 안의 표지 주소 ("cover":"https:\u002F\u002F...") */
export function tiktokPageCover(html: string): string | undefined {
  const m = html.match(/"(?:originCover|cover)":"(https:[^"]+)"/);
  return m ? m[1].replace(/\\u002F/gi, '/').replace(/\\u0026/gi, '&').replace(/\\\//g, '/') : undefined;
}

/**
 * 틱톡 영상 주소로 지금 유효한 썸네일 주소를 받는다 (무료). 틱톡 썸네일 주소는 몇 시간 뒤 만료된다.
 * oEmbed 가 thumbnail_url 을 더는 주지 않을 때가 있어, 없으면 영상 페이지에서 표지 주소를 읽는다.
 */
async function tiktokOembedThumb(videoUrl: string): Promise<string | undefined> {
  try {
    const res = await fetch(`https://www.tiktok.com/oembed?url=${encodeURIComponent(videoUrl)}`, { signal: AbortSignal.timeout(10_000) });
    if (res.ok) {
      const d = (await res.json()) as { thumbnail_url?: string };
      if (d.thumbnail_url) return d.thumbnail_url;
    }
  } catch {
    /* 아래 페이지에서 찾기 */
  }
  try {
    const res = await fetch(videoUrl, { headers: { 'user-agent': UA, 'accept-language': 'ko' }, signal: AbortSignal.timeout(12_000) });
    return res.ok ? tiktokPageCover(await res.text()) : undefined;
  } catch {
    return undefined;
  }
}

/** 썸네일 확보: 이미 있으면 그대로 → TikTok oEmbed → 페이지 og:image → 없음 */
export async function resolveThumbnail(r: SearchResult): Promise<string | undefined> {
  if (r.thumbnail) return r.thumbnail;
  try {
    if (r.platform === 'tiktok') {
      const t = await tiktokOembedThumb(r.url);
      if (t) return t;
    }
    const res = await fetch(r.url, { headers: { 'user-agent': UA, 'accept-language': 'ko' }, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return undefined;
    return ogImage(await res.text());
  } catch {
    return undefined;
  }
}

/**
 * 브라우저가 못 여는 썸네일 주소를 고친다.
 * - 샤오홍슈는 주소에 format/heif 를 넣어 HEIF 로 준다 → 크롬이 못 그려 검은 칸이 된다. jpg 로 달라고 바꾼다
 * - http 주소 → https
 */
export function fixThumbUrl(url: string): string {
  let u = url.trim().replace(/^http:\/\//i, 'https://');
  if (/(xhscdn|rednotecdn)\./i.test(u)) u = u.replace(/\/format\/(heif|heic|avif)\//i, '/format/jpg/');
  return u;
}

const IMAGE_EXT: Record<string, string> = { 'image/jpeg': '.jpg', 'image/jpg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };

/**
 * 썸네일 이미지를 받는다. 더우인 CDN 은 한국에서 가끔 응답이 없어서 짧게 끊고 다시 시도하고,
 * 리퍼러를 붙이면 막히는 곳이 있어 두 번째부터는 리퍼러 없이 받는다. 브라우저가 그릴 수 있는 형식만 돌려준다.
 */
export async function fetchThumbImage(url: string, attempts = 3): Promise<{ body: Buffer; type: string } | null> {
  let u: URL;
  try {
    u = new URL(fixThumbUrl(url));
  } catch {
    return null;
  }
  if (u.protocol !== 'https:') return null;
  for (let i = 0; i < attempts; i++) {
    try {
      const headers: Record<string, string> = { 'user-agent': UA, accept: 'image/webp,image/jpeg,image/png,image/*;q=0.8' };
      if (i === 0) headers.referer = `${u.protocol}//${u.hostname}/`;
      const res = await fetch(u, { headers, signal: AbortSignal.timeout(10_000) });
      const type = (res.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
      if (res.status === 403 || res.status === 404 || res.status === 410) return null; // 만료·삭제: 다시 해도 같다
      if (res.ok && IMAGE_EXT[type]) return { body: Buffer.from(await res.arrayBuffer()), type };
    } catch {
      /* 시간 초과·연결 끊김: 다시 시도 */
    }
  }
  return null;
}

/** 틱톡 페이지 요청은 한 번에 하나씩 (여러 장을 한꺼번에 물으면 틱톡이 서버를 잠시 막는다) */
let tiktokQueue: Promise<unknown> = Promise.resolve();
const tiktokFailedAt = new Map<string, number>();
const TIKTOK_RETRY_MS = 15 * 60_000;
function queuedTiktokThumb(videoUrl: string): Promise<string | undefined> {
  const failed = tiktokFailedAt.get(videoUrl);
  if (failed && Date.now() - failed < TIKTOK_RETRY_MS) return Promise.resolve(undefined);
  const run = tiktokQueue.then(async () => {
    const thumb = await tiktokOembedThumb(videoUrl);
    if (!thumb) {
      if (tiktokFailedAt.size > 5000) tiktokFailedAt.clear();
      tiktokFailedAt.set(videoUrl, Date.now());
    }
    await new Promise((r) => setTimeout(r, 200));
    return thumb;
  });
  tiktokQueue = run.catch(() => undefined);
  return run;
}

/** 만료된 썸네일 대신 쓸 새 주소 (틱톡: 영상 페이지, 유튜브: 고정 주소). 못 구하면 undefined */
export async function freshThumbUrl(videoUrl: string): Promise<string | undefined> {
  try {
    const u = new URL(videoUrl);
    if (/tiktok\.com$/i.test(u.hostname)) return await queuedTiktokThumb(videoUrl);
    const yt = u.hostname.includes('youtu') ? (u.searchParams.get('v') ?? u.pathname.match(/\/(?:shorts|embed)\/([\w-]{6,})|^\/([\w-]{6,})$/)?.slice(1).find(Boolean)) : undefined;
    if (yt) return `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`;
  } catch {
    /* 주소가 아니면 없음 */
  }
  return undefined;
}

/**
 * 검색할 때 썸네일을 프로젝트 폴더에 저장한다. 틱톡·더우인 썸네일 주소는 몇 시간~며칠 뒤 만료돼
 * 나중에 다시 열면 검은 칸이 되므로, 저장해 둔 파일을 보여 준다. 저장한 파일 경로(프로젝트 기준)를 돌려준다.
 */
export async function saveThumbnail(projectDir: string, r: SearchResult): Promise<string | undefined> {
  if (!r.thumbnail) return undefined;
  const img = await fetchThumbImage(r.thumbnail);
  if (!img) return undefined;
  const name = `thumbs/${createHash('sha1').update(r.url).digest('hex').slice(0, 16)}${IMAGE_EXT[img.type]}`;
  await fs.mkdir(path.join(projectDir, 'thumbs'), { recursive: true });
  await fs.writeFile(path.join(projectDir, name), img.body);
  return name;
}

/** 서버가 대신 받아 준 썸네일 보관함 (같은 영상은 한 번만 받는다). 데이터 폴더 옆 thumb-cache */
const CACHE_DIR = process.env.WINGS_SHOPPING_V2_DATA_DIR?.trim()
  ? path.join(path.dirname(path.resolve(process.env.WINGS_SHOPPING_V2_DATA_DIR.trim())), 'thumb-cache')
  : path.join(process.cwd(), 'data', 'thumb-cache');
const TYPE_OF_EXT: Record<string, string> = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif' };
const cacheBase = (key: string) => path.join(CACHE_DIR, createHash('sha1').update(key).digest('hex'));

export async function readThumbCache(key: string): Promise<{ body: Buffer; type: string } | null> {
  const base = cacheBase(key);
  for (const ext of Object.keys(TYPE_OF_EXT)) {
    const body = await fs.readFile(base + ext).catch(() => null);
    if (body) return { body, type: TYPE_OF_EXT[ext]! };
  }
  return null;
}

export async function writeThumbCache(key: string, img: { body: Buffer; type: string }): Promise<void> {
  await fs.mkdir(CACHE_DIR, { recursive: true });
  await fs.writeFile(cacheBase(key) + IMAGE_EXT[img.type], img.body);
  if (Date.now() - lastPrune > 6 * 3600_000) { lastPrune = Date.now(); void pruneThumbCache(); }
}

/** 30일 넘은 보관 썸네일은 지운다 (디스크가 끝없이 차지 않게) */
let lastPrune = 0;
async function pruneThumbCache(): Promise<void> {
  const old = Date.now() - 30 * 86400_000;
  for (const name of await fs.readdir(CACHE_DIR).catch(() => [] as string[])) {
    const file = path.join(CACHE_DIR, name);
    const st = await fs.stat(file).catch(() => null);
    if (st && st.mtimeMs < old) await fs.rm(file, { force: true }).catch(() => undefined);
  }
}
