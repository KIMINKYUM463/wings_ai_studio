/**
 * 쿠팡파트너스 썸네일 디자인 (1080×1920).
 * 프로필 목록이 위아래 12.5%(240px)를 잘라내므로 글자는 y 295~1650 안에 둔다.
 */
export const COUPANG_THUMBNAIL_STYLES = [
  { id: "bold-bottom", label: "하단 큰 제목" },
  { id: "yellow-box", label: "노란 박스" },
  { id: "paper-card", label: "흰 카드" },
  { id: "red-label", label: "빨간 라벨" },
  { id: "black-panel", label: "검정 상단" },
  { id: "marker", label: "형광펜" },
  { id: "blue-frame", label: "파란 액자" },
  { id: "sticker", label: "스티커" },
  { id: "basic", label: "기본" },
] as const

export type CoupangThumbnailStyleId = (typeof COUPANG_THUMBNAIL_STYLES)[number]["id"]
export type CoupangThumbnailText = { line1: string; line2: string }

export const DEFAULT_COUPANG_THUMBNAIL_STYLE: CoupangThumbnailStyleId = "bold-bottom"

const W = 1080
const H = 1920
/** 좌우 여백을 뺀 글자 최대 폭 */
const MAX_W = 940

const FONT_FILES = {
  CoupangGmarket: "/fonts/gmarket-sans-bold.ttf",
  CoupangDoHyeon: "/fonts/do-hyeon-regular.ttf",
  CoupangTmon: "/fonts/tmon-monsori-black.ttf",
}
const GMARKET = "CoupangGmarket"
const DOHYEON = "CoupangDoHyeon"
const TMON = "CoupangTmon"

let fontsReady: Promise<unknown> | null = null

/** 글꼴을 캔버스에 쓰기 전에 불러 둠 (실패하면 기본 글꼴로 그리고 다음에 다시 시도) */
export function ensureCoupangThumbnailFonts(): Promise<unknown> {
  fontsReady ??= Promise.all(
    Object.entries(FONT_FILES).map(([family, url]) =>
      new FontFace(family, `url(${url})`).load().then((face) => document.fonts.add(face))
    )
  ).catch(() => {
    fontsReady = null
  })
  return fontsReady
}

export function loadCoupangThumbnailImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = "anonymous"
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error("썸네일 배경 이미지를 불러오지 못했습니다."))
    img.src = url
  })
}

type Ctx = CanvasRenderingContext2D
type LineOptions = {
  font: string
  size: number
  color: string
  /** 왼쪽 정렬이면 글자 시작점, 가운데 정렬이면 중심 */
  x?: number
  align?: "left" | "center"
  maxWidth?: number
  stroke?: { color: string; width: number }
  shadow?: boolean
}

const fontOf = (family: string, size: number) => `${size}px ${family}, "Noto Sans KR", "Malgun Gothic", sans-serif`

/** 폭을 넘으면 그 줄만 글자를 줄인다. 반환값은 실제로 그려질 폭 */
function fitLine(ctx: Ctx, text: string, o: LineOptions): number {
  let size = o.size
  ctx.font = fontOf(o.font, size)
  while (ctx.measureText(text).width > (o.maxWidth ?? MAX_W) && size > 40) {
    size -= 2
    ctx.font = fontOf(o.font, size)
  }
  return ctx.measureText(text).width
}

/** 글자의 눈에 보이는 세로 중심을 y 에 맞춰 한 줄 그린다 */
function drawLine(ctx: Ctx, text: string, y: number, o: LineOptions): number {
  if (!text) return 0
  ctx.save()
  const width = fitLine(ctx, text, o)
  ctx.textAlign = o.align ?? "center"
  ctx.textBaseline = "alphabetic"
  const m = ctx.measureText(text)
  const baseline = y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2
  const x = o.x ?? W / 2
  if (o.shadow) {
    ctx.shadowColor = "rgba(0,0,0,0.55)"
    ctx.shadowBlur = 24
    ctx.shadowOffsetY = 6
  }
  if (o.stroke) {
    ctx.strokeStyle = o.stroke.color
    ctx.lineWidth = o.stroke.width
    ctx.lineJoin = "round"
    ctx.strokeText(text, x, baseline)
    ctx.shadowColor = "transparent"
  }
  ctx.fillStyle = o.color
  ctx.fillText(text, x, baseline)
  ctx.restore()
  return width
}

/** 글자 폭에 맞춘 상자를 그리고 그 위에 글자를 얹는다 */
function drawBoxedLine(
  ctx: Ctx,
  text: string,
  y: number,
  o: LineOptions & { box: string; boxHeight: number; padX: number; radius?: number }
): void {
  if (!text) return
  ctx.save()
  const width = fitLine(ctx, text, o) + o.padX * 2
  const left = o.align === "left" ? (o.x ?? 0) : (o.x ?? W / 2) - width / 2
  ctx.fillStyle = o.box
  ctx.beginPath()
  ctx.roundRect(left, y - o.boxHeight / 2, width, o.boxHeight, o.radius ?? 0)
  ctx.fill()
  ctx.restore()
  drawLine(ctx, text, y, { ...o, x: o.align === "left" ? left + o.padX : left + width / 2 })
}

/** 비율을 지키며 영역을 가득 채운다 */
function drawCover(ctx: Ctx, img: HTMLImageElement, x: number, y: number, w: number, h: number, radius = 0): void {
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight)
  const dw = img.naturalWidth * scale
  const dh = img.naturalHeight * scale
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, radius)
  ctx.clip()
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh)
  ctx.restore()
}

function drawShade(ctx: Ctx, from: number, to: number, opacity: number): void {
  const g = ctx.createLinearGradient(0, from, 0, to)
  g.addColorStop(0, "rgba(0,0,0,0)")
  g.addColorStop(1, `rgba(0,0,0,${opacity})`)
  ctx.fillStyle = g
  ctx.fillRect(0, Math.min(from, to), W, Math.abs(to - from))
}

function tilted(ctx: Ctx, y: number, degrees: number, draw: () => void): void {
  ctx.save()
  ctx.translate(W / 2, y)
  ctx.rotate((degrees * Math.PI) / 180)
  ctx.translate(-W / 2, -y)
  draw()
  ctx.restore()
}

/** 글꼴 크기 대비 한글이 눈에 보이는 높이 */
const INK = 0.86

/**
 * 두 줄을 실제 글자 크기에 맞춰 붙여 놓는다. 긴 문구로 글자가 작아져도 줄 사이가 벌어지지 않는다.
 * at 은 anchor 가 top 이면 첫 줄 윗변, bottom 이면 둘째 줄 아랫변.
 */
function stackLines(ctx: Ctx, t: CoupangThumbnailText, first: LineOptions, second: LineOptions, gap: number, anchor: "top" | "bottom", at: number) {
  const height = (text: string, o: LineOptions) => {
    if (!text) return 0
    ctx.save()
    fitLine(ctx, text, o)
    const size = parseFloat(ctx.font.match(/([\d.]+)px/)?.[1] ?? String(o.size))
    ctx.restore()
    return size * INK
  }
  const h1 = height(t.line1, first)
  const h2 = height(t.line2, second)
  const total = h1 + h2 + (h1 && h2 ? gap : 0)
  const top = anchor === "top" ? at : at - total
  return { h1, h2, top, bottom: top + total, y1: top + h1 / 2, y2: top + total - h2 / 2 }
}

const PAINTERS: Record<CoupangThumbnailStyleId, (ctx: Ctx, img: HTMLImageElement, t: CoupangThumbnailText) => void> = {
  "bold-bottom": (ctx, img, t) => {
    drawCover(ctx, img, 0, 0, W, H)
    drawShade(ctx, 850, 1500, 0.88)
    ctx.fillStyle = "rgba(0,0,0,0.88)"
    ctx.fillRect(0, 1500, W, H - 1500)
    const a: LineOptions = { font: GMARKET, size: 104, color: "#ffffff", align: "left", x: 70, shadow: true }
    const b: LineOptions = { ...a, size: 168, color: "#ffe100" }
    const p = stackLines(ctx, t, a, b, 30, "bottom", 1590)
    drawLine(ctx, t.line1, p.y1, a)
    drawLine(ctx, t.line2, p.y2, b)
  },
  "yellow-box": (ctx, img, t) => {
    drawCover(ctx, img, 0, 0, W, H)
    const a: LineOptions = { font: DOHYEON, size: 104, color: "#ffffff", maxWidth: 860 }
    const b: LineOptions = { font: DOHYEON, size: 168, color: "#111111", maxWidth: 850 }
    // 상자끼리 맞붙도록 위아래 안쪽 여백(28)만큼 띄움
    const p = stackLines(ctx, t, a, b, 56, "top", 350)
    tilted(ctx, (p.top + p.bottom) / 2, -3, () => {
      drawBoxedLine(ctx, t.line1, p.y1, { ...a, box: "#111111", boxHeight: p.h1 + 56, padX: 40 })
      drawBoxedLine(ctx, t.line2, p.y2, { ...b, box: "#ffdd00", boxHeight: p.h2 + 56, padX: 46 })
    })
  },
  "paper-card": (ctx, img, t) => {
    drawCover(ctx, img, 0, 0, W, H)
    const a: LineOptions = { font: GMARKET, size: 84, color: "#e5322d", maxWidth: 850 }
    const b: LineOptions = { font: GMARKET, size: 142, color: "#141414", maxWidth: 850 }
    const p = stackLines(ctx, t, a, b, 30, "bottom", 1570)
    ctx.save()
    ctx.shadowColor = "rgba(0,0,0,0.35)"
    ctx.shadowBlur = 40
    ctx.shadowOffsetY = 12
    ctx.fillStyle = "#ffffff"
    ctx.beginPath()
    ctx.roundRect(60, p.top - 60, 960, p.bottom - p.top + 120, 36)
    ctx.fill()
    ctx.restore()
    drawLine(ctx, t.line1, p.y1, a)
    drawLine(ctx, t.line2, p.y2, b)
  },
  "red-label": (ctx, img, t) => {
    drawCover(ctx, img, 0, 0, W, H)
    drawShade(ctx, 900, 0, 0.72)
    const a: LineOptions = { font: GMARKET, size: 84, color: "#ffffff", maxWidth: 840 }
    const b: LineOptions = { font: GMARKET, size: 172, color: "#ffffff", shadow: true }
    // 라벨 안쪽 여백(32) + 라벨과 제목 사이(26)
    const p = stackLines(ctx, t, a, b, 58, "top", 330)
    const boxHeight = p.h1 + 64
    drawBoxedLine(ctx, t.line1, p.y1, { ...a, box: "#e8211d", boxHeight, padX: 48, radius: boxHeight / 2 })
    drawLine(ctx, t.line2, p.y2, b)
  },
  "black-panel": (ctx, img, t) => {
    const a: LineOptions = { font: DOHYEON, size: 124, color: "#ffffff" }
    const b: LineOptions = { font: DOHYEON, size: 186, color: "#ffe100" }
    const p = stackLines(ctx, t, a, b, 28, "top", 315)
    const photoTop = p.bottom + 65
    ctx.fillStyle = "#0c0c0c"
    ctx.fillRect(0, 0, W, H)
    drawCover(ctx, img, 0, photoTop, W, H - photoTop)
    drawLine(ctx, t.line1, p.y1, a)
    drawLine(ctx, t.line2, p.y2, b)
  },
  marker: (ctx, img, t) => {
    const a: LineOptions = { font: GMARKET, size: 100, color: "#1b1b1b" }
    const b: LineOptions = { font: GMARKET, size: 150, color: "#1b1b1b", maxWidth: 900 }
    const p = stackLines(ctx, t, a, b, 30, "top", 315)
    const photoTop = p.bottom + 75
    ctx.fillStyle = "#faf7ef"
    ctx.fillRect(0, 0, W, H)
    drawCover(ctx, img, 0, photoTop, W, H - photoTop)
    drawLine(ctx, t.line1, p.y1, a)
    if (t.line2) {
      ctx.save()
      const width = fitLine(ctx, t.line2, b) + 44
      ctx.fillStyle = "#a8f04a"
      ctx.fillRect((W - width) / 2, p.y2, width, p.h2 / 2 + 12)
      ctx.restore()
    }
    drawLine(ctx, t.line2, p.y2, b)
  },
  "blue-frame": (ctx, img, t) => {
    ctx.fillStyle = "#1746e0"
    ctx.fillRect(0, 0, W, H)
    drawCover(ctx, img, 60, 300, 960, 960, 40)
    const a: LineOptions = { font: GMARKET, size: 92, color: "#ffffff" }
    const b: LineOptions = { font: GMARKET, size: 156, color: "#ffe45c" }
    const p = stackLines(ctx, t, a, b, 30, "top", 1325)
    drawLine(ctx, t.line1, p.y1, a)
    drawLine(ctx, t.line2, p.y2, b)
  },
  sticker: (ctx, img, t) => {
    drawCover(ctx, img, 0, 0, W, H)
    const a: LineOptions = { font: TMON, size: 122, color: "#1a1a1a", maxWidth: 860 }
    const b: LineOptions = { font: TMON, size: 176, color: "#ff3b30", maxWidth: 860 }
    const outlined = { stroke: { color: "#ffffff", width: 44 }, shadow: true }
    const p = stackLines(ctx, t, a, b, 24, "top", 350)
    tilted(ctx, (p.top + p.bottom) / 2, -4, () => {
      drawLine(ctx, t.line1, p.y1, { ...a, ...outlined })
      drawLine(ctx, t.line2, p.y2, { ...b, ...outlined })
      // 둘째 줄 테두리가 첫 줄 글자를 덮지 않게 첫 줄을 한 번 더
      drawLine(ctx, t.line1, p.y1, a)
    })
  },
  basic: (ctx, img, t) => {
    ctx.drawImage(img, 0, 0, W, H)
    // 긴 문구는 좌우가 잘리지 않게 그 줄만 작게
    const fit = (text: string) => {
      let size = 120
      const setFont = () => (ctx.font = `bold ${size}px 'Noto Sans KR', Arial`)
      setFont()
      while (ctx.measureText(text).width > W * 0.88 && size > 40) {
        size -= 2
        setFont()
      }
      return size
    }
    const line = (text: string, y: number, color: string) => {
      fit(text)
      ctx.textAlign = "center"
      ctx.textBaseline = "middle"
      ctx.strokeStyle = "black"
      ctx.lineWidth = 16
      ctx.lineJoin = "round"
      ctx.strokeText(text, W / 2, y)
      ctx.fillStyle = color
      ctx.fillText(text, W / 2, y)
    }
    const y = H * 0.35
    line(t.line1, y, "#FFFF00")
    line(t.line2, y + ((fit(t.line1) + fit(t.line2)) / 2) * 1.08, "white")
  },
}

/** 글꼴은 ensureCoupangThumbnailFonts 로 먼저 불러 둘 것 */
export function drawCoupangThumbnail(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  text: CoupangThumbnailText,
  style: CoupangThumbnailStyleId
): void {
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext("2d")
  if (!ctx) return
  PAINTERS[style](ctx, img, { line1: (text.line1 || "").trim(), line2: (text.line2 || "").trim() })
}
