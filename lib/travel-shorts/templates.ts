import type { TravelStyle } from "./types.ts"

/** 템플릿 = 화면 틀 + 자막 글꼴·전환 + 색을 한 번에 정해 둔 것 */
export type TravelTemplate = {
  id: string
  label: string
  description: string
  group: "full" | "band" | "card" | "box" | "talk"
  style: Pick<TravelStyle, "look" | "band" | "font" | "frame"> & { accent?: string }
}

export const TRAVEL_TEMPLATE_GROUPS = [
  { id: "band", label: "제목 여백" },
  { id: "card", label: "액자·색 카드" },
  { id: "box", label: "상자 제목" },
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
  { id: "card-polaroid", label: "폴라로이드", description: "살짝 기울인 사진 한 장", group: "card", style: { look: "emotional", frame: "polaroid", font: "dohyeon", accent: "#c2412f" } },
  { id: "card-sky", label: "하늘색 카드", description: "수영장, 바다에 시원하게", group: "card", style: { look: "deal", frame: "sky", font: "gmarket", accent: "#0f5fc2" } },
  { id: "card-pink", label: "분홍 카드", description: "커플, 기념일 여행", group: "card", style: { look: "deal", frame: "pink", font: "tmon", accent: "#c9225a" } },
  { id: "card-yellow", label: "노랑 카드", description: "아이와 가는 밝은 숙소", group: "card", style: { look: "deal", frame: "yellow", accent: "#b5260f" } },
  { id: "card-navy", label: "남색 카드", description: "야경, 호텔에 단정하게", group: "card", style: { look: "deal", frame: "navy", font: "gmarket", accent: "#ffd24a" } },
  { id: "card-beige", label: "베이지 카드", description: "한옥, 감성 숙소 명조", group: "card", style: { look: "emotional", frame: "beige", accent: "#9a4f22" } },
  { id: "card-green", label: "초록 카드", description: "숲, 글램핑에 차분하게", group: "card", style: { look: "emotional", frame: "green", font: "dohyeon", accent: "#f2cf7a" } },
  { id: "card-cinema", label: "영화 화면", description: "자막이 사진 아래로", group: "card", style: { look: "emotional", frame: "cinema", accent: "#f0d9a8" } },
  { id: "box-yellow", label: "노랑 상자 제목", description: "검정과 노랑 상자로 또렷하게", group: "box", style: { look: "deal", frame: "titleBox" } },
  { id: "box-red", label: "빨강 상자 제목", description: "놓치면 아쉬운 소식처럼", group: "box", style: { look: "deal", frame: "titleBox", font: "gmarket", accent: "#e0352b" } },
  { id: "box-teal", label: "청록 상자 제목", description: "깔끔한 정보 채널", group: "box", style: { look: "deal", frame: "titleBox", font: "dohyeon", accent: "#0a7c86" } },
  { id: "box-strip", label: "뉴스 띠", description: "아래쪽 넓은 띠에 제목", group: "box", style: { look: "deal", frame: "titleStrip", font: "gmarket", accent: "#d4261c" } },
  { id: "box-strip-yellow", label: "노랑 띠", description: "아래쪽 노란 띠에 제목", group: "box", style: { look: "deal", frame: "titleStrip", accent: "#ffe14d" } },
  { id: "full-left", label: "왼쪽 큰 제목", description: "왼쪽에 맞춘 잡지 같은 제목", group: "full", style: { look: "deal", frame: "titleLeft", font: "aggro" } },
  { id: "full-left-serif", label: "왼쪽 명조 제목", description: "명조체로 조용하게", group: "full", style: { look: "emotional", frame: "titleLeft", accent: "#f2d7a0" } },
  { id: "full-deal", label: "굵은 제목", description: "사진 위에 굵은 두 줄 제목", group: "full", style: { look: "deal" } },
  { id: "full-emotional", label: "감성 명조", description: "명조체, 천천히 바뀌는 화면", group: "full", style: { look: "emotional" } },
  { id: "full-luxury", label: "호캉스 골드", description: "얇은 고딕과 골드", group: "full", style: { look: "luxury" } },
  { id: "full-aggro", label: "어그로 제목", description: "어그로체로 힘 있게", group: "full", style: { look: "deal", font: "aggro" } },
  { id: "talk-clean", label: "클린 릴스", description: "자막만 깔끔하게", group: "talk", style: { look: "clean" } },
  { id: "talk-serif", label: "감성 말자막", description: "말하듯 끊기는 명조", group: "talk", style: { look: "jinny" } },
  { id: "talk-fast", label: "빠른 컷 말자막", description: "굵은 자막, 빠른 전환", group: "talk", style: { look: "runbi" } },
  { id: "talk-outline", label: "굵은 테두리 말자막", description: "두꺼운 외곽선", group: "talk", style: { look: "may" } },
  { id: "talk-dark", label: "검정 상자 자막", description: "어떤 사진에서도 잘 읽힘", group: "talk", style: { look: "clean", frame: "sayDark" } },
  { id: "talk-light", label: "흰 상자 자막", description: "밝고 또렷하게", group: "talk", style: { look: "clean", frame: "sayLight" } },
  { id: "talk-yellow", label: "노랑 상자 자막", description: "형광펜을 칠한 듯", group: "talk", style: { look: "clean", frame: "sayAccent", accent: "#ffe14d" } },
  { id: "talk-bubble", label: "말풍선 자막", description: "친구가 말해 주듯", group: "talk", style: { look: "clean", frame: "sayBubble", font: "dohyeon" } },
]

/** 템플릿을 씌움. 채널 이름·로고·썸네일·효과음처럼 템플릿과 상관없는 값은 그대로 */
export function applyTemplate(style: TravelStyle, t: TravelTemplate): TravelStyle {
  const { band: _band, frame: _frame, font: _font, captionScale: _scale, captionY: _y, captionStroke: _stroke, captionColor: _color, ...rest } = style
  return { ...rest, ...t.style, accent: t.style.accent ?? "", template: t.id }
}

/** 지금 스타일이 어느 템플릿 그대로인지 (직접 고친 뒤면 undefined) */
export const currentTemplate = (s: TravelStyle): TravelTemplate | undefined =>
  s.captionScale || s.captionY || s.captionStroke !== undefined || s.captionColor
    ? undefined
    : TRAVEL_TEMPLATES.find((t) => t.style.look === s.look && t.style.band === s.band && t.style.frame === s.frame && t.style.font === s.font && (t.style.accent ?? "") === s.accent)

/** 고른 템플릿 — 글꼴이나 색을 직접 고친 뒤에도 바탕이 된 템플릿을 돌려줌 */
export const templateOf = (s: TravelStyle): TravelTemplate | undefined =>
  TRAVEL_TEMPLATES.find((t) => t.id === s.template && t.style.look === s.look && t.style.band === s.band && t.style.frame === s.frame) ??
  currentTemplate(s) ??
  TRAVEL_TEMPLATES.find((t) => t.style.look === s.look && t.style.band === s.band && t.style.frame === s.frame)
