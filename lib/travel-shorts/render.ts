/** 여행쇼핑숏폼 프레임 — 미리보기·MP4·썸네일이 모두 이 그리기 함수 하나를 씁니다 */

import { warpGrid, warpWithGl, type TravelDepth, type WarpWater } from "@/lib/travel-shorts/depth-camera"
import type { TravelWater } from "@/lib/travel-shorts/water"
import { EXTRA_COVERS, isExtraCover } from "@/lib/travel-shorts/covers"
import { TRAVEL_FRAMES, inkOn, type TravelFrame } from "@/lib/travel-shorts/frames"
import {
  finalizeRecordedVideo,
  pickVideoRecorderMime,
  recorderContainerMime,
} from "@/lib/shotform-recorder-format"
import { startRenderTicker } from "@/lib/shotform-render-ticker"
import {
  DEFAULT_TRAVEL_STYLE,
  captionChunkTimes,
  splitCaption,
  type TravelCoverId,
  type TravelFontId,
  type TravelInfo,
  type TravelLookId,
  type TravelMotion,
  type TravelPhoto,
  type CaptionCue,
  type TravelScriptVariant,
  type TravelStyle,
} from "@/lib/travel-shorts/types"
import { getTravelLang } from "@/lib/travel-shorts/langs"
import { drawAir, drawMotif, drawSceneSwitch, motifOf, sceneSwitch, switchSec, type TravelFxMode } from "@/lib/travel-shorts/fx"
import { keywordSpan } from "@/lib/travel-shorts/caption-marks"
import { travelSfxPlan, type SfxCue } from "@/lib/travel-shorts/sfx-plan"

export const TRAVEL_CANVAS_W = 1080
export const TRAVEL_CANVAS_H = 1920

/** 화면을 채우려면 2배 넘게 늘려야 하는 작은 사진 (쿠팡 841×395 같은 사진) */
export function isSmallPhoto(w: number, h: number): boolean {
  return w > 0 && h > 0 && Math.max(TRAVEL_CANVAS_W / w, TRAVEL_CANVAS_H / h) > 2
}

/** 작은 사진을 9:16 으로 미리 짜 맞춘 그림들. 깊이 카메라는 원본 비율 기준이라 이 그림에는 쓰지 않음 */
export const smallPhotoPosters = new WeakSet<object>()

type PosterCtx = Pick<CanvasRenderingContext2D, "drawImage" | "fillRect"> & { filter: string; fillStyle: unknown; imageSmoothingQuality: ImageSmoothingQuality }

/** 작은 사진 → 9:16: 흐린 배경 위에 사진 전체를 가운데 선명하게 (늘림 최대 1.6배). 크게 늘려 흐려지는 것을 막음 */
export function drawSmallPhotoPoster(ctx: PosterCtx, img: CanvasImageSource, iw: number, ih: number, W = TRAVEL_CANVAS_W, H = TRAVEL_CANVAS_H) {
  ctx.fillStyle = "#111"
  ctx.fillRect(0, 0, W, H)
  ctx.imageSmoothingQuality = "high"
  const cover = Math.max(W / iw, H / ih) * 1.08
  ctx.filter = "blur(36px) brightness(0.72)"
  ctx.drawImage(img, (W - iw * cover) / 2, (H - ih * cover) / 2, iw * cover, ih * cover)
  ctx.filter = "none"
  const fit = Math.min(W / iw, H / ih, 1.6)
  ctx.drawImage(img, (W - iw * fit) / 2, (H - ih * fit) / 2, iw * fit, ih * fit)
}
/** 사진을 눈에 담을 시간 — 짧은 문장이어도 장면을 이만큼은 보여줌 */
export const TRAVEL_MIN_SCENE_SEC = 2.3
const CAPTION_POP_SEC = 0.2
const FONT = "'Pretendard', 'Noto Sans KR', 'Malgun Gothic', sans-serif"
const ACCENT = "#ffe14d"
const SERIF = `'TravelSerif', 'Nanum Myeongjo', serif`
const DISPLAY = `'TravelDisplay', ${FONT}`
const KONKON = `'TravelKonKon', ${FONT}`

const FONT_FILES: Record<string, string> = {
  TravelSerif: "/fonts/travel/NanumMyeongjo-ExtraBold.ttf",
  TravelDisplay: "/fonts/travel/BlackHanSans-Regular.ttf",
  TravelKonKon: "/fonts/travel/onglyph-konkon.ttf",
  TravelGmarket: "/fonts/gmarket-sans-bold.ttf",
  TravelAggro: "/fonts/sb-aggro-bold.ttf",
  TravelTmon: "/fonts/tmon-monsori-black.ttf",
  TravelDoHyeon: "/fonts/do-hyeon-regular.ttf",
}

const FONT_CHOICES: Record<TravelFontId, { font: string; weight: number }> = {
  gothic: { font: FONT, weight: 800 },
  display: { font: DISPLAY, weight: 400 },
  serif: { font: SERIF, weight: 800 },
  konkon: { font: KONKON, weight: 700 },
  gmarket: { font: `'TravelGmarket', ${FONT}`, weight: 400 },
  aggro: { font: `'TravelAggro', ${FONT}`, weight: 400 },
  tmon: { font: `'TravelTmon', ${FONT}`, weight: 400 },
  dohyeon: { font: `'TravelDoHyeon', ${FONT}`, weight: 400 },
}

type Look = {
  font: string
  weight: number
  /** 자막 글자 크기(1080 기준)와 세로 중심 */
  size: number
  centerY: number
  /** 검정 외곽선 두께, 0 = 없음 */
  stroke: number
  /** 사용자가 고른 자막 테두리 굵기. 제목에는 안 씀 */
  captionStroke?: number
  /** true = 번짐만 있는 글자에 까는 얇은 외곽선도 안 그림 */
  noOutline?: boolean
  /** 글자 뒤 검정 번짐 */
  glow: number
  color: string
  letterSpacing: number
  accent: string
  /** 자막 핵심 단어 색. 없으면 한 가지 색 */
  mark?: string
  /** false = 상단 고정 문구 없이 말자막만 (jinny·runbi·may) */
  headline: boolean
  transition: "fade" | "cut" | "slide" | "wipe"
  /** 카메라 움직임 배율 */
  camera: number
  /** true = 진행바·지역 칩·끝 댓글 카드 없이 자막만 (클린 릴스형) */
  minimal?: boolean
  /** true = '광고'를 오른쪽 위 작은 글씨로 */
  adCorner?: boolean
  /** 자막 뒤 상자 */
  box?: TravelFrame["captionBox"]
}

/** maystudio remotion/theme.ts 수치를 캔버스로 옮김 */
const LOOKS: Record<TravelLookId, Look> = {
  clean: { font: FONT, weight: 800, size: 84, centerY: 0.46, stroke: 0, glow: 14, color: "#ffffff", letterSpacing: -1, accent: ACCENT, headline: false, transition: "cut", camera: 0.7, minimal: true, adCorner: true },
  deal: { font: DISPLAY, weight: 400, size: 84, centerY: 0.66, stroke: 15, glow: 0, color: "#ffffff", letterSpacing: -1, accent: ACCENT, headline: true, transition: "slide", camera: 1.5 },
  emotional: { font: SERIF, weight: 800, size: 74, centerY: 0.66, stroke: 0, glow: 24, color: "#ffffff", letterSpacing: 0, accent: "#ffffff", headline: true, transition: "fade", camera: 0.8 },
  luxury: { font: FONT, weight: 600, size: 70, centerY: 0.68, stroke: 0, glow: 18, color: "#f6ebd9", letterSpacing: 2, accent: "#d8b46a", headline: true, transition: "wipe", camera: 0.8 },
  jinny: { font: SERIF, weight: 800, size: 84, centerY: 0.42, stroke: 4, glow: 14, color: "#ffffff", letterSpacing: 0, accent: "#ffffff", headline: false, transition: "cut", camera: 0.6 },
  runbi: { font: DISPLAY, weight: 400, size: 92, centerY: 0.5, stroke: 16, glow: 0, color: "#ffffff", letterSpacing: -1, accent: ACCENT, headline: false, transition: "cut", camera: 1.4, adCorner: true },
  may: { font: KONKON, weight: 700, size: 96, centerY: 561 / 1920, stroke: 28, glow: 16, color: "#ffffff", letterSpacing: 8, accent: ACCENT, headline: false, transition: "cut", camera: 1 },
}

function lookOf(style: TravelStyle | undefined): Look {
  const s = style ?? DEFAULT_TRAVEL_STYLE
  const look = LOOKS[s.look] ?? LOOKS.deal
  const frame: TravelFrame | undefined = s.frame && TRAVEL_FRAMES[s.frame]
  const lang = getTravelLang(s.lang)
  const accent = s.accent || look.accent
  // 색 카드·상자의 진한 제목색은 사진 위 자막에서는 안 읽힘
  const mark = accent === "#ffffff" || (frame && inkOn(accent) === "#ffffff") ? ACCENT : accent
  return {
    ...look,
    ...(s.plainCaption || mark === (s.captionColor ?? look.color) ? {} : { mark }),
    ...(s.font ? FONT_CHOICES[s.font] : {}),
    // 한글 꾸밈 글꼴에는 다른 나라 글자가 없음
    ...(lang ? { font: lang.font ?? FONT, weight: 800, letterSpacing: 0 } : {}),
    ...(s.accent ? { accent: s.accent } : {}),
    ...(s.captionColor ? { color: s.captionColor } : {}),
    size: look.size * (s.captionScale ?? 1),
    captionStroke: s.captionStroke,
    // 여백 틀은 사진 아래쪽에 자막 (위 여백의 제목과 겹치지 않게)
    centerY: s.captionY ?? frame?.captionY ?? (s.band ? 0.7 : look.centerY),
    ...(frame?.captionBox
      ? {
          box: frame.captionBox,
          ...(s.captionColor ? {} : { color: frame.captionBox === "dark" ? "#ffffff" : frame.captionBox === "accent" ? inkOn(accent) : "#0e1016" }),
          // 밝은 상자 위에서는 노랑 같은 강조색이 안 보임
          ...(frame.captionBox === "dark" ? {} : { mark: undefined }),
        }
      : {}),
  }
}

/** 화면 효과가 '없음'일 때 고른 템플릿이 전환 없이 바로 바뀌는지 */
export const travelCutsOnly = (style: TravelStyle) => style.fx === "off" && lookOf(style).transition === "cut"
/** 설정 화면 슬라이더의 시작 위치 */
export const travelCaptionY = (style: TravelStyle) => lookOf(style).centerY
/** 지금 자막 테두리 굵기. 상자 자막은 테두리가 없어 null */
export function travelCaptionStroke(style: TravelStyle): number | null {
  const look = lookOf(style)
  if (look.box) return null
  return look.captionStroke ?? (look.minimal ? 3 : look.stroke || (look.glow ? GLOW_OUTLINE : 0))
}

const loadedFonts = new Map<string, Promise<void>>()

/** 스타일 글꼴을 캔버스에 쓰기 전에 불러 둠 (실패해도 기본 글꼴로 그림) */
export function ensureTravelFonts(style: TravelStyle | undefined): Promise<void> {
  const family = Object.keys(FONT_FILES).find((f) => lookOf(style).font.includes(f))
  if (!family || typeof FontFace === "undefined") return Promise.resolve()
  if (!loadedFonts.has(family)) {
    loadedFonts.set(
      family,
      new FontFace(family, `url(${FONT_FILES[family]})`)
        .load()
        .then((face) => void document.fonts.add(face))
        .catch(() => void loadedFonts.delete(family))
    )
  }
  return loadedFonts.get(family)!
}

export type TravelTimeline = {
  scenes: Array<[number, number]>
  /** 목소리에서 잰 자막 시각. 없으면 글자 수로 어림 */
  cues?: CaptionCue[][]
  durationSec: number
}

export type TravelFrameInput = {
  variant: TravelScriptVariant
  images: Map<string, ImageBitmap>
  /** 사진 id → 움직이는 클립. 있으면 사진 대신 재생 */
  videos?: Map<string, HTMLVideoElement>
  timeline: TravelTimeline
  info: TravelInfo
  adLabel: boolean
  commentKeyword: string
  /** 마지막 장면 안내 (travelEnding). "" = 안 띄움, 없으면 기본 안내 */
  ending?: string
  style?: TravelStyle
  /** 채널 로고 (style.logo 를 불러 둔 것) */
  logo?: CanvasImageSource
  /** 서버 렌더: 클립의 since 초 프레임 (있으면 videos 대신 씀) */
  clipFrame?: (photoId: string, since: number) => SceneSource | undefined
  /** 사진 id → 세로로 자를 때 주인공의 가로 위치(0 왼쪽 ~ 1 오른쪽). 없으면 가운데 */
  focusX?: Map<string, number>
  /** 사진별 물 자리 (일렁이게) */
  water?: Map<string, TravelWater>
  /** 사진별 주인공 세로 위치 0~1 (카메라가 다가갈 자리) */
  focusY?: Map<string, number>
  /** 사진 id → 깊이 지도. 있으면 입체 카메라로 그림 */
  depth?: Map<string, TravelDepth>
  /** 서버 렌더: 깊이대로 옮겨 그리는 방법 (브라우저는 WebGL) */
  warp?: typeof warpWithGl
  /** 영상 맨 앞 한 장면으로 넣는 썸네일 */
  firstFrame?: CanvasImageSource
}

/** 첫 장면이 당겨 들어가는 시간 */
const OPENING_SEC = 0.7
/** 맨 앞 썸네일이 보이는 시간 — 30fps 첫 장면 하나 */
const FIRST_FRAME_SEC = 1 / 30 - 0.001

/** 음성이 없을 때 글자 수로 장면 길이를 추정 (말하는 속도 ≈ 초당 6.5자) */
export function estimateTravelTimeline(variant: TravelScriptVariant): TravelTimeline {
  let t = 0
  const scenes = variant.scenes.map((scene) => {
    const chars = scene.line.replace(/\s/g, "").length
    const len = scene.sec ?? Math.max(TRAVEL_MIN_SCENE_SEC, chars / 6.5 + 0.4)
    const span: [number, number] = [t, t + len]
    t += len
    return span
  })
  return { scenes, durationSec: t }
}

export function sceneIndexAt(timeline: TravelTimeline, t: number): number {
  const idx = timeline.scenes.findIndex(([, end]) => t < end)
  return idx === -1 ? timeline.scenes.length - 1 : idx
}

/**
 * 상세페이지 사진은 가로 사진을 정사각 캔버스에 넣고 위아래를 흰색 등 단색으로 채운 경우가 많아,
 * 그대로 꽉 채우면 화면 위아래에 띠가 생김 → 모서리 색과 같은 줄·열을 바깥에서부터 걷어냄
 */
function contentBox(bmp: ImageBitmap): { sx: number; sy: number; sw: number; sh: number } | null {
  const scale = Math.min(1, 256 / Math.max(bmp.width, bmp.height))
  const w = Math.max(1, Math.round(bmp.width * scale))
  const h = Math.max(1, Math.round(bmp.height * scale))
  const canvas = document.createElement("canvas")
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!
  ctx.drawImage(bmp, 0, 0, w, h)
  const data = ctx.getImageData(0, 0, w, h).data
  const isBg = (x: number, y: number) => {
    const i = (y * w + x) * 4
    return Math.abs(data[i]! - data[0]!) + Math.abs(data[i + 1]! - data[1]!) + Math.abs(data[i + 2]! - data[2]!) < 24
  }
  const rowIsBg = (y: number) => {
    for (let x = 0; x < w; x += 1) if (!isBg(x, y)) return false
    return true
  }
  const colIsBg = (x: number, y0: number, y1: number) => {
    for (let y = y0; y < y1; y += 1) if (!isBg(x, y)) return false
    return true
  }
  let top = 0
  while (top < h && rowIsBg(top)) top += 1
  let bottom = h
  while (bottom > top && rowIsBg(bottom - 1)) bottom -= 1
  let left = 0
  while (left < w && colIsBg(left, top, bottom)) left += 1
  let right = w
  while (right > left && colIsBg(right - 1, top, bottom)) right -= 1
  if (top === 0 && left === 0 && bottom === h && right === w) return null
  // 단색 사진·로고처럼 거의 전부가 '여백'이면 자르지 않음
  if (right - left < w * 0.3 || bottom - top < h * 0.3) return null
  // 축소본 1px = 원본 여러 px → 경계의 번진 여백이 남지 않게 한 칸 더 안쪽으로
  const sx = Math.min(bmp.width - 1, Math.ceil((left + (left ? 1 : 0)) / scale))
  const sy = Math.min(bmp.height - 1, Math.ceil((top + (top ? 1 : 0)) / scale))
  const ex = Math.max(sx + 1, Math.floor((right - (right < w ? 1 : 0)) / scale))
  const ey = Math.max(sy + 1, Math.floor((bottom - (bottom < h ? 1 : 0)) / scale))
  return { sx, sy, sw: ex - sx, sh: ey - sy }
}

/** 단색 여백을 걷어낸 사진 */
export async function loadPhotoBitmap(blob: Blob): Promise<ImageBitmap> {
  const bmp = await createImageBitmap(blob)
  const box = contentBox(bmp)
  if (!box) return bmp
  const cropped = await createImageBitmap(bmp, box.sx, box.sy, box.sw, box.sh)
  bmp.close()
  return cropped
}

/** @param lite 라이트판은 예전처럼 작은 사진도 화면을 꽉 채움 */
export async function loadTravelImages(photos: TravelPhoto[], lite = false): Promise<Map<string, ImageBitmap>> {
  const load = async (p: TravelPhoto) => (lite ? loadPhotoBitmap(p.blob) : posterIfSmall(await loadPhotoBitmap(p.blob)))
  const entries = await Promise.all(photos.map(async (p) => [p.id, await load(p)] as const))
  return new Map(entries)
}

/** 작은 사진은 화면에 맞게 미리 짜 맞춤 (그대로 화면을 채우면 몇 배로 늘어나 흐려짐) */
async function posterIfSmall(bmp: ImageBitmap): Promise<ImageBitmap> {
  if (!isSmallPhoto(bmp.width, bmp.height)) return bmp
  const canvas = Object.assign(document.createElement("canvas"), { width: TRAVEL_CANVAS_W, height: TRAVEL_CANVAS_H })
  drawSmallPhotoPoster(canvas.getContext("2d")!, bmp, bmp.width, bmp.height)
  bmp.close()
  const poster = await createImageBitmap(canvas)
  smallPhotoPosters.add(poster)
  return poster
}

export async function loadTravelVideos(photos: TravelPhoto[]): Promise<Map<string, HTMLVideoElement>> {
  const entries = await Promise.all(
    photos
      .filter((p) => p.video)
      .map(
        (p) =>
          new Promise<[string, HTMLVideoElement] | null>((resolve) => {
            const video = document.createElement("video")
            video.muted = true
            video.playsInline = true
            video.preload = "auto"
            video.onloadeddata = () => resolve([p.id, video])
            video.onerror = () => resolve(null)
            video.src = URL.createObjectURL(p.video!)
          })
      )
  )
  return new Map(entries.filter((e): e is [string, HTMLVideoElement] => e !== null))
}

export function disposeTravelVideos(videos: Map<string, HTMLVideoElement>) {
  videos.forEach((video) => {
    video.pause()
    URL.revokeObjectURL(video.src)
    video.removeAttribute("src")
    video.load()
  })
}

/** 직접 올린 영상의 첫 장면을 정지 이미지로 (AI 분류·썸네일용) */
export async function videoPosterBlob(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file)
  try {
    const video = document.createElement("video")
    video.muted = true
    video.playsInline = true
    video.src = url
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve()
      video.onerror = () => reject(new Error("영상을 읽지 못했습니다. MP4 파일을 올려 주세요."))
    })
    video.currentTime = Math.min(0.5, (video.duration || 1) / 2)
    await new Promise<void>((resolve) => {
      video.onseeked = () => resolve()
    })
    const canvas = document.createElement("canvas")
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    canvas.getContext("2d")!.drawImage(video, 0, 0)
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("첫 장면 추출 실패"))), "image/jpeg", 0.9)
    )
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** 영상 길이(초). 알 수 없으면 0 */
export async function videoSeconds(file: Blob): Promise<number> {
  const url = URL.createObjectURL(file)
  try {
    const video = document.createElement("video")
    video.preload = "metadata"
    video.src = url
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve()
      video.onerror = () => reject(new Error("영상을 읽지 못했습니다. MP4 파일을 올려 주세요."))
    })
    return Number.isFinite(video.duration) ? video.duration : 0
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** AI 전송용 축소 JPEG data URL (여백 제거) */
export async function photoToSmallDataUrl(blob: Blob, maxSide = 640, quality = 0.72): Promise<string> {
  const bmp = await loadPhotoBitmap(blob)
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement("canvas")
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  bmp.close()
  return canvas.toDataURL("image/jpeg", quality)
}

/**
 * AI 영상화 입력용: 가로 사진을 주인공(focusX) 중심으로 9:16 세로로 잘라 JPEG data URL 로.
 * 가로 사진을 그대로 보내면 가로 영상이 돌아와 화면에서 다시 잘리고 주인공이 빠짐 (maystudio crop916)
 */
export async function photoToVerticalDataUrl(blob: Blob, focusX = 0.5, maxSide = 960, quality = 0.85): Promise<string> {
  const bmp = await loadPhotoBitmap(blob)
  const ratio = 9 / 16
  const wide = bmp.width / bmp.height > ratio + 0.02
  const sw = wide ? Math.round(bmp.height * ratio) : bmp.width
  const sh = wide ? bmp.height : Math.min(bmp.height, Math.round(bmp.width / ratio))
  const sx = wide ? Math.round(Math.min(bmp.width - sw, Math.max(0, focusX * bmp.width - sw / 2))) : 0
  const sy = Math.round((bmp.height - sh) / 2)
  const scale = Math.min(1, maxSide / Math.max(sw, sh))
  const canvas = document.createElement("canvas")
  canvas.width = Math.round(sw * scale)
  canvas.height = Math.round(sh * scale)
  canvas.getContext("2d")!.drawImage(bmp, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
  bmp.close()
  return canvas.toDataURL("image/jpeg", quality)
}

const easeOut = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3)

/** 진행률 p(0~1)에 따른 확대·이동 — 화면을 항상 꽉 채우도록 1.0 이상으로만 확대 */
function motionTransform(motion: TravelMotion, p: number): { zoom: number; dx: number; dy: number } {
  const e = p * (2 - p) * 0.5 + p * 0.5
  switch (motion) {
    case "push-in":
      return { zoom: 1.04 + 0.12 * e, dx: 0, dy: 0 }
    case "pull-out":
      return { zoom: 1.16 - 0.12 * e, dx: 0, dy: 0 }
    case "pan-left":
      return { zoom: 1.14, dx: 0.05 - 0.1 * e, dy: 0 }
    case "pan-right":
      return { zoom: 1.14, dx: -0.05 + 0.1 * e, dy: 0 }
    case "rise":
      return { zoom: 1.14, dx: 0, dy: 0.05 - 0.1 * e }
  }
}

/** 깊이를 모르는 사진: 모두 같은 거리 = 평평한 카메라와 같은 움직임 */
const EVEN_DEPTH: TravelDepth = { w: 2, h: 2, data: new Uint8Array(4).fill(128) }

const ease = (x: number) => x * x * (3 - 2 * x)

/** '고급스럽게'일 때의 카메라: 볼거리(ax, ay = 화면 안 자리 0~1)를 붙잡고 더 깊게 움직임 */
function cinemaTransform(motion: TravelMotion, p: number, ax: number, ay: number): { zoom: number; dx: number; dy: number } {
  const hold = (zoom: number, dx = 0, dy = 0) => ({ zoom, dx: dx + (0.5 - ax) * (zoom - 1), dy: dy + (0.5 - ay) * (zoom - 1) })
  // 끝에서 멈춰 서지 않게 일정한 속도를 조금 섞음
  const e = 0.65 * ease(p) + 0.35 * p
  switch (motion) {
    case "push-in":
      return hold(1.02 + 0.3 * e)
    case "pull-out":
      return hold(1.34 - 0.3 * e)
    case "rise":
      // 훅 다가간 뒤 천천히 머묾
      return hold(1.02 + 0.2 * easeOut(p / 0.3) + 0.08 * p)
    case "pan-left":
      return { zoom: 1.2 + 0.05 * e, dx: 0.09 - 0.18 * e, dy: 0.045 - 0.09 * e }
    case "pan-right":
      return { zoom: 1.2 + 0.05 * e, dx: -0.09 + 0.18 * e, dy: 0.045 - 0.09 * e }
  }
}

/** 사진의 주인공이 잘린 화면 안에서 놓이는 자리 0~1 */
function focusOnScreen(iw: number, ih: number, W: number, H: number, focusX: number, focusY: number): [number, number] {
  const fit = Math.max(W / iw, H / ih)
  const w = W / (iw * fit)
  const h = H / (ih * fit)
  const at = (v: number) => Math.min(0.85, Math.max(0.15, v))
  return [at((focusX - Math.min(1 - w, Math.max(0, focusX - w / 2))) / w), at((focusY - (1 - h) / 2) / h)]
}

/** 깊이가 있으면 평평할 때보다 크게 움직여도 어색하지 않음 */
const DEPTH_CAMERA = 1.5

type SceneSource = ImageBitmap | HTMLVideoElement

function sourceSize(src: SceneSource): [number, number] {
  // 서버(@napi-rs/canvas)에는 HTMLVideoElement 가 없음
  return typeof HTMLVideoElement !== "undefined" && src instanceof HTMLVideoElement
    ? [src.videoWidth, src.videoHeight]
    : [src.width, src.height]
}

/** 클립이 디코딩돼 있으면 클립, 아니면 사진 */
function sceneSource(input: TravelFrameInput, photoId: string, since: number): SceneSource | undefined {
  const frame = input.clipFrame?.(photoId, since)
  if (frame) return frame
  const video = input.videos?.get(photoId)
  return video && video.readyState >= 2 ? video : input.images.get(photoId)
}

/**
 * 지금 장면의 클립만 장면 시각에 맞춰 둠. 재생 중엔 클립이 스스로 흘러가고 크게 어긋날 때만 맞추며,
 * 클립이 장면보다 짧으면 마지막 프레임에서 멈춘 채 카메라 움직임만 이어짐
 */
function syncSceneVideos(input: TravelFrameInput, activeId: string, since: number, live: boolean) {
  input.videos?.forEach((video, id) => {
    if (id !== activeId) {
      if (!video.paused) video.pause()
      return
    }
    const end = Math.max(0, (video.duration || 0) - 0.05)
    const target = Math.min(since, end)
    if (Math.abs(video.currentTime - target) > (live ? 0.3 : 0.04)) video.currentTime = target
    if (live && video.paused && target < end) void video.play().catch(() => undefined)
    if (!live && !video.paused) video.pause()
  })
}

function drawPhoto(
  ctx: CanvasRenderingContext2D,
  img: SceneSource | undefined,
  motion: TravelMotion,
  p: number,
  alpha: number,
  camera = 1,
  focusX = 0.5,
  depth?: { map: TravelDepth; warp: typeof warpWithGl; water?: WarpWater },
  /** 사진이 차지하는 높이 (여백 틀이면 화면보다 낮음) */
  H = ctx.canvas.height,
  W = ctx.canvas.width,
  /** '고급스럽게' 카메라가 다가갈 세로 위치 0~1. 없으면 기본 카메라 */
  cinemaY?: number
) {
  const [iw, ih] = img ? sourceSize(img) : [0, 0]
  if (!img || !iw || !ih) {
    ctx.fillStyle = "#1f2937"
    ctx.fillRect(0, 0, W, H)
    return
  }
  const m = cinemaY === undefined ? motionTransform(motion, p) : cinemaTransform(motion, p, ...focusOnScreen(iw, ih, W, H, focusX, cinemaY))
  if (depth && !smallPhotoPosters.has(img)) {
    const fit = Math.max(W / iw, H / ih)
    const w = W / (iw * fit)
    const h = H / (ih * fit)
    const k = camera * (cinemaY === undefined ? DEPTH_CAMERA : 1)
    const grid = warpGrid(depth.map, {
      w,
      h,
      x: Math.min(1 - w, Math.max(0, focusX - w / 2)),
      y: (1 - h) / 2,
      zoom: 1 + (m.zoom - 1) * k,
      dx: m.dx * k,
      dy: m.dy * k,
    })
    const warped = depth.warp(img as ImageBitmap, grid, W, H, depth.water)
    if (warped) {
      ctx.save()
      ctx.globalAlpha = alpha
      ctx.drawImage(warped, 0, 0, W, H)
      ctx.restore()
      return
    }
  }
  const zoom = 1 + (m.zoom - 1) * camera
  const dx = m.dx * camera
  const dy = m.dy * camera
  const cover = Math.max(W / iw, H / ih) * zoom
  const dw = iw * cover
  const dh = ih * cover
  const maxX = (dw - W) / 2
  const maxY = (dh - H) / 2
  // 가로로 남는 사진은 주인공(focusX)이 가운데 오게 자르고, 카메라 이동은 그 안에서만
  const centered = (w: number) => Math.min(0, Math.max(W - w, W / 2 - focusX * w))
  // 다가가는 카메라는 화면 가운데를 기준으로 커져야 붙잡은 자리가 흔들리지 않음
  const baseX = cinemaY === undefined ? centered(dw) : W / 2 + (centered(dw / zoom) - W / 2) * zoom
  const x = Math.min(0, Math.max(W - dw, baseX + Math.max(-maxX, Math.min(maxX, dx * W))))
  const y = (H - dh) / 2 + Math.max(-maxY, Math.min(maxY, dy * H))
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.imageSmoothingQuality = "high"
  ctx.drawImage(img, x, y, dw, dh)
  ctx.restore()
}

function fitFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  weight: number,
  size: number,
  maxW: number,
  font = FONT
): number {
  let s = size
  ctx.font = `${weight} ${s}px ${font}`
  while (s > 18 && ctx.measureText(text).width > maxW) {
    s -= 2
    ctx.font = `${weight} ${s}px ${font}`
  }
  return s
}

/** 스타일대로 외곽선·번짐을 입힌 글자 (ctx.font·letterSpacing 은 미리 정해 둠) */
/** 번짐만 있는 스타일에 까는 얇은 외곽선 */
const GLOW_OUTLINE = 7

function lookText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, fill: string, look: Look, u: number) {
  ctx.save()
  if (look.minimal) {
    // 클린 릴스형: 아래로 살짝 떨어진 부드러운 그림자 + 아주 얇은 테두리 (밝은 배경에 회색 띠가 안 생기게)
    ctx.shadowColor = "rgba(0,0,0,0.55)"
    ctx.shadowBlur = look.glow * u
    ctx.shadowOffsetY = 3 * u
    ctx.lineJoin = "round"
    ctx.strokeStyle = "rgba(0,0,0,0.35)"
    ctx.lineWidth = 3 * u
    ctx.strokeText(text, x, y)
    ctx.fillStyle = fill
    ctx.fillText(text, x, y)
    // 밝은 배경(흰 건물·흐린 하늘)에서도 글자 가장자리가 보이게 짧은 그림자를 한 번 더
    ctx.shadowColor = "rgba(0,0,0,0.45)"
    ctx.shadowBlur = 4 * u
    ctx.shadowOffsetY = 2 * u
    ctx.fillText(text, x, y)
    ctx.restore()
    return
  }
  if (look.glow) {
    ctx.shadowColor = "rgba(0,0,0,0.75)"
    ctx.shadowBlur = look.glow * u
  }
  if (look.stroke) {
    ctx.lineJoin = "round"
    ctx.miterLimit = 2
    ctx.strokeStyle = "rgba(0,0,0,0.92)"
    ctx.lineWidth = look.stroke * u
    ctx.strokeText(text, x, y)
    ctx.shadowColor = "transparent"
  } else if (look.glow && !look.noOutline) {
    // 번짐만 있는 스타일은 복잡한 사진 위에서 안 읽혀 얇은 외곽선을 깖
    ctx.lineJoin = "round"
    ctx.strokeStyle = "rgba(0,0,0,0.55)"
    ctx.lineWidth = GLOW_OUTLINE * u
    ctx.strokeText(text, x, y)
  }
  ctx.fillStyle = fill
  ctx.fillText(text, x, y)
  ctx.restore()
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

function drawGradients(ctx: CanvasRenderingContext2D, light = false) {
  const W = ctx.canvas.width
  const H = ctx.canvas.height
  // light: 클린 릴스형 — 하늘·바다가 탁해지지 않게 위아래만 살짝
  const [topH, topA, botY, botA] = light ? [0.18, 0.35, 0.72, 0.3] : [0.34, 0.62, 0.55, 0.6]
  const top = ctx.createLinearGradient(0, 0, 0, H * topH)
  top.addColorStop(0, `rgba(0,0,0,${topA})`)
  top.addColorStop(1, "rgba(0,0,0,0)")
  ctx.fillStyle = top
  ctx.fillRect(0, 0, W, H * topH)
  const bottom = ctx.createLinearGradient(0, H * botY, 0, H)
  bottom.addColorStop(0, "rgba(0,0,0,0)")
  bottom.addColorStop(1, `rgba(0,0,0,${botA})`)
  ctx.fillStyle = bottom
  ctx.fillRect(0, H * botY, W, H * (1 - botY))
}

function drawHeadline(ctx: CanvasRenderingContext2D, headline: [string, string], u: number, big: boolean, look: Look) {
  const W = ctx.canvas.width
  const H = ctx.canvas.height
  const maxW = W * 0.88
  ctx.textAlign = "center"
  ctx.textBaseline = "alphabetic"
  const base = big ? 1.45 : 1
  const y1 = H * (big ? 0.3 : 0.125)
  // 고딕은 굵게, 명조·디스플레이체는 글꼴 자체 굵기 그대로
  const w1 = look.font === FONT ? 800 : look.weight
  const w2 = look.font === FONT ? 900 : look.weight
  const strokeLook = (px: number): Look => ({ ...look, stroke: look.stroke ? px * base : 0, glow: look.glow * base })
  const s1 = fitFont(ctx, headline[0], w1, 68 * u * base, maxW, look.font)
  lookText(ctx, headline[0], W / 2, y1, look.color, strokeLook(12), u)
  const s2 = fitFont(ctx, headline[1], w2, 84 * u * base, maxW, look.font)
  lookText(ctx, headline[1], W / 2, y1 + s1 * 0.25 + s2 * 1.05, look.accent, strokeLook(14), u)
}

/** 화면 아래 채널 이름 워터마크 */
function drawHandle(ctx: CanvasRenderingContext2D, handle: string, u: number) {
  ctx.save()
  ctx.font = `700 ${30 * u}px ${FONT}`
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.globalAlpha = 0.72
  ctx.shadowColor = "rgba(0,0,0,0.6)"
  ctx.shadowBlur = 8 * u
  ctx.fillStyle = "#ffffff"
  ctx.fillText(handle, ctx.canvas.width / 2, ctx.canvas.height * 0.965)
  ctx.restore()
}

const LOGO_SIZE = 96
/** 인스타 릴스 위쪽 UI(약 8%) 아래로 — 상단 고정 문구가 없는 스타일만 */
const SAFE_TOP = 170

function drawLogo(ctx: CanvasRenderingContext2D, logo: CanvasImageSource, u: number, top = 40, left = 0) {
  const s = LOGO_SIZE * u
  const iw = Number((logo as { width?: number }).width) || s
  const ih = Number((logo as { height?: number }).height) || s
  const k = Math.min(s / iw, s / ih)
  ctx.save()
  ctx.shadowColor = "rgba(0,0,0,0.35)"
  ctx.shadowBlur = 10 * u
  ctx.drawImage(logo, (40 + left) * u + (s - iw * k) / 2, top * u + (s - ih * k) / 2, iw * k, ih * k)
  ctx.restore()
}

/** 광고 표시·지역 글꼴 (일본어·중국어는 한자가 있는 글꼴로) */
const uiFont = (langId?: string) => getTravelLang(langId)?.font ?? FONT

/** 오른쪽 위 작은 '광고' 글씨 (인스타 여행 계정들이 쓰는 방식) */
function drawAdCorner(ctx: CanvasRenderingContext2D, u: number, langId?: string) {
  ctx.save()
  ctx.font = `700 ${32 * u}px ${uiFont(langId)}`
  ctx.textAlign = "right"
  ctx.textBaseline = "top"
  ctx.shadowColor = "rgba(0,0,0,0.7)"
  ctx.shadowBlur = 8 * u
  ctx.fillStyle = "rgba(255,255,255,0.92)"
  ctx.fillText(`[${getTravelLang(langId)?.ad ?? "광고"}]`, ctx.canvas.width - 40 * u, (SAFE_TOP + 6) * u)
  ctx.restore()
}

function drawAdBadge(ctx: CanvasRenderingContext2D, u: number, left = 0, top = 44, langId?: string) {
  ctx.font = `700 ${30 * u}px ${uiFont(langId)}`
  const label = getTravelLang(langId)?.ad ?? "광고"
  const w = ctx.measureText(label).width + 28 * u
  const x = 36 * u + left
  const y = top * u
  roundRect(ctx, x, y, w, 46 * u, 10 * u)
  ctx.fillStyle = "rgba(0,0,0,0.45)"
  ctx.fill()
  ctx.fillStyle = "#ffffff"
  ctx.textAlign = "left"
  ctx.textBaseline = "middle"
  ctx.fillText(label, x + 14 * u, y + 24 * u)
}

function drawLocationChip(ctx: CanvasRenderingContext2D, text: string, u: number, langId?: string) {
  ctx.font = `700 ${30 * u}px ${uiFont(langId)}`
  // 서버에는 이모지 글꼴이 없어 핀은 직접 그림
  const pin = 22 * u
  const w = ctx.measureText(text).width + 32 * u + pin
  const x = ctx.canvas.width - 36 * u - w
  const y = 44 * u
  roundRect(ctx, x, y, w, 46 * u, 23 * u)
  ctx.fillStyle = "rgba(255,255,255,0.88)"
  ctx.fill()
  const px = x + 16 * u + pin / 2
  const py = y + 20 * u
  ctx.beginPath()
  ctx.arc(px, py, 8 * u, Math.PI * 0.8, Math.PI * 2.2)
  ctx.lineTo(px, py + 15 * u)
  ctx.closePath()
  ctx.fillStyle = "#e5484d"
  ctx.fill()
  ctx.beginPath()
  ctx.arc(px, py, 3.2 * u, 0, Math.PI * 2)
  ctx.fillStyle = "#ffffff"
  ctx.fill()
  ctx.fillStyle = "#111827"
  ctx.textAlign = "left"
  ctx.textBaseline = "middle"
  ctx.fillText(text, x + 16 * u + pin + 6 * u, y + 24 * u)
}

/** i번째 장면의 자막 조각과 시각. 목소리에서 잰 시각이 있으면 그대로, 없으면 글자 수로 어림 */
export function speechChunks(line: string, timeline: TravelTimeline, i: number) {
  const [from, to] = timeline.scenes[i] ?? [0, 0]
  const sec = to - from
  const cues = timeline.cues?.[i]
  const now = splitCaption(line)
  if (cues?.length) {
    const letters = (s: string) => s.replace(/\s/g, "")
    // 글만 고친 장면도 조각 수가 같으면 잰 시각을 씀
    const texts = letters(cues.map((c) => c.text).join("")) === letters(line) ? cues.map((c) => c.text) : now.length === cues.length ? now : null
    if (texts) return texts.map((text, k) => ({ text, start: cues[k]!.at, end: cues[k + 1]?.at ?? sec }))
  }
  return captionChunkTimes(now, sec, { minSec: 0.7, lastMinSec: i === timeline.scenes.length - 1 ? 1.4 : 0.7 })
}

function drawCaption(
  ctx: CanvasRenderingContext2D,
  chunks: ReturnType<typeof speechChunks>,
  sinceStart: number,
  u: number,
  look: Look,
  badge: string | undefined,
  fx: TravelFxMode
) {
  const W = ctx.canvas.width
  const H = ctx.canvas.height
  const cur = chunks.find((c) => sinceStart < c.end) ?? chunks[chunks.length - 1]!
  const rows = [cur.text].filter(Boolean)
  const since = sinceStart - cur.start
  if (!rows.length) return
  const k = easeOut(since / (look.minimal ? 0.15 : CAPTION_POP_SEC))
  const scale = look.minimal ? 0.94 + 0.06 * k : 0.86 + 0.14 * k
  ctx.save()
  ctx.letterSpacing = `${look.letterSpacing * u}px`
  // 클린 릴스형은 오른쪽 좋아요·댓글 버튼 열을 피해 폭을 좁힘
  const maxW = W * (look.minimal ? 0.8 : 0.86)
  const size = Math.min(...rows.map((r) => fitFont(ctx, r, look.weight, look.size * u, maxW, look.font)))
  const lineH = size * (look.minimal ? 1.2 : 1.28)
  ctx.globalAlpha = k
  ctx.translate(W / 2, H * look.centerY)
  ctx.scale(scale, scale)
  ctx.font = `${look.weight} ${size}px ${look.font}`
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  if (look.box) drawCaptionBox(ctx, rows, size, lineH, look, u)
  const ink: Look = look.box
    ? { ...look, stroke: 0, glow: 0, minimal: false }
    : look.captionStroke === undefined ? look
    : { ...look, stroke: look.captionStroke, noOutline: true, minimal: false }
  rows.forEach((row, i) => {
    const y = (i - (rows.length - 1) / 2) * lineH
    const span = look.mark ? keywordSpan(row) : null
    // 핵심 단어 밑으로 쓱 그어지는 형광펜
    if (span && fx !== "off" && !look.box) {
      const left = ctx.measureText(row.slice(0, span[0])).width - ctx.measureText(row).width / 2
      ctx.globalAlpha = k * 0.5
      ctx.fillStyle = look.mark!
      ctx.fillRect(left - 6 * u, y + size * 0.2, (ctx.measureText(row.slice(...span)).width + 12 * u) * easeOut((since - 0.1) / 0.3), size * 0.34)
      ctx.globalAlpha = k
    }
    lookText(ctx, row, 0, y, look.color, ink, u)
    if (!span) return
    // 줄 전체를 그린 뒤 그 단어만 같은 자리에 색을 덧칠 (외곽선이 옆 글자를 덮지 않게)
    const x = ctx.measureText(row.slice(0, span[0])).width - ctx.measureText(row).width / 2
    ctx.textAlign = "left"
    ctx.fillStyle = look.mark!
    ctx.fillText(row.slice(...span), x, y)
    ctx.textAlign = "center"
  })
  ctx.restore()
  if (badge) return drawSceneNote(ctx, badge, H * look.centerY - look.size * 1.28 * u - 56 * u, u, look)
  const motif = fx === "lively" ? motifOf(cur.text) : undefined
  if (motif) {
    const fill = look.mark ?? (look.accent === "#ffffff" ? ACCENT : look.accent)
    drawMotif(ctx, motif.icon, W / 2, H * look.centerY - (look.size * 0.8 + 100) * u, u, since, cur.end - sinceStart, fill, inkOn(fill))
  }
}

/** 자막 뒤 상자. 말풍선은 전체를 한 덩어리로, 나머지는 줄마다 글자 길이에 맞춤 (원점 = 자막 한가운데) */
function drawCaptionBox(ctx: CanvasRenderingContext2D, rows: string[], size: number, lineH: number, look: Look, u: number) {
  const widths = rows.map((r) => ctx.measureText(r).width)
  const padX = 30 * u
  ctx.save()
  if (look.box === "bubble") {
    const w = Math.max(...widths) + 90 * u
    const h = rows.length * lineH + 56 * u
    ctx.shadowColor = "rgba(0,0,0,0.35)"
    ctx.shadowBlur = 26 * u
    ctx.shadowOffsetY = 8 * u
    ctx.fillStyle = "#ffffff"
    ctx.beginPath()
    ctx.roundRect(-w / 2, -h / 2, w, h, 46 * u)
    ctx.moveTo(-w / 2 + 70 * u, h / 2 - 2 * u)
    ctx.lineTo(-w / 2 + 62 * u, h / 2 + 46 * u)
    ctx.lineTo(-w / 2 + 136 * u, h / 2 - 2 * u)
    ctx.closePath()
    ctx.fill()
  } else {
    ctx.fillStyle = look.box === "dark" ? "rgba(8,10,14,0.82)" : look.box === "accent" ? look.accent : "#ffffff"
    widths.forEach((width, i) => {
      const y = (i - (rows.length - 1) / 2) * lineH
      roundRect(ctx, -width / 2 - padX, y - lineH / 2 - 1, width + padX * 2, lineH + 2, 16 * u)
      ctx.fill()
    })
  }
  ctx.restore()
}

/** 자막 위 작은 안내 (여름에만 여는 수영장 등) */
function drawSceneNote(ctx: CanvasRenderingContext2D, text: string, y: number, u: number, look: Look) {
  const W = ctx.canvas.width
  ctx.save()
  // 꾸밈 글꼴은 작은 글씨로 안 읽힘
  const font = look.font.includes("Noto") ? look.font : FONT
  const size = fitFont(ctx, text, 700, 38 * u, W * 0.7, font)
  const w = ctx.measureText(text).width + 44 * u
  const h = size + 28 * u
  roundRect(ctx, (W - w) / 2, y - h / 2, w, h, h / 2)
  ctx.fillStyle = "rgba(0,0,0,0.62)"
  ctx.fill()
  ctx.fillStyle = "#ffffff"
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.fillText(text, W / 2, y + 2 * u)
  ctx.restore()
}

export { travelEnding } from "./cta.ts"

const bare = (s: string) => s.replace(/[\s.,!?'"‘’“”]/g, "")

/** 긴 문구는 가운데와 가장 가까운 띄어쓰기에서 두 줄로 */
function twoRows(text: string): [string, string] {
  if (text.length <= 16) return [text, ""]
  const spaces = [...text.matchAll(/\s/g)].map((m) => m.index!)
  const cut = spaces.sort((a, b) => Math.abs(a - text.length / 2) - Math.abs(b - text.length / 2))[0]
  return cut ? [text.slice(0, cut), text.slice(cut + 1)] : [text, ""]
}

function drawCommentCta(ctx: CanvasRenderingContext2D, keyword: string, sinceStart: number, u: number, langId?: string, ending?: string) {
  const lang = getTravelLang(langId)
  const font = uiFont(langId)
  const W = ctx.canvas.width
  const H = ctx.canvas.height
  const k = easeOut(sinceStart / 0.4)
  const w = W * 0.84
  const h = 150 * u
  const x = (W - w) / 2
  const y = H * 0.83 + (1 - k) * 60 * u
  ctx.save()
  ctx.globalAlpha = k
  roundRect(ctx, x, y, w, h, 28 * u)
  ctx.fillStyle = "rgba(255,255,255,0.94)"
  ctx.fill()
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  const [top, sub] = ending ? twoRows(ending) : lang?.cta(keyword) ?? [`댓글에 '${keyword}' 남겨주세요`, "예약 링크를 바로 보내드려요"]
  ctx.fillStyle = "#111827"
  fitFont(ctx, top, 900, 46 * u, w - 48 * u, font)
  ctx.fillText(top, W / 2, y + (sub ? 54 : 77) * u)
  fitFont(ctx, sub, ending ? 900 : 600, (ending ? 46 : 32) * u, w - 48 * u, font)
  if (!ending) ctx.fillStyle = "#4b5563"
  ctx.fillText(sub, W / 2, y + 108 * u)
  ctx.restore()
}

function drawProgress(ctx: CanvasRenderingContext2D, ratio: number, u: number) {
  const W = ctx.canvas.width
  ctx.fillStyle = "rgba(255,255,255,0.25)"
  ctx.fillRect(0, 0, W, 6 * u)
  ctx.fillStyle = "#ffffff"
  ctx.fillRect(0, 0, W * Math.min(1, Math.max(0, ratio)), 6 * u)
}

/** 여백 틀: 사진이 시작하는 높이와 사진 높이 (1080 기준, 4:5) */
const BAND_TOP = 400
const BAND_PHOTO_H = 1350

/** 위 여백의 제목 두 줄 */
function drawBandTitle(ctx: CanvasRenderingContext2D, headline: [string, string], u: number, look: Look, ink: string, photoTop = BAND_TOP) {
  const W = ctx.canvas.width
  const flat: Look = { ...look, stroke: 0, glow: 0, minimal: false }
  const weight = look.font === FONT ? 900 : look.weight
  ctx.textAlign = "center"
  ctx.textBaseline = "alphabetic"
  fitFont(ctx, headline[0], weight, 92 * u, W * 0.9, look.font)
  lookText(ctx, headline[0], W / 2, (photoTop - 164) * u, ink, flat, u)
  fitFont(ctx, headline[1], weight, 104 * u, W * 0.9, look.font)
  // 밝은 바탕에서는 노랑·흰색 강조가 안 보여 청록으로
  const white = inkOn(ink) === "#ffffff"
  const accent = white && (look.accent === ACCENT || look.accent === "#ffffff") ? "#0a7c86" : look.accent === "#ffffff" ? ACCENT : look.accent
  lookText(ctx, headline[1], W / 2, (photoTop - 50) * u, accent, flat, u)
}

/** 사진 위 제목: 상자 두 개, 왼쪽 정렬, 아래 띠 */
function drawFrameTitle(ctx: CanvasRenderingContext2D, headline: [string, string], u: number, look: Look, kind: NonNullable<TravelFrame["title"]>) {
  const W = ctx.canvas.width
  const weight = look.font === FONT ? 900 : look.weight
  const flat: Look = { ...look, stroke: 0, glow: 0, minimal: false }
  const accent = look.accent === "#ffffff" ? ACCENT : look.accent
  ctx.save()
  ctx.textBaseline = "middle"
  if (kind === "left") {
    const x = 96 * u
    ctx.textAlign = "left"
    const rows = headline.filter((r) => r.trim()).length
    if (rows) {
      ctx.fillStyle = accent
      ctx.fillRect(56 * u, 200 * u, 12 * u, (rows === 2 ? 236 : 110) * u)
    }
    fitFont(ctx, headline[0], weight, 88 * u, W * 0.82, look.font)
    lookText(ctx, headline[0], x, 254 * u, "#ffffff", look, u)
    fitFont(ctx, headline[1], weight, 108 * u, W * 0.82, look.font)
    lookText(ctx, headline[1], x, (headline[0].trim() ? 376 : 254) * u, accent, look, u)
  } else {
    ctx.textAlign = "center"
    const strip = kind === "strip"
    const fills = strip ? ["#ffffff", accent] : ["#0e1016", accent]
    let y = (strip ? 1320 : 170) * u
    headline.forEach((text, i) => {
      if (!text.trim()) return
      const size = fitFont(ctx, text, weight, (i ? 96 : 76) * u, W * 0.84, look.font)
      const h = size + 44 * u
      const w = strip ? W : ctx.measureText(text).width + 64 * u
      ctx.fillStyle = fills[i]!
      ctx.fillRect((W - w) / 2, y, w, h)
      lookText(ctx, text, W / 2, y + h / 2 + size * 0.04, inkOn(fills[i]!), flat, u)
      y += h + (strip ? 0 : 10 * u)
    })
  }
  ctx.restore()
}

/** @param live 재생·녹화 중이면 true — 클립을 재생시키고, 아니면 멈춘 채 해당 시각으로 이동 */
export function drawTravelFrame(ctx: CanvasRenderingContext2D, input: TravelFrameInput, t: number, live = false) {
  const { variant, timeline, info } = input
  const W = ctx.canvas.width
  const H = ctx.canvas.height
  const u = W / TRAVEL_CANVAS_W
  ctx.clearRect(0, 0, W, H)
  if (!variant.scenes.length) return
  if (input.firstFrame && t < FIRST_FRAME_SEC) {
    ctx.drawImage(input.firstFrame, 0, 0, W, H)
    return
  }

  const i = sceneIndexAt(timeline, t)
  const [start, end] = timeline.scenes[i]!
  const scene = variant.scenes[i]!
  const p = (t - start) / Math.max(0.01, end - start)
  const since = t - start
  const sceneSec = end - start
  syncSceneVideos(input, scene.photoId, since, live)
  const fx = (id: string) => input.focusX?.get(id) ?? 0.5
  const look = lookOf(input.style)
  const fxMode = input.style?.fx ?? "lively"
  const fy = (id: string) => (fxMode === "cinema" ? (input.focusY?.get(id) ?? 0.5) : undefined)
  const band = input.style?.band
  const frame: TravelFrame | undefined = input.style?.frame && TRAVEL_FRAMES[input.style.frame]
  /** 사진이 화면 일부에만 놓이는 틀 */
  const inset = frame
    ? frame.rect && { rect: frame.rect, bg: frame.bg ?? "#000000", ink: frame.ink ?? "#ffffff" }
    : band && { rect: [0, BAND_TOP, TRAVEL_CANVAS_W, BAND_PHOTO_H], bg: band === "white" ? "#ffffff" : "#000000", ink: band === "white" ? "#0e1016" : "#ffffff" }
  const [photoX, photoY, photoW, photoH] = inset ? (inset.rect.map((n) => n * u) as [number, number, number, number]) : [0, 0, W, H]
  // AI 클립은 스스로 움직이니 카메라 확대는 절반만 (두 번 움직여 어지럽지 않게)
  const cam = (id: string, src: SceneSource | undefined) => (src && src !== input.images.get(id) ? look.camera * 0.5 : look.camera)
  // 움직이는 클립이 아닌 사진에만
  const depthOf = (id: string, src: SceneSource | undefined) => {
    if (!src || src !== input.images.get(id)) return undefined
    const water = fxMode === "cinema" ? input.water?.get(id) : undefined
    const map = input.depth?.get(id) ?? (water?.w ? EVEN_DEPTH : undefined)
    return map && { map, warp: input.warp ?? warpWithGl, ...(water?.w ? { water: { mask: water, t } } : {}) }
  }
  const curSrc = sceneSource(input, scene.photoId, since)
  const cur = (alpha = 1) => drawPhoto(ctx, curSrc, scene.motion, p, alpha, cam(scene.photoId, curSrc), fx(scene.photoId), depthOf(scene.photoId, curSrc), photoH, photoW, fy(scene.photoId))

  ctx.save()
  if (inset) {
    ctx.fillStyle = inset.bg
    ctx.fillRect(0, 0, W, H)
    ctx.translate(photoX + photoW / 2, photoY + photoH / 2)
    ctx.rotate(((frame?.tilt ?? 0) * Math.PI) / 180)
    ctx.translate(-photoW / 2, -photoH / 2)
    if (frame?.paper) {
      const [side, bottom] = frame.paper.map((n) => n * u) as [number, number]
      ctx.save()
      ctx.shadowColor = "rgba(0,0,0,0.3)"
      ctx.shadowBlur = 40 * u
      ctx.shadowOffsetY = 14 * u
      ctx.fillStyle = "#ffffff"
      ctx.fillRect(-side, -side, photoW + side * 2, photoH + side + bottom)
      ctx.restore()
    }
    roundRect(ctx, 0, 0, photoW, photoH, (frame?.radius ?? 0) * u)
    ctx.clip()
  }
  const kind = sceneSwitch(fxMode, i, input.style?.fxTurn)
  const turnSec = switchSec(fxMode, sceneSec, input.style?.switchSec)
  if (i > 0 && (kind || look.transition !== "cut") && since < turnSec) {
    const prev = variant.scenes[i - 1]!
    const k = easeOut(since / turnSec)
    const prevSec = timeline.scenes[i - 1]![1] - timeline.scenes[i - 1]![0]
    const prevSrc = sceneSource(input, prev.photoId, prevSec)
    const drawPrev = (alpha = 1) => drawPhoto(ctx, prevSrc, prev.motion, 1, alpha, cam(prev.photoId, prevSrc), fx(prev.photoId), depthOf(prev.photoId, prevSrc), photoH, photoW, fy(prev.photoId))
    const prevAt = prevSrc && focusOnScreen(...sourceSize(prevSrc), photoW, photoH, fx(prev.photoId), fy(prev.photoId) ?? 0.5)
    ctx.save()
    if (kind) {
      drawSceneSwitch(ctx, kind, since / turnSec, photoW, photoH, look.accent, drawPrev, cur, prevAt && [prevAt[0] * photoW, prevAt[1] * photoH])
    } else if (look.transition === "slide") {
      ctx.translate(-k * photoW, 0)
      drawPrev()
      ctx.translate(photoW, 0)
      cur()
    } else if (look.transition === "wipe") {
      drawPrev()
      ctx.beginPath()
      ctx.rect(0, 0, k * photoW, photoH)
      ctx.clip()
      cur()
    } else {
      drawPrev()
      drawPhoto(ctx, curSrc, scene.motion, p, since / turnSec, cam(scene.photoId, curSrc), fx(scene.photoId), depthOf(scene.photoId, curSrc), photoH, photoW, fy(scene.photoId))
    }
    ctx.restore()
  } else if (i === 0 && fxMode === "lively" && since < OPENING_SEC) {
    // 첫 장면은 확 당겨 들어가며 시작
    const s = 1 + 0.16 * (1 - easeOut(since / OPENING_SEC))
    ctx.save()
    ctx.translate(photoW / 2, photoH / 2)
    ctx.scale(s, s)
    ctx.translate(-photoW / 2, -photoH / 2)
    cur()
    ctx.restore()
  } else {
    cur()
  }
  const air = fxMode === "off" ? undefined : motifOf(scene.line)?.air
  if (air) drawAir(ctx, air, t, since, photoW, photoH, fxMode)
  ctx.restore()

  const full = !look.minimal && !inset
  if (inset) drawBandTitle(ctx, variant.headline, u, look, inset.ink, inset.rect[1]! - (frame?.paper ? frame.paper[0] + 40 : 0))
  else drawGradients(ctx, look.minimal)
  const chip = full && !info.hideName && info.region.trim()
  if (full) drawProgress(ctx, t / Math.max(0.01, timeline.durationSec), u)
  if (frame?.title) drawFrameTitle(ctx, variant.headline, u, look, frame.title)
  else if (look.headline && !inset) drawHeadline(ctx, variant.headline, u, false, look)
  const insetX = inset ? inset.rect[0]! : 0
  const logoTop = inset ? inset.rect[1]! + 24 : look.headline ? 40 : SAFE_TOP
  if (input.logo) drawLogo(ctx, input.logo, u, logoTop, insetX)
  if (input.adLabel) {
    // 지역 칩이 오른쪽 위를 쓰면 예전처럼 왼쪽 배지
    if (look.adCorner && !chip && !inset) drawAdCorner(ctx, u, input.style?.lang)
    else drawAdBadge(ctx, u, (insetX + (input.logo ? LOGO_SIZE + 16 : 0)) * u, logoTop + 4, input.style?.lang)
  }
  if (chip) drawLocationChip(ctx, info.region.trim(), u, input.style?.lang)
  const isLast = i === variant.scenes.length - 1
  drawCaption(ctx, speechChunks(scene.line, timeline, i), since, u, look, scene.badge, fxMode)
  if (input.style?.handle.trim()) drawHandle(ctx, input.style.handle.trim(), u)

  if (!isLast) return
  if (input.ending === undefined) {
    if (full && input.commentKeyword.trim()) drawCommentCta(ctx, input.commentKeyword.trim(), since, u, input.style?.lang)
  } else if (input.ending && !bare(scene.line).includes(bare(input.ending))) {
    // 대본이 이미 같은 말을 하면 화면에 두 번 나오지 않게
    drawCommentCta(ctx, "", since, u, input.style?.lang, input.ending)
  }
}

/** 썸네일 — 첫 장면 사진 + 큰 헤드카피 */
export function drawTravelThumbnail(ctx: CanvasRenderingContext2D, input: TravelFrameInput) {
  const W = ctx.canvas.width
  const H = ctx.canvas.height
  const u = W / TRAVEL_CANVAS_W
  const first = input.variant.scenes[0]
  ctx.clearRect(0, 0, W, H)
  if (!first) return
  drawPhoto(ctx, input.images.get(first.photoId), first.motion, 0.5, 1)
  ctx.fillStyle = "rgba(0,0,0,0.28)"
  ctx.fillRect(0, 0, W, H)
  const look = lookOf(input.style)
  drawHeadline(ctx, input.variant.headline, u, true, look)
  if (input.adLabel) drawAdBadge(ctx, u, 0, 44, input.style?.lang)
}

/** 썸네일용으로 고른 문구·사진·글꼴을 끼운 입력 (고른 사진이 첫 장면 자리로) */
function coverInput(input: TravelFrameInput): TravelFrameInput {
  const s = input.style
  if (!s) return input
  const { scenes, headline } = input.variant
  const picked = scenes.find((x) => x.photoId === s.coverPhotoId)
  return {
    ...input,
    style: { ...s, font: s.coverFont ?? s.font },
    variant: {
      ...input.variant,
      headline: [s.coverText?.[0].trim() || headline[0], s.coverText?.[1].trim() || headline[1]],
      scenes: picked ? [picked, ...scenes.filter((x) => x !== picked)] : scenes,
    },
  }
}

/** 커버 20종 — 앞 8종은 maystudio covers.tsx 구성, 나머지는 covers.ts. auto 는 채널 스타일을 따르는 기본 썸네일 */
export function drawTravelCover(ctx: CanvasRenderingContext2D, source: TravelFrameInput, cover: TravelCoverId = "auto") {
  const input = coverInput(source)
  const coverFont = source.style?.coverFont ? FONT_CHOICES[source.style.coverFont] : undefined
  const first = input.variant.scenes[0]
  // 가격은 날마다 달라져서, 가격을 앞세운 썸네일(가격 강조·탑승권)을 고른 때만 넣음
  const price = input.info.priceText.trim()
  if (!first || cover === "auto" || cover === "custom" || (cover === "price" && !price)) return drawTravelThumbnail(ctx, input)
  const W = ctx.canvas.width
  const H = ctx.canvas.height
  const u = W / TRAVEL_CANVAS_W
  const look = lookOf(input.style)
  const [h1, h2] = input.variant.headline
  const photo = (x: number, y: number, w: number, h: number) => {
    ctx.save()
    ctx.beginPath()
    ctx.rect(x, y, w, h)
    ctx.clip()
    ctx.translate(0, y + h / 2 - H / 2)
    drawPhoto(ctx, input.images.get(first.photoId), first.motion, 0.5, 1)
    ctx.restore()
  }
  const shade = (alpha: number) => {
    ctx.fillStyle = `rgba(0,0,0,${alpha})`
    ctx.fillRect(0, 0, W, H)
  }
  /** 한 줄 글자 — 폭에 맞춰 줄이고 외곽선·번짐을 입힘 */
  const text = (
    str: string,
    x: number,
    y: number,
    size: number,
    o: { font?: string; weight?: number; color?: string; stroke?: number; glow?: number; align?: CanvasTextAlign; maxW?: number }
  ) => {
    if (!str) return
    ctx.textAlign = o.align ?? "center"
    ctx.textBaseline = "alphabetic"
    fitFont(ctx, str, coverFont?.weight ?? o.weight ?? 900, size * u, (o.maxW ?? 0.88) * W, coverFont?.font ?? o.font ?? FONT)
    lookText(ctx, str, x, y, o.color ?? "#ffffff", { ...look, minimal: false, stroke: o.stroke ?? 0, glow: o.glow ?? 0 }, u)
  }
  ctx.clearRect(0, 0, W, H)

  if (cover === "bold") {
    photo(0, 0, W, H)
    shade(0.35)
    text(h1, W / 2, H * 0.42, 124, { font: DISPLAY, weight: 400, stroke: 18 })
    text(h2, W / 2, H * 0.51, 150, { font: DISPLAY, weight: 400, stroke: 20, color: look.accent })
  } else if (cover === "magazine") {
    photo(0, 0, W, H)
    const g = ctx.createLinearGradient(0, H * 0.5, 0, H)
    g.addColorStop(0, "rgba(0,0,0,0)")
    g.addColorStop(1, "rgba(0,0,0,0.78)")
    ctx.fillStyle = g
    ctx.fillRect(0, H * 0.5, W, H * 0.5)
    ctx.fillStyle = "#ffffff"
    ctx.fillRect(80 * u, H * 0.735, 120 * u, 4 * u)
    text(h1, 80 * u, H * 0.795, 70, { font: SERIF, weight: 800, glow: 18, align: "left", maxW: 0.84 })
    text(h2, 80 * u, H * 0.86, 96, { font: SERIF, weight: 800, glow: 18, align: "left", maxW: 0.84 })
    if (!input.info.hideName) text(input.info.region.trim(), 80 * u, H * 0.9, 34, { weight: 600, glow: 10, align: "left" })
  } else if (cover === "card") {
    photo(0, 0, W, H)
    roundRect(ctx, 60 * u, H * 0.665, W - 120 * u, H * 0.215, 36 * u)
    ctx.fillStyle = "rgba(255,255,255,0.96)"
    ctx.fill()
    text(h1, W / 2, H * 0.745, 62, { weight: 800, color: "#111827", maxW: 0.78 })
    text(h2, W / 2, H * 0.815, 84, { color: "#0a7c86", maxW: 0.78 })
  } else if (cover === "price") {
    photo(0, 0, W, H)
    shade(0.4)
    text(h1, W / 2, H * 0.36, 72, { weight: 800, stroke: 12 })
    text(price, W / 2, H * 0.47, 170, { font: DISPLAY, weight: 400, stroke: 22, color: look.accent })
    text(h2, W / 2, H * 0.55, 84, { stroke: 14 })
  } else if (cover === "frame") {
    ctx.fillStyle = "#ffffff"
    ctx.fillRect(0, 0, W, H)
    photo(60 * u, 60 * u, W - 120 * u, H * 0.7)
    text(h1, W / 2, H * 0.825, 64, { weight: 700, color: "#111827" })
    text(h2, W / 2, H * 0.895, 96, { color: "#111827" })
  } else if (cover === "split") {
    ctx.fillStyle = "#0e1016"
    ctx.fillRect(0, 0, W, H)
    photo(0, 0, W, H * 0.6)
    ctx.fillStyle = look.accent
    ctx.fillRect(80 * u, H * 0.655, 96 * u, 8 * u)
    text(h1, 80 * u, H * 0.74, 72, { weight: 800, align: "left", maxW: 0.84 })
    text(h2, 80 * u, H * 0.82, 104, { color: look.accent, align: "left", maxW: 0.84 })
  } else if (isExtraCover(cover)) {
    const pics = input.variant.scenes.flatMap((s) => {
      const img = input.images.get(s.photoId)
      return img ? [{ img, focusX: input.focusX?.get(s.photoId) ?? 0.5 }] : []
    })
    EXTRA_COVERS[cover]({
      ctx, W, H, u, h1, h2, price, accent: look.accent, pics, text,
      region: input.info.hideName ? "" : input.info.region.trim(),
    })
  } else {
    // may: 콘콘체 + 두꺼운 검정 외곽선
    photo(0, 0, W, H)
    shade(0.18)
    text(h1, W / 2, H * 0.29, 128, { font: KONKON, weight: 700, stroke: 34, glow: 16 })
    text(h2, W / 2, H * 0.375, 128, { font: KONKON, weight: 700, stroke: 34, glow: 16, color: look.accent })
  }
  if (input.adLabel) drawAdBadge(ctx, u, 0, 44, input.style?.lang)
}

/** 커버에 쓰는 글꼴을 모두 불러 둠 (커버는 스타일과 다른 글꼴도 씀) */
export function ensureTravelCoverFonts(style?: TravelStyle): Promise<void> {
  if (typeof FontFace === "undefined") return Promise.resolve()
  return Promise.all(
    [
      ...(["serif", "display", "konkon", "gmarket"] as const).map((font) => ({ ...DEFAULT_TRAVEL_STYLE, font })),
      ...(style ? [style, { ...style, font: style.coverFont ?? style.font }] : []),
    ].map(ensureTravelFonts)
  ).then(() => undefined)
}

const srtTime = (sec: number) => {
  const ms = Math.max(0, Math.round(sec * 1000))
  const pad = (n: number, l = 2) => String(n).padStart(l, "0")
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`
}

export function buildTravelSrt(variant: TravelScriptVariant, timeline: TravelTimeline): string {
  const cues = variant.scenes.flatMap((scene, i) => {
    const [s] = timeline.scenes[i] ?? [0, 0]
    // 화면과 같은 조각으로
    return speechChunks(scene.line, timeline, i).map((c) => ({ s: s + c.start, e: s + c.end, text: c.text }))
  })
  return cues.map((c, n) => `${n + 1}\n${srtTime(c.s)} --> ${srtTime(c.e)}\n${c.text}\n`).join("\n")
}

const sfxBuffers = new Map<string, Promise<AudioBuffer>>()
function loadSfx(audioCtx: BaseAudioContext, src: string): Promise<AudioBuffer> {
  let hit = sfxBuffers.get(src)
  if (!hit) {
    hit = fetch(src).then(async (res) => {
      if (!res.ok) throw new Error(src)
      return audioCtx.decodeAudioData(await res.arrayBuffer())
    })
    hit.catch(() => sfxBuffers.delete(src))
    sfxBuffers.set(src, hit)
  }
  return hit
}

/** 효과음을 미리 불러온 뒤, 부르면 정한 시각부터 예약함. 못 불러온 효과음은 빼고 진행 */
export async function prepareTravelSfx(
  audioCtx: AudioContext,
  dest: AudioNode,
  cues: SfxCue[]
): Promise<(t0: number, fromSec?: number) => AudioBufferSourceNode[]> {
  const loaded = await Promise.all(cues.map((cue) => loadSfx(audioCtx, cue.src).then((buf) => ({ cue, buf }), () => null)))
  return (t0, fromSec = 0) =>
    loaded.flatMap((x) => {
      if (!x || x.cue.at < fromSec - 0.05) return []
      const { at, from, dur, gain: level } = x.cue
      const start = t0 + Math.max(0, at - fromSec)
      const gain = audioCtx.createGain()
      gain.gain.setValueAtTime(level, start)
      gain.gain.setValueAtTime(level, start + dur * 0.85)
      gain.gain.linearRampToValueAtTime(0, start + dur)
      gain.connect(dest)
      const node = audioCtx.createBufferSource()
      node.buffer = x.buf
      node.connect(gain)
      node.start(start, from, dur)
      return [node]
    })
}

/**
 * 캔버스를 실시간으로 그리며 녹화 (영상 길이만큼 걸림).
 * 크롬은 MP4, 그 외 브라우저는 WebM으로 저장됩니다.
 */
export async function recordTravelVideo(args: {
  input: TravelFrameInput
  audioBlob: Blob | null
  onProgress?: (ratio: number) => void
  signal?: AbortSignal
}): Promise<{ blob: Blob; ext: "mp4" | "webm"; fps: number }> {
  const { input, audioBlob, onProgress, signal } = args
  const canvas = document.createElement("canvas")
  canvas.width = TRAVEL_CANVAS_W
  canvas.height = TRAVEL_CANVAS_H
  const ctx = canvas.getContext("2d")!
  await ensureTravelFonts(input.style)
  const stream = canvas.captureStream(30)
  const audioCtx = new AudioContext()
  let source: AudioBufferSourceNode | null = null
  const sfx = input.style?.sfx ?? DEFAULT_TRAVEL_STYLE.sfx
  const dest = audioBlob || sfx ? audioCtx.createMediaStreamDestination() : null
  if (dest) dest.stream.getAudioTracks().forEach((track) => stream.addTrack(track))
  if (audioBlob && dest) {
    const buffer = await audioCtx.decodeAudioData(await audioBlob.arrayBuffer())
    source = audioCtx.createBufferSource()
    source.buffer = buffer
    source.connect(dest)
  }
  const playSfx = sfx && dest ? await prepareTravelSfx(audioCtx, dest, travelSfxPlan(input.timeline, input.variant.scenes)) : null
  const mime = pickVideoRecorderMime(Boolean(dest))
  const recorder = new MediaRecorder(stream, {
    mimeType: mime,
    videoBitsPerSecond: 12_000_000,
  })
  const chunks: Blob[] = []
  recorder.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data)
  }
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve()
  })

  const duration = input.timeline.durationSec
  drawTravelFrame(ctx, input, 0)
  recorder.start(250)
  await audioCtx.resume()
  const t0 = audioCtx.currentTime
  source?.start()
  const sfxNodes = playSfx?.(t0) ?? []

  // 실제로 그린 장 수 — 이 PC가 느리거나 탭이 가려지면 30 보다 한참 낮아짐
  let drawn = 0
  let hidden = false
  await new Promise<void>((resolve) => {
    // setInterval·rAF는 창이 비활성이면 느려져 녹화가 끊김 → Worker 타이머
    const stop = startRenderTicker(() => {
      if (document.visibilityState === "hidden") hidden = true
      const t = audioCtx.currentTime - t0
      if (signal?.aborted || t >= duration + 0.15) {
        stop()
        resolve()
        return
      }
      drawTravelFrame(ctx, input, Math.min(t, duration - 0.001), true)
      drawn += 1
      onProgress?.(t / duration)
    }, 30)
  })
  input.videos?.forEach((video) => video.pause())

  recorder.stop()
  await stopped
  source?.stop()
  sfxNodes.forEach((n) => n.stop())
  stream.getTracks().forEach((track) => track.stop())
  void audioCtx.close()
  if (signal?.aborted) throw new DOMException("취소됨", "AbortError")
  const { blob, extension } = await finalizeRecordedVideo(
    chunks,
    recorderContainerMime(recorder, mime),
    duration
  )
  // 탭이 가려지면 캔버스 캡처가 멈춰 그린 장 수와 달리 영상이 끊김
  return { blob, ext: extension, fps: hidden ? 0 : drawn / Math.max(0.01, duration) }
}
