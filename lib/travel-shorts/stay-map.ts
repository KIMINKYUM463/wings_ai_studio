/**
 * 숙소 지도: 다른 채널 릴스에서 반응이 터진 숙소 461곳 (메이의 숙소여행지도 데이터).
 * 데이터는 stay-map-data.json — maystudio 의 scripts/extract-stay-map.py 로 다시 뽑아 덮어쓰면 된다.
 */
import type { TravelInfo } from "./types"

export type MapStay = {
  name: string
  region: string
  province: string
  type: string
  channels: number
  reels: number
  views: number
  comments: number
  latest: string
  topReel: { url: string; views: number; label: string }
  /** 지도(600x650) 위 시·군 위치. 해외·불명은 없음 */
  g?: [number, number]
}

/** 화면을 열 때만 불러온다 (약 140KB) */
export async function loadStayMap(): Promise<MapStay[]> {
  const mod = await import("./stay-map-data.json")
  return mod.default as MapStay[]
}

/** 시도 경계 SVG 경로(600x650)와 시도 중심점 */
export type KoreaGeo = { w: number; h: number; paths: Record<string, string>; prov: Record<string, [number, number]> }

export async function loadKoreaGeo(): Promise<KoreaGeo> {
  const mod = await import("./korea-geo.json")
  return mod.default as unknown as KoreaGeo
}

export const STAY_TYPES = ["풀빌라·펜션", "호텔·리조트", "온천·료칸", "캠핑·글램핑", "한옥", "여행상품", "기타"] as const

/** 8510555 → "851만" */
export function formatViews(n: number): string {
  if (n >= 100_000_000) return `${(n / 100_000_000).toFixed(1).replace(/\.0$/, "")}억`
  if (n >= 10_000) return `${Math.round(n / 10_000).toLocaleString("ko-KR")}만`
  return n.toLocaleString("ko-KR")
}

/** 고른 숙소로 1단계 칸 채우기. 조회수는 실제 기록이라 대본 근거로 써도 된다 */
export function infoFromStay(stay: MapStay, current: TravelInfo): Partial<TravelInfo> {
  const proof = `다른 채널 릴스 ${stay.reels}개 · 누적 조회수 ${formatViews(stay.views)}회 · 댓글 ${formatViews(stay.comments)}개`
  const highlights = current.highlights.includes(proof)
    ? current.highlights
    : [current.highlights.trim(), proof].filter(Boolean).join("\n")
  return {
    placeName: stay.name,
    region: stay.province === "해외" || stay.province === "기타" ? current.region : stay.region,
    highlights,
  }
}
