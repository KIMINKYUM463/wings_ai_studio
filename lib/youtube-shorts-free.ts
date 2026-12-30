/** 유튜브 쇼츠 검색·영상 주소를 무료로: 검색은 YouTube Data API(내 키의 무료 한도), 영상은 윙스 서버가 직접 받기 (서버 전용) */
import type { SerpVideoRow } from "@/lib/serpapi-product-search"

type Item = {
  id: string
  snippet?: { title?: string; channelTitle?: string; thumbnails?: { high?: { url?: string } } }
  contentDetails?: { duration?: string }
  statistics?: { viewCount?: string; likeCount?: string }
}

const HOURS_6 = 6 * 60 * 60_000
const cache = new Map<string, { at: number; rows: SerpVideoRow[] }>()

async function api<T>(path: string, params: Record<string, string>, key: string): Promise<T[]> {
  const res = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams(params)}`, {
    headers: { "x-goog-api-key": key },
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  })
  const body = (await res.json().catch(() => null)) as { items?: T[]; error?: { errors?: { reason?: string }[] } } | null
  if (res.ok) return body?.items ?? []
  const reason = body?.error?.errors?.[0]?.reason ?? ""
  if (res.status === 429 || /quota|rateLimit/i.test(reason)) {
    throw new Error("오늘 유튜브 무료 검색 한도를 다 썼습니다. 한국 시간 오후 4~5시에 다시 채워집니다")
  }
  throw new Error("유튜브 키가 맞지 않거나, 구글 클라우드에서 YouTube Data API v3 를 켜지 않았습니다")
}

/** PT1M5S → 65 */
export function isoSeconds(iso: string | undefined): number {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso ?? "")
  return m ? (Number(m[1]) || 0) * 3600 + (Number(m[2]) || 0) * 60 + (Number(m[3]) || 0) : 0
}

/** 검색어 1개. 재생 주소는 고른 영상만 따로 찾으므로 videoUrl 은 빈 값 */
export async function searchYoutubeShorts(key: string, keyword: string): Promise<SerpVideoRow[]> {
  if (!key) throw new Error("설정에 YouTube Data API 키를 저장하면 무료로 검색됩니다")
  const hit = cache.get(keyword)
  if (hit && Date.now() - hit.at < HOURS_6) return hit.rows
  const found = await api<{ id?: { videoId?: string } }>("search", { part: "snippet", type: "video", videoDuration: "short", maxResults: "25", regionCode: "KR", relevanceLanguage: "ko", q: keyword }, key)
  const ids = found.map((r) => r.id?.videoId).filter((id): id is string => Boolean(id))
  if (!ids.length) return []
  const rows = (await api<Item>("videos", { part: "snippet,contentDetails,statistics", id: ids.join(",") }, key))
    .map((v) => ({ v, sec: isoSeconds(v.contentDetails?.duration) }))
    .filter(({ sec }) => sec > 0 && sec <= 180) // 쇼츠는 3분까지
    .map(({ v, sec }): SerpVideoRow => ({
      platform: "youtube",
      title: v.snippet?.title?.trim() || "YouTube Shorts",
      thumbnail: v.snippet?.thumbnails?.high?.url ?? `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`,
      videoUrl: "",
      url: `https://www.youtube.com/shorts/${v.id}`,
      author: v.snippet?.channelTitle ?? "",
      contentLength: "short",
      durationSec: sec,
      likeCount: Number(v.statistics?.likeCount) || null,
      viewCount: Number(v.statistics?.viewCount) || null,
    }))
  if (cache.size > 300) cache.delete(cache.keys().next().value!)
  cache.set(keyword, { at: Date.now(), rows })
  return rows
}

/**
 * 영상 주소 무료로 받기. 배포판은 클라우드 PC, 내 PC 는 같은 서버의 /api/wings-shopping-v2/youtube 가 영상을 받아 둔다.
 * 지금 요청한 사람의 로그인 쿠키를 그대로 넘긴다.
 */
export async function resolveYoutubeFree(id: string): Promise<{ videoUrl: string }> {
  const { headers } = await import("next/headers")
  const h = headers()
  const host = h.get("host") ?? ""
  const site = `${process.env.VERCEL ? "https" : "http"}://${host}`
  const res = await fetch(`${process.env.WINGS_V2_ENGINE || site}/api/wings-shopping-v2/youtube/${id}`, {
    method: "POST",
    headers: { cookie: h.get("cookie") ?? "" },
    cache: "no-store",
    signal: AbortSignal.timeout(280_000),
  }).catch(() => null)
  if (!res) throw new Error("유튜브 영상을 아직 받는 중입니다. 1~2분 뒤 다시 눌러 주세요")
  const body = (await res.json().catch(() => null)) as { file?: string; error?: string } | null
  if (!res.ok || !body?.file) throw new Error(body?.error || "유튜브 영상을 받지 못했습니다. 잠시 뒤 다시 시도해 주세요")
  return { videoUrl: `${site}/api/wings-shopping-v2/youtube/${body.file}` }
}
