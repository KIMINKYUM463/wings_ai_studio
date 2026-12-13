/** 썸네일 추가 디자인 12종. 글자는 render.ts 의 text() 로 그려 글꼴 선택이 그대로 먹음 (좌표는 1080×1920 기준) */

import type { TravelCoverId } from "@/lib/travel-shorts/types"

type ExtraCoverId = "hot" | "hotTop" | "hotPrice" | "hotLow" | "band" | "highlight" | "bubble" | "polaroid" | "duo" | "grid" | "ticket" | "memo"

type CoverTools = {
  ctx: CanvasRenderingContext2D
  W: number
  H: number
  /** 1080 기준 배율 */
  u: number
  h1: string
  h2: string
  price: string
  region: string
  accent: string
  /** 장면 순서의 사진들 (첫 번째 = 썸네일 사진) */
  pics: Array<{ img: ImageBitmap; focusX: number }>
  text: (
    str: string,
    x: number,
    y: number,
    size: number,
    o: { font?: string; weight?: number; color?: string; stroke?: number; glow?: number; align?: CanvasTextAlign; maxW?: number }
  ) => void
}

const INK = "#111827"
const DISPLAY = "'TravelDisplay', 'Pretendard', sans-serif"
const GMARKET = "'TravelGmarket', 'Pretendard', sans-serif"
/** 인기 릴스 글자: 흰 굵은 고딕 + 얇은 검정 테두리 + 넓고 부드러운 검정 번짐 (사진은 어둡게 하지 않음) */
const HOT = { font: GMARKET, weight: 400, stroke: 16, glow: 46 }
const YELLOW = "#ffe14d"
const KONKON = "'TravelKonKon', 'Pretendard', sans-serif"

/** n번째 사진을 칸에 꽉 채움. 사진이 모자라면 처음부터 다시 씀 */
function pic({ ctx, pics }: CoverTools, n: number, x: number, y: number, w: number, h: number) {
  const p = pics[n % Math.max(1, pics.length)]
  if (!p) return
  const scale = Math.max(w / p.img.width, h / p.img.height)
  const dw = p.img.width * scale
  const dh = p.img.height * scale
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  ctx.drawImage(p.img, x + Math.min(0, Math.max(w - dw, w / 2 - p.focusX * dw)), y + (h - dh) / 2, dw, dh)
  ctx.restore()
}

function box({ ctx }: CoverTools, x: number, y: number, w: number, h: number, r: number, fill: string, shadow = 0) {
  ctx.save()
  if (shadow) {
    ctx.shadowColor = "rgba(0,0,0,0.35)"
    ctx.shadowBlur = shadow
    ctx.shadowOffsetY = shadow / 3
  }
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.fill()
  ctx.restore()
}

/** (cx, cy) 를 중심으로 기울여 그림 */
function tilted({ ctx }: CoverTools, cx: number, cy: number, rad: number, draw: () => void) {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(rad)
  draw()
  ctx.restore()
}

/** 오른쪽으로 기울인 글자 (원점 = 글자 기준선) */
function slanted({ ctx }: CoverTools, x: number, y: number, draw: () => void) {
  ctx.save()
  ctx.translate(x, y)
  ctx.transform(1, 0, -0.16, 1, 0, 0)
  draw()
  ctx.restore()
}

export const EXTRA_COVERS: Record<ExtraCoverId, (t: CoverTools) => void> = {
  // 인기 4종: 글자는 격자(4:5·3:4)로 잘려도 남는 화면 위쪽 1/3 지점
  hot: (t) => {
    const { W, H } = t
    pic(t, 0, 0, 0, W, H)
    slanted(t, W / 2, H * 0.345, () => t.text(t.h1, 0, 0, 134, { ...HOT, maxW: 0.84 }))
    slanted(t, W / 2, H * 0.425, () => t.text(t.h2, 0, 0, 156, { ...HOT, maxW: 0.84 }))
  },
  hotTop: (t) => {
    const { W, H } = t
    pic(t, 0, 0, 0, W, H)
    t.text(t.h1, W / 2, H * 0.355, 190, { ...HOT, maxW: 0.84 })
    t.text(t.h2, W / 2, H * 0.415, 104, { ...HOT, maxW: 0.84 })
  },
  hotPrice: (t) => {
    const { W, H } = t
    pic(t, 0, 0, 0, W, H)
    const numbered = [t.h1, t.h2].some((l) => /\d/.test(l))
    const color = (l: string, fallback: boolean) => ((numbered ? /\d/.test(l) : fallback) ? YELLOW : "#ffffff")
    slanted(t, W / 2, H * 0.345, () => t.text(t.h1, 0, 0, 134, { ...HOT, color: color(t.h1, false), maxW: 0.84 }))
    slanted(t, W / 2, H * 0.425, () => t.text(t.h2, 0, 0, 156, { ...HOT, color: color(t.h2, true), maxW: 0.84 }))
  },
  hotLow: (t) => {
    const { W, H, u } = t
    pic(t, 0, 0, 0, W, H)
    t.text(t.h1, 84 * u, H * 0.695, 104, { ...HOT, align: "left", maxW: 0.8 })
    t.text(t.h2, 84 * u, H * 0.76, 104, { ...HOT, align: "left", maxW: 0.8 })
  },
  band: (t) => {
    const { ctx, W, H, u } = t
    pic(t, 0, 0, 0, W, H)
    ctx.fillStyle = "rgba(0,0,0,0.2)"
    ctx.fillRect(0, 0, W, H)
    t.text(t.h1, W / 2, H * 0.595, 140, { font: DISPLAY, weight: 400, stroke: 18 })
    ctx.fillStyle = t.accent
    ctx.fillRect(0, H * 0.625, W, 310 * u)
    t.text(t.h2, W / 2, H * 0.625 + 228 * u, 220, { font: DISPLAY, weight: 400, color: INK, maxW: 0.92 })
  },
  highlight: (t) => {
    const { W, H, u } = t
    pic(t, 0, 0, 0, W, H)
    const row = (str: string, y: number, size: number, fill: string) => {
      if (!str) return
      tilted(t, W / 2, y, -0.035, () => {
        // 글자 폭을 재려고 한 번 그린 뒤 상자를 덮고 다시 그림
        t.text(str, 0, size * 0.36 * u, size, { font: DISPLAY, weight: 400, color: INK, maxW: 0.8 })
        const w = t.ctx.measureText(str).width + 64 * u
        box(t, -w / 2, -size * 0.68 * u, w, size * 1.36 * u, 10 * u, fill, 18 * u)
        t.text(str, 0, size * 0.36 * u, size, { font: DISPLAY, weight: 400, color: INK, maxW: 0.8 })
      })
    }
    row(t.h1, H * 0.39, 124, "#ffffff")
    row(t.h2, H * 0.505, 170, t.accent === "#ffffff" ? "#ffe14d" : t.accent)
  },
  bubble: (t) => {
    const { ctx, W, H, u } = t
    pic(t, 0, 0, 0, W, H)
    const y = H * 0.17
    const h = 420 * u
    box(t, 80 * u, y, W - 160 * u, h, 60 * u, "#ffffff", 30 * u)
    ctx.fillStyle = "#ffffff"
    ctx.beginPath()
    ctx.moveTo(250 * u, y + h - 4 * u)
    ctx.lineTo(370 * u, y + h - 4 * u)
    ctx.lineTo(250 * u, y + h + 90 * u)
    ctx.fill()
    t.text(t.h1, W / 2, y + 160 * u, 104, { weight: 800, color: "#3b3f4a", maxW: 0.76 })
    t.text(t.h2, W / 2, y + 330 * u, 160, { color: INK, maxW: 0.76 })
  },
  polaroid: (t) => {
    const { ctx, W, H, u } = t
    ctx.fillStyle = t.accent === "#ffffff" ? "#f1ebe0" : t.accent
    ctx.fillRect(0, 0, W, H)
    if (t.pics.length > 1)
      tilted(t, W * 0.56, H * 0.39, 0.1, () => {
        box(t, -400 * u, -520 * u, 800 * u, 1010 * u, 8 * u, "#ffffff", 40 * u)
        pic(t, 1, -360 * u, -480 * u, 720 * u, 800 * u)
      })
    tilted(t, W * 0.47, H * 0.41, -0.06, () => {
      box(t, -410 * u, -540 * u, 820 * u, 1040 * u, 8 * u, "#ffffff", 40 * u)
      pic(t, 0, -368 * u, -498 * u, 736 * u, 830 * u)
    })
    t.text(t.h1, W / 2, H * 0.775, 108, { weight: 800, color: INK })
    t.text(t.h2, W / 2, H * 0.87, 180, { font: DISPLAY, weight: 400, color: INK })
  },
  duo: (t) => {
    const { ctx, W, H, u } = t
    pic(t, 0, 0, 0, W, H * 0.5)
    pic(t, 1, 0, H * 0.5, W, H * 0.5)
    ctx.fillStyle = "#ffffff"
    ctx.fillRect(0, H * 0.5 - 215 * u, W, 430 * u)
    t.text(t.h1, W / 2, H * 0.5 - 60 * u, 108, { weight: 800, color: "#3b3f4a" })
    t.text(t.h2, W / 2, H * 0.5 + 138 * u, 180, { font: DISPLAY, weight: 400, color: "#0a7c86" })
  },
  grid: (t) => {
    const { ctx, W, H, u } = t
    ctx.fillStyle = "#ffffff"
    ctx.fillRect(0, 0, W, H)
    const gap = 8 * u
    const w = (W - gap) / 2
    const h = (H - gap) / 2
    for (let i = 0; i < 4; i += 1) pic(t, i, (i % 2) * (w + gap), Math.floor(i / 2) * (h + gap), w, h)
    box(t, 70 * u, H / 2 - 220 * u, W - 140 * u, 440 * u, 40 * u, "rgba(14,16,22,0.92)")
    t.text(t.h1, W / 2, H / 2 - 58 * u, 104, { weight: 800, maxW: 0.78 })
    t.text(t.h2, W / 2, H / 2 + 132 * u, 170, { font: DISPLAY, weight: 400, color: t.accent, maxW: 0.78 })
  },
  ticket: (t) => {
    const { ctx, W, H, u } = t
    pic(t, 0, 0, 0, W, H)
    const x = 70 * u
    const y = H * 0.52
    const w = W - 140 * u
    const tear = y + 420 * u
    ctx.save()
    // 양옆 반원 홈을 뺀 표 모양
    ctx.beginPath()
    ctx.roundRect(x, y, w, 590 * u, 36 * u)
    ctx.moveTo(x + 26 * u, tear)
    ctx.arc(x, tear, 26 * u, 0, Math.PI * 2)
    ctx.moveTo(x + w + 26 * u, tear)
    ctx.arc(x + w, tear, 26 * u, 0, Math.PI * 2)
    ctx.clip("evenodd")
    ctx.fillStyle = "#ffffff"
    ctx.fillRect(x, y, w, 590 * u)
    ctx.fillStyle = "#0a7c86"
    ctx.fillRect(x, y, w, 100 * u)
    ctx.restore()
    t.text("BOARDING PASS", x + 48 * u, y + 66 * u, 42, { weight: 800, align: "left" })
    t.text(t.h1, x + 48 * u, y + 215 * u, 92, { weight: 800, color: "#3b3f4a", align: "left", maxW: 0.78 })
    t.text(t.h2, x + 48 * u, y + 368 * u, 150, { font: DISPLAY, weight: 400, color: INK, align: "left", maxW: 0.78 })
    ctx.save()
    ctx.strokeStyle = "#c9ced8"
    ctx.lineWidth = 4 * u
    ctx.setLineDash([16 * u, 14 * u])
    ctx.beginPath()
    ctx.moveTo(x + 44 * u, tear)
    ctx.lineTo(x + w - 44 * u, tear)
    ctx.stroke()
    ctx.restore()
    t.text(t.region || "지금 떠나는 여행", x + 48 * u, y + 525 * u, 52, { weight: 800, color: "#0a7c86", align: "left", maxW: 0.36 })
    t.text(t.price, x + w - 48 * u, y + 525 * u, 56, { weight: 900, color: INK, align: "right", maxW: 0.38 })
  },
  memo: (t) => {
    const { W, H, u } = t
    pic(t, 0, 0, 0, W, H)
    tilted(t, W / 2, H * 0.38, -0.045, () => {
      box(t, -430 * u, -270 * u, 860 * u, 540 * u, 6 * u, "#fff2a6", 36 * u)
      box(t, -110 * u, -310 * u, 220 * u, 76 * u, 4 * u, "rgba(255,255,255,0.72)")
      t.text(t.h1, 0, -40 * u, 120, { font: KONKON, weight: 700, color: "#3b3f4a", maxW: 0.7 })
      t.text(t.h2, 0, 150 * u, 170, { font: KONKON, weight: 700, color: "#c0392b", maxW: 0.7 })
    })
  },
}

export const isExtraCover = (id: TravelCoverId): id is ExtraCoverId => id in EXTRA_COVERS
