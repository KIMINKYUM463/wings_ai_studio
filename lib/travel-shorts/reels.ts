// maystudio 8cb9f02 src/lib/reels.ts 에서 가져옴
// (+ public/travel-map.html 의 인기/추이대기 단계, scripts/extract-stay-map.py 의 숙소 집계, TikHub 응답 변환은 여기서 추가)
/**
 * 릴스 스냅샷과 "오늘 터진 릴스" 계산. 순수 함수만 — 수집기(reel-collector.ts)가 채우고, 화면은 computeHot() 결과를 읽는다.
 * node:test 가 직접 불러오므로 `@/` import 를 쓰지 말 것.
 */

const HOUR = 3_600_000;
const HOT_WINDOW_H = 72;
const KEEP_DAYS = 14;
const MAX_SNAPS = 60;

/** [time ms, views, likes, comments] */
export type Snap = [number, number, number, number];

export type StoredReel = {
  code: string;
  account: string;
  caption: string;
  postedAt: number;
  thumb?: string;
  snaps: Snap[];
};

export type ReelStore = {
  reels: Record<string, StoredReel>;
  runs: number;
  lastRun?: number;
  lastError?: string;
  failed?: { account: string; error: string }[];
};

export const emptyReelStore = (): ReelStore => ({ reels: {}, runs: 0 });

/** One media object from Business Discovery (TikHub 응답도 mediaFromTikhub 로 이 모양으로 바꾼다). */
export type DiscoveredMedia = {
  id: string;
  caption?: string;
  permalink?: string;
  timestamp?: string;
  media_product_type?: string;
  like_count?: number;
  comments_count?: number;
  view_count?: number;
  thumbnail_url?: string;
};

export function reelCode(permalink = ""): string {
  return permalink.match(/instagram\.com\/(?:[^/]+\/)?(?:reel|reels|p)\/([A-Za-z0-9_-]+)/)?.[1] ?? "";
}

/** Adds one collection run's media for an account; only reels with a view count are kept. */
export function mergeMedia(store: ReelStore, account: string, media: DiscoveredMedia[], now: number): number {
  let added = 0;
  for (const m of media) {
    if (m.media_product_type && m.media_product_type !== "REELS") continue;
    const code = reelCode(m.permalink);
    const postedAt = Date.parse(m.timestamp ?? "");
    if (!code || !Number.isFinite(postedAt) || typeof m.view_count !== "number") continue;
    const reel = (store.reels[m.id] ??= { code, account, caption: "", postedAt, snaps: [] });
    reel.caption = (m.caption ?? "").replace(/\s+/g, " ").trim().slice(0, 140);
    if (m.thumbnail_url) reel.thumb = m.thumbnail_url;
    reel.snaps.push([now, m.view_count, m.like_count ?? 0, m.comments_count ?? 0]);
    if (reel.snaps.length > MAX_SNAPS) reel.snaps.splice(0, reel.snaps.length - MAX_SNAPS);
    added++;
  }
  return added;
}

export function pruneReels(store: ReelStore, now: number): void {
  for (const [id, reel] of Object.entries(store.reels)) if (now - reel.postedAt > KEEP_DAYS * 24 * HOUR) delete store.reels[id];
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const KST = 9 * HOUR;
const two = (n: number) => String(n).padStart(2, "0");
function kst(ms: number, withYear: boolean): string {
  const d = new Date(ms + KST);
  const md = `${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
  return withYear ? `${d.getUTCFullYear()}-${md}` : md;
}

/** Same fields the map's hot tab renders: v views, ph per hour, d24/c24 24h gains, x vs account median, boom. */
export type HotItem = {
  c: string;
  ch: string;
  p: string;
  age: number;
  v: number;
  lk: number;
  cm: number;
  x: number | null;
  ph: number;
  d24: number | null;
  dp: number | null;
  dph: number | null;
  c24: number | null;
  boom: 0 | 1;
  n: string;
  h: string;
  cap: string;
  t?: string;
};

export type HotFeed = { at: string; snaps: number; items: HotItem[] };

/** Gain since the last snapshot at or before `since`; whole count when the reel is younger than that. */
function gainSince(reel: StoredReel, since: number, index: 1 | 3): number | null {
  const last = reel.snaps.at(-1)!;
  if (reel.postedAt >= since) return last[index];
  const before = [...reel.snaps].reverse().find((s) => s[0] <= since);
  return before ? last[index] - before[index] : null;
}

/**
 * 떡상 rule from the map (user's own thresholds, 2026-10-13): within 24 hours, 100k views or 1,000 comments.
 * `stayOf` links a caption to a stay name when the caption names it.
 */
export function computeHot(store: ReelStore, now: number, stayOf: (caption: string) => string = () => ""): HotFeed {
  const byAccount = new Map<string, number[]>();
  for (const reel of Object.values(store.reels)) {
    const list = byAccount.get(reel.account) ?? [];
    list.push(reel.snaps.at(-1)![1]);
    byAccount.set(reel.account, list);
  }
  const items: HotItem[] = [];
  for (const reel of Object.values(store.reels)) {
    const age = (now - reel.postedAt) / HOUR;
    if (age > HOT_WINDOW_H || !reel.snaps.length) continue;
    const [, v, lk, cm] = reel.snaps.at(-1)!;
    const prev = reel.snaps.at(-2);
    const d24 = gainSince(reel, now - 24 * HOUR, 1);
    const c24 = gainSince(reel, now - 24 * HOUR, 3);
    const mid = median(byAccount.get(reel.account) ?? []);
    items.push({
      c: reel.code,
      ch: reel.account,
      p: kst(reel.postedAt, false),
      age: Math.round(age * 10) / 10,
      v,
      lk,
      cm,
      x: mid > 0 ? Math.round((v / mid) * 10) / 10 : null,
      ph: Math.round(v / Math.max(age, 0.5)),
      d24,
      dp: prev ? v - prev[1] : null,
      dph: prev ? Math.round(((reel.snaps.at(-1)![0] - prev[0]) / HOUR) * 10) / 10 : null,
      c24,
      boom: (d24 ?? 0) >= 100_000 || (c24 ?? 0) >= 1_000 ? 1 : 0,
      n: "",
      h: stayOf(reel.caption),
      cap: reel.caption,
      ...(reel.thumb ? { t: reel.thumb } : {}),
    });
  }
  items.sort((a, b) => b.ph - a.ph);
  return { at: store.lastRun ? kst(store.lastRun, true) : "", snaps: store.runs, items };
}

/**
 * 지도 화면의 배지 단계 (public/travel-map.html tierTag, 사용자 기준 2026-10-13):
 * 떡상 = boom(24시간 조회 10만 또는 댓글 1,000) / 인기 = 누적 조회 5만 또는 댓글 500 / 추이대기 = 3만 또는 300
 */
export function hotTier(r: Pick<HotItem, "boom" | "v" | "cm">): "boom" | "pop" | "wait" | "" {
  if (r.boom) return "boom";
  if (r.v >= 50_000 || r.cm >= 500) return "pop";
  if (r.v >= 30_000 || r.cm >= 300) return "wait";
  return "";
}

/** "@a, b\nhttps://instagram.com/c/" → ["a","b","c"] */
export function parseAccounts(text: string): string[] {
  const names = text
    .split(/[\s,]+/)
    .map((t) => t.replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/^@/, "").split(/[/?]/)[0].trim())
    .filter((t) => /^[A-Za-z0-9._]{1,30}$/.test(t));
  return [...new Set(names.map((n) => n.toLowerCase()))];
}

const squash = (s: string) => s.toLowerCase().replace(/[\s·()]/g, "");

/**
 * maystudio reel-collector.ts stayFromCaption: 캡션에 지도 숙소 이름(공백·가운뎃점·괄호 빼고 4자 이상)이 들어 있으면 그 숙소.
 * shortcut: exact name only; AI matching if this misses too often.
 */
export function stayMatcher(names: string[]): (caption: string) => string {
  const keys = names.map((n) => [squash(n), n] as const).filter(([k]) => k.length >= 4);
  return (caption) => {
    const text = squash(caption);
    return keys.find(([key]) => text.includes(key))?.[1] ?? "";
  };
}

/** Instagram private API 모양(TikHub /api/v1/instagram/v2/fetch_user_reels 의 data.items[])을 Business Discovery 모양으로. */
export function mediaFromTikhub(raw: unknown): DiscoveredMedia | null {
  const it = (raw && typeof raw === "object" && "media" in raw ? (raw as { media: unknown }).media : raw) as Record<string, any> | null;
  if (!it || typeof it !== "object") return null;
  const code = typeof it.code === "string" ? it.code : "";
  const id = String(it.pk ?? it.id ?? code);
  const views = [it.play_count, it.ig_play_count, it.view_count, it.video_view_count].find((n) => typeof n === "number");
  const takenAt = typeof it.taken_at === "number" ? it.taken_at * 1000 : Date.parse(String(it.taken_at ?? ""));
  if (!code || !id || !Number.isFinite(takenAt)) return null;
  const caption = typeof it.caption === "string" ? it.caption : it.caption?.text;
  return {
    id,
    caption: typeof caption === "string" ? caption : "",
    permalink: `https://www.instagram.com/reel/${code}/`,
    timestamp: new Date(takenAt).toISOString(),
    media_product_type: "REELS",
    like_count: typeof it.like_count === "number" ? it.like_count : undefined,
    comments_count: typeof it.comment_count === "number" ? it.comment_count : undefined,
    view_count: views,
    thumbnail_url: it.image_versions2?.candidates?.[0]?.url ?? it.thumbnail_url ?? undefined,
  };
}

/** TikHub 응답에서 items 배열을 찾는다 (data.items / data.data.items / items). */
export function tikhubItems(res: unknown): unknown[] {
  let cur: any = res;
  for (let i = 0; i < 3 && cur && typeof cur === "object"; i++) {
    if (Array.isArray(cur.items)) return cur.items;
    cur = cur.data;
  }
  return [];
}

/** 숙소여행지도의 숙소 한 줄 (public/travel-map.html `let DATA = [...]` 의 원소, 필요한 칸만). */
export type MapRow = {
  n?: string;
  r?: string;
  p?: string;
  t?: string;
  ch?: number;
  g?: [number, number];
  v?: { u?: string; d?: string; vw?: number | null; cm?: number | null; l?: string }[];
};

/** maystudio scripts/extract-stay-map.py 를 그대로 옮김: 지도 줄 → 숙소 랭킹 (영상 링크 있는 릴스만, 누적 조회수 내림차순). */
export function staysFromMapRows(rows: MapRow[]) {
  const stays = [];
  for (const row of rows) {
    const reels = (row.v ?? []).filter((v) => v.u);
    if (!row.n || !reels.length) continue;
    const top = reels.reduce((a, b) => ((b.vw || 0) > (a.vw || 0) ? b : a));
    stays.push({
      name: row.n,
      region: row.r ?? "",
      province: row.p ?? "",
      type: row.t ?? "",
      channels: row.ch ?? 0,
      reels: reels.length,
      views: reels.reduce((s, v) => s + (v.vw || 0), 0),
      comments: reels.reduce((s, v) => s + (v.cm || 0), 0),
      latest: reels.map((v) => v.d ?? "").reduce((a, b) => (b > a ? b : a), ""),
      topReel: { url: top.u!, views: top.vw || 0, label: top.l ?? "" },
      ...(Array.isArray(row.g) ? { g: row.g } : {}),
    });
  }
  return stays.sort((a, b) => b.views - a.views);
}
