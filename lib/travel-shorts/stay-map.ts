/**
 * 숙소 지도: 다른 채널 릴스에서 반응이 터진 숙소 461곳 (메이의 숙소여행지도 데이터).
 * 데이터는 stay-map-data.json — maystudio 의 scripts/extract-stay-map.py 로 다시 뽑아 덮어쓰면 된다.
 */
import { STAY_PROOF_PATTERN, type TravelInfo } from "./types.ts"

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
  /** 쿠팡트래블 상품 주소. 고르면 여기서 정보와 사진을 가져옴 */
  coupangUrl?: string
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

/** 지도 아이콘 컨셉 → 화면에 쓰는 이름 */
export const STAY_CONCEPTS = {
  pool: "수영장",
  hotel: "호텔",
  villa: "펜션",
  onsen: "온천·스파",
  tent: "캠핑",
  hanok: "한옥",
  ship: "배",
  train: "기차",
  forest: "숲·계곡",
  sea: "바다",
  trip: "여행상품",
} as const
export type StayConcept = keyof typeof STAY_CONCEPTS

const CONCEPT_WORDS: Array<[StayConcept, RegExp]> = [
  ["ship", /크루즈|요트|배낚시|승선/],
  ["train", /열차|기차/],
  ["tent", /캠핑|글램핑|카라반/],
  ["hanok", /한옥|고택/],
  ["onsen", /온천|료칸|스파|찜질|숯가마|히노끼|자쿠지/],
  ["pool", /풀빌라|수영장|워터파크|물놀이|인피니티|온수풀|키즈풀|발리/],
  ["forest", /숲|산장|휴양림|계곡|포레스트|산속/],
  ["sea", /바다|오션|해변|비치|해수욕/],
]

/** 숙소 이름과 대표 릴스 문구에서 컨셉을 고름. 종류가 이미 컨셉이면 그대로 */
export function stayConcept(s: Pick<MapStay, "name" | "type" | "topReel">): StayConcept {
  if (s.type === "온천·료칸") return "onsen"
  if (s.type === "캠핑·글램핑") return "tent"
  if (s.type === "한옥") return "hanok"
  const text = `${s.name} ${s.topReel.label}`
  const word = CONCEPT_WORDS.find(([, re]) => re.test(text))
  if (word) return word[0]
  return s.type === "호텔·리조트" ? "hotel" : s.type === "여행상품" ? "trip" : "villa"
}

/** 8510555 → "851만" */
export function formatViews(n: number): string {
  if (n >= 100_000_000) return `${(n / 100_000_000).toFixed(1).replace(/\.0$/, "")}억`
  if (n >= 10_000) return `${Math.round(n / 10_000).toLocaleString("ko-KR")}만`
  return n.toLocaleString("ko-KR")
}

/** 고른 숙소로 1단계 칸 채우기. 조회수는 실제 기록이라 대본 근거로 써도 된다. 다른 숙소로 바꾸면 앞 숙소 내용은 비움 */
export function infoFromStay(stay: MapStay, current: TravelInfo): Partial<TravelInfo> {
  const proof = `다른 채널 릴스 ${stay.reels}개 · 누적 조회수 ${formatViews(stay.views)}회 · 댓글 ${formatViews(stay.comments)}개`
  const changed = Boolean(current.placeName.trim()) && current.placeName.trim() !== stay.name
  const own = changed ? [] : current.highlights.split("\n").filter((l) => l.trim() && !STAY_PROOF_PATTERN.test(l))
  return {
    placeName: stay.name,
    region: stay.province === "해외" || stay.province === "기타" ? (changed ? "" : current.region) : stay.region,
    highlights: [...own, proof].join("\n"),
    ...(changed ? { priceText: "", bookingUrl: "", refScript: "" } : {}),
  }
}
