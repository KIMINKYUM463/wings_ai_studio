/**
 * MVP — 키워드로 4개 플랫폼 동시 검색 (서버 전용). 유튜브는 YouTube Data API(무료), 나머지는 사방 → TikHub
 * 抖音·小红书는 中文 검색어, TikTok·YouTube Shorts는 한국어 키워드로 찾는다.
 */

import {
  tikhubErrorMessage,
  searchDouyinOnTikhub,
  searchTiktokOnTikhub,
  searchXiaohongshuOnTikhub,
  type TikhubSearchResult,
} from "@/lib/tikhub"
import {
  filterRowsByAnyKeyword,
  rowRelevanceText,
  scoreTextKeywordRelevance,
} from "@/lib/shotform-mvp-keyword-relevance"
import { searchYoutubeShorts } from "@/lib/youtube-shorts-free"
import type { KoZhKeywordPair } from "@/lib/shotform-xhs-ko-zh-keywords"
import type { SerpVideoRow } from "@/lib/serpapi-product-search"
import {
  MVP_KEYWORD_PLATFORMS,
  MVP_XHS_PLATFORM_RETRY_MAX,
  sortRemixSourceVideos,
  type MvpKeywordPlatform,
  type MvpKeywordSourceResult,
  type MvpKeywordVideo,
  type MvpPlatformSourceResult,
} from "@/lib/shotform-mvp-keyword-source"

const PLATFORM_LABEL: Record<MvpKeywordPlatform, string> = {
  douyin: "抖音",
  xiaohongshu: "小红书",
  tiktok: "TikTok",
  youtube: "YouTube",
}

const SOURCE_LABEL = "검색"

function scoreRow(row: SerpVideoRow, keywords: string[]): number {
  const text = rowRelevanceText(row)
  return Math.max(0, ...keywords.map((k) => scoreTextKeywordRelevance(text, k)))
}

/**
 * TikTok·YouTube는 한국어로 검색해도 영어 제목 영상이 많이 섞여 나와 제목 키워드 필터를 걸면 관련 영상이 대부분 빠진다.
 * 플랫폼 검색 순위를 믿고 정렬만 한다.
 */
const TITLE_FILTERED_PLATFORMS = new Set<MvpKeywordPlatform>(["douyin", "xiaohongshu"])

function rankVideos(platform: MvpKeywordPlatform, rows: SerpVideoRow[], keywords: string[], minScore = 8): MvpKeywordVideo[] {
  const unique = new Map<string, SerpVideoRow>()
  // 유튜브는 고를 때 영상을 받으므로 여기서는 주소가 없다
  for (const r of rows) if ((platform === "youtube" || r.videoUrl?.startsWith("http")) && !unique.has(r.url)) unique.set(r.url, r)
  const scored: MvpKeywordVideo[] = [...unique.values()].map((r) => ({ ...r, relevanceScore: scoreRow(r, keywords) }))
  if (!TITLE_FILTERED_PLATFORMS.has(platform)) return sortRemixSourceVideos(scored)

  const filtered = filterRowsByAnyKeyword(scored, keywords, minScore) as MvpKeywordVideo[]
  if (filtered.length > 0) return sortRemixSourceVideos(filtered)
  return sortRemixSourceVideos(scored).slice(0, Math.min(8, scored.length))
}

function buildPlatformResult(
  platform: MvpKeywordPlatform,
  search: TikhubSearchResult,
  queries: string[]
): MvpPlatformSourceResult {
  const videos = rankVideos(platform, search.rows, queries)
  const warn = search.warnings.length ? ` · ${search.warnings.join(" · ")}` : ""
  return {
    videos,
    apifyHttpCalls: search.httpCalls,
    apifyActor: SOURCE_LABEL,
    keywordsUsed: search.keywordsUsed,
    notice:
      videos.length === 0
        ? `${PLATFORM_LABEL[platform]} 영상 0건 — 키워드를 바꿔 보세요. (검색 결과 ${search.rows.length}건)${warn}`
        : `${SOURCE_LABEL} ${search.httpCalls}회 · 영상 ${videos.length}건 · ${search.keywordsUsed.join(" · ")}${warn}`,
  }
}

function failedPlatformResult(platform: MvpKeywordPlatform, error: unknown): MvpPlatformSourceResult {
  return {
    videos: [],
    apifyHttpCalls: 0,
    apifyActor: SOURCE_LABEL,
    keywordsUsed: [],
    notice: `${PLATFORM_LABEL[platform]} 검색 실패 — ${error instanceof Error ? error.message : String(error)}`,
  }
}

function uniqueQueries(queries: string[]): string[] {
  return [...new Set(queries.map((k) => k.trim()).filter(Boolean))].slice(0, 3)
}

/** 중국 플랫폼은 中文 검색어, 글로벌 플랫폼은 한국어 원문 키워드 */
function platformQueries(platform: MvpKeywordPlatform, searchQueries: string[], keywordPairs: KoZhKeywordPair[]): string[] {
  const global = platform === "tiktok" || platform === "youtube"
  const queries = uniqueQueries(global ? keywordPairs.map((p) => p.ko) : searchQueries)
  if (queries.length) return queries
  if (global && searchQueries.length) return uniqueQueries(searchQueries)
  throw new Error(global ? "검색할 키워드가 없습니다." : "검색할 중국어 키워드가 없습니다.")
}

/** 小红书: 영상이 나올 때까지 다음 페이지로 재검색 */
async function searchXhsWithRetries(
  tikhubKey: string,
  queries: string[],
  maxAttempts: number
): Promise<MvpPlatformSourceResult> {
  let calls = 0
  let last: MvpPlatformSourceResult | null = null
  for (let page = 1; page <= maxAttempts; page++) {
    const search = await searchXiaohongshuOnTikhub(tikhubKey, queries, page)
    calls += search.httpCalls
    last = buildPlatformResult("xiaohongshu", search, queries)
    last.apifyHttpCalls = calls
    if (last.videos.length > 0) {
      if (page > 1) last.notice += ` · ${page}페이지에서 찾음`
      return last
    }
  }
  return last!
}

/** YouTube Shorts 검색 → 관련도·조회수 상위만 재생 주소 조회 (실패한 영상은 제외) */
async function searchYoutube(youtubeKey: string, queries: string[]): Promise<TikhubSearchResult> {
  const settled = await Promise.allSettled(queries.map((q) => searchYoutubeShorts(youtubeKey, q)))
  const failed = settled.flatMap((s) => (s.status === "rejected" ? [s.reason instanceof Error ? s.reason.message : String(s.reason)] : []))
  if (failed.length === queries.length) throw new Error([...new Set(failed)].join(" · "))
  const byUrl = new Map(settled.flatMap((s) => (s.status === "fulfilled" ? s.value : [])).map((r) => [r.url, r]))
  // 영상 파일은 고른 것만 받는다 (미리보기는 유튜브 재생기)
  return { rows: [...byUrl.values()], httpCalls: queries.length, keywordsUsed: queries.filter((_, i) => settled[i]!.status === "fulfilled"), warnings: [...new Set(failed)] }
}

async function searchPlatform(
  platform: MvpKeywordPlatform,
  queries: string[],
  tikhubKey: string,
  youtubeKey: string,
  xhsMaxAttempts: number
): Promise<MvpPlatformSourceResult> {
  switch (platform) {
    case "douyin":
      return buildPlatformResult(platform, await searchDouyinOnTikhub(tikhubKey, queries), queries)
    case "xiaohongshu":
      return searchXhsWithRetries(tikhubKey, queries, xhsMaxAttempts)
    case "tiktok":
      return buildPlatformResult(platform, await searchTiktokOnTikhub(tikhubKey, queries), queries)
    case "youtube":
      return buildPlatformResult(platform, await searchYoutube(youtubeKey, queries), queries)
  }
}

/** 단일 플랫폼만 재검색 */
export async function runMvpKeywordPlatformSearch(args: {
  platform: MvpKeywordPlatform
  searchQueries: string[]
  keywordPairs: KoZhKeywordPair[]
  tikhubKey: string
  youtubeKey: string
  maxAttempts?: number
}): Promise<MvpPlatformSourceResult> {
  const queries = platformQueries(args.platform, args.searchQueries, args.keywordPairs)
  const maxAttempts = Math.max(1, Math.min(args.maxAttempts ?? 1, MVP_XHS_PLATFORM_RETRY_MAX))
  return searchPlatform(args.platform, queries, args.tikhubKey, args.youtubeKey, maxAttempts)
}

/** 4개 플랫폼 병렬 검색 (일부가 실패해도 나머지 결과는 보여줌) */
export async function runMvpKeywordSourceSearch(args: {
  searchQueries: string[]
  keywordPairs: KoZhKeywordPair[]
  tikhubKey: string
  youtubeKey: string
}): Promise<MvpKeywordSourceResult> {
  const searchQueries = uniqueQueries(args.searchQueries)
  const settled = await Promise.allSettled(
    MVP_KEYWORD_PLATFORMS.map((p) =>
      searchPlatform(p, platformQueries(p, searchQueries, args.keywordPairs), args.tikhubKey, args.youtubeKey, 1)
    )
  )
  const firstError = settled.find((s): s is PromiseRejectedResult => s.status === "rejected")
  if (firstError && settled.every((s) => s.status === "rejected")) {
    throw firstError.reason instanceof Error ? firstError.reason : new Error(String(firstError.reason))
  }
  const results = settled.map((s, i) =>
    s.status === "fulfilled" ? s.value : failedPlatformResult(MVP_KEYWORD_PLATFORMS[i]!, s.reason)
  )
  const [douyin, xhs, tiktok, youtube] = results as [MvpPlatformSourceResult, ...MvpPlatformSourceResult[]]

  const keywordLabel = [...new Set([...searchQueries, ...args.keywordPairs.map((p) => p.ko)])].join(" · ")
  const counts = MVP_KEYWORD_PLATFORMS.map((p, i) => `${PLATFORM_LABEL[p]} ${results[i]!.videos.length}건`)
  const total = results.reduce((n, r) => n + r.videos.length, 0)
  return {
    keywordPairs: args.keywordPairs,
    searchQueries,
    douyin,
    xhs: xhs!,
    tiktok,
    youtube,
    notice: `검색어「${keywordLabel}」— ${total === 0 ? "모든 플랫폼 영상 0건" : counts.join(" · ")}`,
  }
}
