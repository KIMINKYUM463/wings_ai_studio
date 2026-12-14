/** 템플릿마다 다른 화면 틀: 사진이 놓이는 자리, 제목 모양, 자막 상자. 좌표는 1080×1920 기준 */

export type TravelFrame = {
  /** 사진이 화면을 꽉 채우지 않을 때의 바탕색과 사진 자리 */
  bg?: string
  rect?: [x: number, y: number, w: number, h: number]
  radius?: number
  /** 기울기(도) */
  tilt?: number
  /** 사진을 두르는 흰 종이 [옆·위, 아래] */
  paper?: [side: number, bottom: number]
  /** 바탕색 위 제목 윗줄 색 */
  ink?: string
  /** 사진 위 제목 모양. 없으면 제목 없음 (rect 가 있으면 늘 위 여백에 제목) */
  title?: "box" | "left" | "strip"
  captionY?: number
  captionBox?: "dark" | "light" | "accent" | "bubble"
}

const card = (bg: string, ink: string): TravelFrame => ({ bg, ink, rect: [60, 430, 960, 1270], radius: 56, captionY: 0.74 })

export const TRAVEL_FRAMES = {
  sky: card("#cfe8ff", "#12324f"),
  pink: card("#ffdce6", "#4a1526"),
  yellow: card("#ffd84d", "#17130a"),
  navy: card("#0f1f3d", "#ffffff"),
  beige: card("#efe6d8", "#3b2f25"),
  green: card("#1f4d3a", "#f4efe2"),
  polaroid: { bg: "#e9e2d3", ink: "#2f2a24", rect: [130, 500, 820, 1010], tilt: -2.5, paper: [34, 150], captionY: 0.69 },
  cinema: { bg: "#000000", ink: "#ffffff", rect: [0, 400, 1080, 1000], captionY: 0.775 },
  titleBox: { title: "box" },
  titleLeft: { title: "left" },
  titleStrip: { title: "strip", captionY: 0.58 },
  sayDark: { captionBox: "dark", captionY: 0.62 },
  sayLight: { captionBox: "light", captionY: 0.62 },
  sayAccent: { captionBox: "accent", captionY: 0.62 },
  sayBubble: { captionBox: "bubble", captionY: 0.6 },
} satisfies Record<string, TravelFrame>

export type TravelFrameId = keyof typeof TRAVEL_FRAMES

export const isTravelFrame = (id: unknown): id is TravelFrameId => typeof id === "string" && Object.hasOwn(TRAVEL_FRAMES, id)

/** 바탕색 위에서 읽히는 글자색 */
export function inkOn(hex: string): string {
  const [r = 0, g = 0, b = 0] = (hex.match(/[0-9a-f]{2}/gi) ?? []).map((x) => parseInt(x, 16))
  return r * 0.299 + g * 0.587 + b * 0.114 > 140 ? "#0e1016" : "#ffffff"
}
