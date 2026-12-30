/** MVP 키워드 검색 결과의 모양과 정렬. 화면·서버 공용이라 검색 코드(shotform-mvp-keyword-search.ts)를 불러오지 않는다 */
import type { KoZhKeywordPair } from "@/lib/shotform-xhs-ko-zh-keywords"
import { remixSourceFitScore } from "@/lib/shotform-auto-edit-product-filter"
import type { SerpVideoRow } from "@/lib/serpapi-product-search"

export type MvpKeywordVideo = SerpVideoRow & { relevanceScore?: number }

export type MvpPlatformSourceResult = {
  videos: MvpKeywordVideo[]
  /** 저장 프로젝트 호환용 이름 — 실제로는 TikHub 호출 수 */
  apifyHttpCalls: number
  apifyActor: string
  keywordsUsed: string[]
  notice: string
}

export type MvpKeywordSourceResult = {
  keywordPairs: KoZhKeywordPair[]
  searchQueries: string[]
  douyin: MvpPlatformSourceResult
  xhs: MvpPlatformSourceResult
  /** TikTok·YouTube 추가 전에 저장된 프로젝트에는 없다 */
  tiktok?: MvpPlatformSourceResult
  youtube?: MvpPlatformSourceResult
  notice: string
}

export const MVP_KEYWORD_PLATFORMS = ["douyin", "xiaohongshu", "tiktok", "youtube"] as const
export type MvpKeywordPlatform = (typeof MVP_KEYWORD_PLATFORMS)[number]

const RESULT_KEY = { douyin: "douyin", xiaohongshu: "xhs", tiktok: "tiktok", youtube: "youtube" } as const

export function mvpPlatformResult(
  result: MvpKeywordSourceResult,
  platform: MvpKeywordPlatform
): MvpPlatformSourceResult | undefined {
  return result[RESULT_KEY[platform]]
}

export function withMvpPlatformResult(
  result: MvpKeywordSourceResult,
  platform: MvpKeywordPlatform,
  value: MvpPlatformSourceResult
): MvpKeywordSourceResult {
  return { ...result, [RESULT_KEY[platform]]: value }
}

/** 小红书 「영상 다시 가져오기」 최대 재시도 횟수 (재시도마다 다음 페이지) */
export const MVP_XHS_PLATFORM_RETRY_MAX = 5

function rankKey(v: MvpKeywordVideo): number {
  return (v.relevanceScore ?? 0) + remixSourceFitScore(v) + Math.log10(1 + (v.likeCount ?? 0)) / 2
}

/** 키워드 관련도 + 리믹스 적합도(짧은 단일 제품 시연 우선) + 좋아요 순 */
export function sortRemixSourceVideos<T extends MvpKeywordVideo>(videos: T[]): T[] {
  return [...videos].sort((a, b) => rankKey(b) - rankKey(a))
}
