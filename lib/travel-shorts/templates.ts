import type { TravelStyle } from "./types.ts"

/** 템플릿 = 화면 틀 + 자막 글꼴·전환 + 색을 한 번에 정해 둔 것 */
export type TravelTemplate = {
  id: string
  label: string
  description: string
  group: "full" | "band" | "talk"
  style: Pick<TravelStyle, "look" | "band" | "font"> & { accent?: string }
}

export const TRAVEL_TEMPLATE_GROUPS = [
  { id: "band", label: "제목 여백" },
  { id: "full", label: "꽉 찬 화면" },
  { id: "talk", label: "자막만" },
] as const

export const TRAVEL_TEMPLATES: TravelTemplate[] = [
  { id: "band-yellow", label: "검정 여백 · 노랑 제목", description: "굵은 제목으로 먼저 궁금하게", group: "band", style: { look: "deal", band: "black" } },
  { id: "band-mint", label: "검정 여백 · 민트 제목", description: "지마켓 산스, 시원한 느낌", group: "band", style: { look: "deal", band: "black", font: "gmarket", accent: "#7ef0d8" } },
  { id: "band-gold", label: "검정 여백 · 골드 제목", description: "고급 숙소에 어울리는 얇은 글씨", group: "band", style: { look: "luxury", band: "black" } },
  { id: "band-serif", label: "검정 여백 · 명조", description: "차분한 감성 숙소", group: "band", style: { look: "emotional", band: "black" } },
  { id: "band-white", label: "흰 여백 · 청록 제목", description: "깔끔한 정보형", group: "band", style: { look: "deal", band: "white" } },
  { id: "band-red", label: "흰 여백 · 빨강 제목", description: "눈에 확 띄는 추천형", group: "band", style: { look: "deal", band: "white", font: "gmarket", accent: "#e0352b" } },
  { id: "full-deal", label: "굵은 제목", description: "사진 위에 굵은 두 줄 제목", group: "full", style: { look: "deal" } },
  { id: "full-emotional", label: "감성 명조", description: "명조체, 천천히 바뀌는 화면", group: "full", style: { look: "emotional" } },
  { id: "full-luxury", label: "호캉스 골드", description: "얇은 고딕과 골드", group: "full", style: { look: "luxury" } },
  { id: "full-aggro", label: "어그로 제목", description: "어그로체로 힘 있게", group: "full", style: { look: "deal", font: "aggro" } },
  { id: "talk-clean", label: "클린 릴스", description: "자막만 깔끔하게", group: "talk", style: { look: "clean" } },
  { id: "talk-serif", label: "감성 말자막", description: "말하듯 끊기는 명조", group: "talk", style: { look: "jinny" } },
  { id: "talk-fast", label: "빠른 컷 말자막", description: "굵은 자막, 빠른 전환", group: "talk", style: { look: "runbi" } },
  { id: "talk-outline", label: "굵은 테두리 말자막", description: "두꺼운 외곽선", group: "talk", style: { look: "may" } },
]

/** 템플릿을 씌움. 채널 이름·로고·썸네일·효과음처럼 템플릿과 상관없는 값은 그대로 */
export function applyTemplate(style: TravelStyle, t: TravelTemplate): TravelStyle {
  const { band: _band, font: _font, captionScale: _scale, captionY: _y, captionColor: _color, ...rest } = style
  return { ...rest, ...t.style, accent: t.style.accent ?? "" }
}

/** 지금 스타일이 어느 템플릿 그대로인지 (직접 고친 뒤면 undefined) */
export const currentTemplate = (s: TravelStyle): TravelTemplate | undefined =>
  s.captionScale || s.captionY || s.captionColor
    ? undefined
    : TRAVEL_TEMPLATES.find((t) => t.style.look === s.look && t.style.band === s.band && t.style.font === s.font && (t.style.accent ?? "") === s.accent)
