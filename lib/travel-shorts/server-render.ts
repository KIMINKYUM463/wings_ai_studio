/** 여행쇼핑숏폼 클라우드 PC 렌더 (서버 전용) — 미리보기와 같은 drawTravelFrame 으로 프레임을 그려 ffmpeg 로 고화질 인코딩 */

import { spawn } from "node:child_process"
import fs from "node:fs/promises"
import path from "node:path"
import { GlobalFonts, createCanvas, loadImage, type Image, type SKRSContext2D } from "@napi-rs/canvas"
import { FFMPEG, runFfmpeg } from "@/lib/wings-shopping-v2/media/ffmpeg"
import { assertPublicHttpUrl } from "@/lib/travel-shorts/generic-travel"
import {
  TRAVEL_CANVAS_H,
  TRAVEL_CANVAS_W,
  drawSmallPhotoPoster,
  drawTravelFrame,
  isSmallPhoto,
  smallPhotoPosters,
  sceneIndexAt,
  type TravelFrameInput,
  type TravelTimeline,
} from "@/lib/travel-shorts/render"
import { warpPixels, type TravelDepth } from "@/lib/travel-shorts/depth-camera"
import type { TravelWater } from "@/lib/travel-shorts/water"
import { getTravelLang } from "@/lib/travel-shorts/langs"
import { NO_SFX, isLibrarySfx, travelSfxPlan } from "@/lib/travel-shorts/sfx-plan"
import {
  TRAVEL_LOOKS,
  readCaptionStyle,
  type TravelInfo,
  type TravelScriptVariant,
  type TravelStyle,
} from "@/lib/travel-shorts/types"

const FPS = 30
/**
 * 쇼츠·릴스 기준 음량 — 음성 엔진마다 크기가 달라 마지막에 맞춤. alimiter: 효과음이 배경음과 겹칠 때 생기는 찢어짐(클리핑) 방지.
 * asetpts: loudnorm 이 끝부분에 남기는 0.1초 빈틈 제거
 */
const LOUDNESS = "loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,alimiter=limit=0.8:level=0,asetpts=N/SR/TB"
const MAX_SEC = 180
const MAX_ASSET_BYTES = 300 * 1024 * 1024
const PUBLIC = path.join(process.cwd(), "public")
const LOGO_DATA_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/
const MAX_LOGO_CHARS = 400_000

export type TravelRenderJob = {
  variant: TravelScriptVariant
  timeline: TravelTimeline
  info: TravelInfo
  adLabel: boolean
  commentKeyword: string
  /** 마지막 장면 안내 ("" = 안 띄움, 없으면 기본 안내) */
  ending?: string
  style: TravelStyle
  /** 단색 여백은 브라우저에서 이미 걷어낸 사진 */
  photos: Array<{ id: string; url: string; videoUrl?: string; focusX?: number; focusY?: number; water?: TravelWater; depth?: TravelDepth }>
  audioUrl?: string
  /** 영상 맨 앞 한 장면으로 넣을 썸네일 */
  coverUrl?: string
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "")
const num = (v: unknown) => typeof v === "number" && Number.isFinite(v)
const httpUrl = (v: unknown) => {
  if (typeof v !== "string") throw new Error("파일 주소가 없습니다")
  return assertPublicHttpUrl(v).toString()
}

/** 깊이·물 자리 지도: 크기와 내용이 맞을 때만 */
function readMap(raw: any): TravelDepth | undefined {
  const { w, h, data } = raw ?? {}
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 2 || h < 2 || w > 512 || h > 512 || typeof data !== "string") return undefined
  const bytes = new Uint8Array(Buffer.from(data, "base64"))
  return bytes.length === w * h ? { w, h, data: bytes } : undefined
}

/** 요청 검증 — 서버가 받는 주소는 공개 http(s) 만 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function validateTravelRenderJob(b: any): TravelRenderJob {
  const photos = Array.isArray(b?.photos) ? b.photos : []
  if (!photos.length || photos.length > 12) throw new Error("사진이 1~12장 필요합니다")
  const ids = new Set<string>()
  const outPhotos = photos.map((p: any) => {
    const id = str(p?.id, 80)
    if (!id) throw new Error("사진 id 가 없습니다")
    ids.add(id)
    const fx = Number(p?.focusX)
    const fy = Number(p?.focusY ?? NaN)
    return {
      id,
      url: httpUrl(p.url),
      ...(p.videoUrl ? { videoUrl: httpUrl(p.videoUrl) } : {}),
      ...(Number.isFinite(fx) ? { focusX: Math.min(1, Math.max(0, fx)) } : {}),
      ...(Number.isFinite(fy) ? { focusY: Math.min(1, Math.max(0, fy)) } : {}),
      water: readMap(p?.water),
      depth: readMap(p?.depth),
    }
  })
  const scenes = Array.isArray(b?.variant?.scenes) ? b.variant.scenes : []
  const spans = Array.isArray(b?.timeline?.scenes) ? b.timeline.scenes : []
  if (!scenes.length || scenes.length > 12 || spans.length !== scenes.length) throw new Error("장면과 시간표가 맞지 않습니다")
  const duration = b?.timeline?.durationSec
  if (!num(duration) || duration <= 0 || duration > MAX_SEC) throw new Error(`영상 길이는 ${MAX_SEC}초까지예요`)
  for (const s of spans) if (!Array.isArray(s) || !num(s[0]) || !num(s[1])) throw new Error("시간표 형식이 올바르지 않습니다")
  const cues =
    Array.isArray(b.timeline.cues) && b.timeline.cues.length === scenes.length
      ? b.timeline.cues.map((list: any) =>
          (Array.isArray(list) ? list : []).slice(0, 20).filter((c: any) => num(c?.at)).map((c: any) => ({ text: str(c.text, 60), at: c.at }))
        )
      : null
  const look = TRAVEL_LOOKS.some((l) => l.id === b?.style?.look) ? b.style.look : "deal"
  const head = Array.isArray(b?.variant?.headline) ? b.variant.headline : []
  return {
    variant: {
      angle: b.variant.angle,
      headline: [str(head[0], 40), str(head[1], 40)],
      scenes: scenes.map((s: any) => {
        if (!ids.has(s?.photoId)) throw new Error("장면 사진을 찾지 못했습니다")
        return { photoId: s.photoId, line: str(s.line, 120), motion: s.motion, ...(s.sfx === NO_SFX || isLibrarySfx(s.sfx) ? { sfx: s.sfx } : {}), ...(s.badge ? { badge: str(s.badge, 24) } : {}) }
      }),
    },
    timeline: { scenes: spans.map((s: number[]) => [s[0], s[1]] as [number, number]), ...(cues ? { cues } : {}), durationSec: duration },
    info: {
      placeName: str(b?.info?.placeName, 80),
      region: str(b?.info?.region, 40),
      platform: b?.info?.platform,
      bookingUrl: "",
      priceText: str(b?.info?.priceText, 40),
      highlights: "",
      hideName: Boolean(b?.info?.hideName),
    },
    adLabel: Boolean(b?.adLabel),
    commentKeyword: str(b?.commentKeyword, 12),
    ...(typeof b?.ending === "string" ? { ending: str(b.ending, 60) } : {}),
    style: {
      look,
      accent: /^#[0-9a-f]{6}$/i.test(b?.style?.accent) ? b.style.accent : "",
      handle: str(b?.style?.handle, 24),
      sfx: b?.style?.sfx !== false,
      ...readCaptionStyle(b?.style),
      ...(getTravelLang(b?.style?.lang) ? { lang: b.style.lang } : {}),
      ...(typeof b?.style?.logo === "string" && b.style.logo.length <= MAX_LOGO_CHARS && LOGO_DATA_URL.test(b.style.logo) ? { logo: b.style.logo } : {}),
    },
    photos: outPhotos,
    ...(b?.audioUrl ? { audioUrl: httpUrl(b.audioUrl) } : {}),
    ...(b?.coverUrl ? { coverUrl: httpUrl(b.coverUrl) } : {}),
  }
}

let fontsReady = false
function registerFonts() {
  if (fontsReady) return
  GlobalFonts.registerFromPath(path.join(PUBLIC, "fonts", "Pretendard-Bold.otf"), "Pretendard")
  GlobalFonts.registerFromPath(path.join(PUBLIC, "fonts", "travel", "NanumMyeongjo-ExtraBold.ttf"), "TravelSerif")
  GlobalFonts.registerFromPath(path.join(PUBLIC, "fonts", "travel", "BlackHanSans-Regular.ttf"), "TravelDisplay")
  GlobalFonts.registerFromPath(path.join(PUBLIC, "fonts", "travel", "onglyph-konkon.ttf"), "TravelKonKon")
  GlobalFonts.registerFromPath(path.join(PUBLIC, "fonts", "gmarket-sans-bold.ttf"), "TravelGmarket")
  GlobalFonts.registerFromPath(path.join(PUBLIC, "fonts", "sb-aggro-bold.ttf"), "TravelAggro")
  GlobalFonts.registerFromPath(path.join(PUBLIC, "fonts", "tmon-monsori-black.ttf"), "TravelTmon")
  GlobalFonts.registerFromPath(path.join(PUBLIC, "fonts", "do-hyeon-regular.ttf"), "TravelDoHyeon")
  fontsReady = true
}

async function download(url: string, out: string): Promise<string> {
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(120_000) })
  if (!res.ok) throw new Error(`파일을 받지 못했습니다 (${res.status})`)
  const buf = Buffer.from(await res.arrayBuffer())
  if (buf.length > MAX_ASSET_BYTES) throw new Error("파일이 너무 큽니다")
  await fs.writeFile(out, buf)
  return out
}

/** 화면보다 낮은 사진은 매 프레임 흐리게 늘리지 않고, 한 번만 정교하게 키우고 윤곽을 살림 */
async function enlarge(file: string): Promise<Image> {
  const out = `${file}-big.png`
  await runFfmpeg(["-y", "-i", file, "-vf", `scale=-2:${TRAVEL_CANVAS_H}:flags=lanczos,unsharp=5:5:0.7:5:5:0`, "-frames:v", "1", out])
  return loadImage(await fs.readFile(out))
}

/** 작은 사진 → 9:16 (흐린 배경 + 가운데 선명한 사진). 브라우저 미리보기와 같은 모양 */
async function smallPoster(photo: Image): Promise<Image> {
  const canvas = createCanvas(TRAVEL_CANVAS_W, TRAVEL_CANVAS_H)
  drawSmallPhotoPoster(canvas.getContext("2d") as unknown as Parameters<typeof drawSmallPhotoPoster>[0], photo as unknown as CanvasImageSource, photo.width, photo.height)
  const poster = await loadImage(await canvas.encode("png"))
  smallPhotoPosters.add(poster)
  return poster
}

/** 클립 → 30fps JPEG 프레임 폴더. 프레임 수를 돌려줌 */
async function explodeClip(file: string, dir: string): Promise<number> {
  await fs.mkdir(dir, { recursive: true })
  // 화질: 720p AI 클립을 정교하게(lanczos) 키우고 윤곽을 살짝 살림, JPEG 도 덜 깎음 (예전 q 3·기본 축소)
  await runFfmpeg(["-y", "-i", file, "-an", "-vf", `fps=${FPS},scale=${TRAVEL_CANVAS_W}:-2:flags=lanczos,unsharp=5:5:0.5:5:5:0`, "-q:v", "2", path.join(dir, "%05d.jpg")])
  return (await fs.readdir(dir)).filter((f) => f.endsWith(".jpg")).length
}

export async function renderTravelVideo(job: TravelRenderJob, work: string, onProgress?: (ratio: number) => void): Promise<string> {
  registerFonts()
  await fs.mkdir(work, { recursive: true })

  const images = new Map<string, Image>()
  const clips = new Map<string, { dir: string; count: number }>()
  for (const [i, p] of job.photos.entries()) {
    const photo = await loadImage(await fs.readFile(await download(p.url, path.join(work, `photo-${i}`))))
    images.set(p.id, isSmallPhoto(photo.width, photo.height) ? await smallPoster(photo) : photo.height < TRAVEL_CANVAS_H ? await enlarge(path.join(work, `photo-${i}`)) : photo)
    if (p.videoUrl) {
      const file = await download(p.videoUrl, path.join(work, `clip-${i}`))
      const dir = path.join(work, `clip-${i}-frames`)
      const count = await explodeClip(file, dir)
      if (count) clips.set(p.id, { dir, count })
    }
  }
  const audio = job.audioUrl ? await download(job.audioUrl, path.join(work, "voice")) : null

  // 지금 프레임에 필요한 클립 프레임만 메모리에 둠 (drawTravelFrame 은 동기라 미리 불러 둠)
  const frameCache = new Map<string, Image>()
  const frameKey = (id: string, since: number) => {
    const clip = clips.get(id)!
    return `${id}:${Math.min(clip.count, Math.max(1, Math.floor(since * FPS) + 1))}`
  }
  const preloadClipFrames = async (t: number) => {
    const i = sceneIndexAt(job.timeline, t)
    const wanted: Array<[string, number]> = []
    const cur = job.variant.scenes[i]!
    const [cs] = job.timeline.scenes[i]!
    if (clips.has(cur.photoId)) wanted.push([cur.photoId, t - cs])
    const prev = job.variant.scenes[i - 1]
    if (prev && clips.has(prev.photoId)) {
      const [s, e] = job.timeline.scenes[i - 1]!
      wanted.push([prev.photoId, e - s])
    }
    const keys = new Set(wanted.map(([id, since]) => frameKey(id, since)))
    for (const k of frameCache.keys()) if (!keys.has(k)) frameCache.delete(k)
    for (const [id, since] of wanted) {
      const k = frameKey(id, since)
      if (frameCache.has(k)) continue
      const n = k.split(":").pop()!.padStart(5, "0")
      frameCache.set(k, await loadImage(await fs.readFile(path.join(clips.get(id)!.dir, `${n}.jpg`))))
    }
  }

  // 사진 픽셀은 한 장에 수십 MB 라 지금 장면과 앞 장면 것만 들고 있음
  const pixels = new Map<unknown, { w: number; h: number; data: Uint8ClampedArray }>()
  let warped = createCanvas(TRAVEL_CANVAS_W, TRAVEL_CANVAS_H)
  let warpedPixels = warped.getContext("2d").createImageData(TRAVEL_CANVAS_W, TRAVEL_CANVAS_H)
  const warp: NonNullable<TravelFrameInput["warp"]> = (img, grid, W, H, water) => {
    if (warped.height !== H) {
      warped = createCanvas(W, H)
      warpedPixels = warped.getContext("2d").createImageData(W, H)
    }
    let src = pixels.get(img)
    if (!src) {
      if (pixels.size >= 2) pixels.delete(pixels.keys().next().value)
      const c = createCanvas(img.width, img.height)
      const g = c.getContext("2d")
      g.drawImage(img as unknown as Image, 0, 0)
      src = { w: img.width, h: img.height, data: g.getImageData(0, 0, img.width, img.height).data }
      pixels.set(img, src)
    }
    warpPixels(src.data, src.w, src.h, grid, warpedPixels.data, W, H, water)
    warped.getContext("2d").putImageData(warpedPixels, 0, 0)
    return warped as unknown as HTMLCanvasElement
  }

  const input: TravelFrameInput = {
    warp,
    depth: new Map(job.photos.flatMap((p) => (p.depth ? [[p.id, p.depth] as const] : []))),
    variant: job.variant,
    images: images as unknown as Map<string, ImageBitmap>,
    timeline: job.timeline,
    info: job.info,
    adLabel: job.adLabel,
    commentKeyword: job.commentKeyword,
    ending: job.ending,
    style: job.style,
    ...(job.style.logo
      ? { logo: (await loadImage(Buffer.from(job.style.logo.split(",")[1]!, "base64"))) as unknown as CanvasImageSource }
      : {}),
    ...(job.coverUrl
      ? { firstFrame: (await loadImage(await fs.readFile(await download(job.coverUrl, path.join(work, "cover"))))) as unknown as CanvasImageSource }
      : {}),
    clipFrame: (id, since) =>
      clips.has(id) ? (frameCache.get(frameKey(id, since)) as unknown as ImageBitmap | undefined) : undefined,
    focusX: new Map(job.photos.flatMap((p) => (typeof p.focusX === "number" ? [[p.id, p.focusX] as const] : []))),
    water: new Map(job.photos.flatMap((p) => (p.water ? [[p.id, p.water] as const] : []))),
    focusY: new Map(job.photos.flatMap((p) => (typeof p.focusY === "number" ? [[p.id, p.focusY] as const] : []))),
  }

  // 오디오: 나레이션 + 효과음 (브라우저 녹화와 같은 시각·크기)
  const sfx = job.style.sfx ? travelSfxPlan(job.timeline, job.variant.scenes) : []
  const audioInputs: string[] = []
  const filters: string[] = []
  const labels: string[] = []
  let n = 1
  if (audio) {
    audioInputs.push("-i", audio)
    labels.push(`[${n}:a]`)
    n += 1
  }
  for (const [k, e] of sfx.entries()) {
    audioInputs.push("-i", path.join(PUBLIC, e.src))
    const ms = Math.round(e.at * 1000)
    filters.push(
      `[${n}:a]atrim=start=${e.from}:duration=${e.dur},asetpts=PTS-STARTPTS,afade=t=out:st=${(e.dur * 0.85).toFixed(3)}:d=${(e.dur * 0.15).toFixed(3)},adelay=${ms}:all=1,volume=${e.gain}[s${k}]`
    )
    labels.push(`[s${k}]`)
    n += 1
  }
  const audioArgs = labels.length
    ? [
        "-filter_complex",
        [...filters, `${labels.join("")}amix=inputs=${labels.length}:duration=longest:normalize=0,${LOUDNESS}[aout]`].join(";"),
        "-map",
        "0:v",
        "-map",
        "[aout]",
        "-c:a",
        "aac",
        "-ac",
        "2",
        "-b:a",
        "192k",
      ]
    : ["-map", "0:v"]

  const out = path.join(work, "out.mp4")
  const duration = job.timeline.durationSec
  const ff = spawn(FFMPEG, [
    "-y",
    "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${TRAVEL_CANVAS_W}x${TRAVEL_CANVAS_H}`, "-r", String(FPS), "-i", "pipe:0",
    ...audioInputs,
    ...audioArgs,
    // HD 표준 색(bt709)으로 바꾸고 표시해 둠. 안 하면 휴대폰에서 색이 조금 다르게 보임
    "-vf", "scale=out_color_matrix=bt709:out_range=tv,setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709",
    "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-pix_fmt", "yuv420p", "-r", String(FPS),
    "-t", duration.toFixed(3), "-movflags", "+faststart",
    out,
  ])
  let stderr = ""
  ff.stderr.on("data", (d) => (stderr = (stderr + d).slice(-4000)))
  const done = new Promise<void>((resolve, reject) => {
    ff.on("error", reject)
    ff.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`인코딩 실패: ${stderr.slice(-400)}`))))
  })

  const canvas = createCanvas(TRAVEL_CANVAS_W, TRAVEL_CANVAS_H)
  const ctx = canvas.getContext("2d") as SKRSContext2D
  const frames = Math.ceil(duration * FPS)
  try {
    for (let f = 0; f < frames; f += 1) {
      const t = Math.min(f / FPS, duration - 0.001)
      if (clips.size) await preloadClipFrames(t)
      drawTravelFrame(ctx as unknown as CanvasRenderingContext2D, input, t)
      const px = ctx.getImageData(0, 0, TRAVEL_CANVAS_W, TRAVEL_CANVAS_H).data
      if (!ff.stdin.write(Buffer.from(px.buffer, px.byteOffset, px.byteLength))) {
        await new Promise((r) => ff.stdin.once("drain", r))
      }
      if (f % FPS === 0) onProgress?.(f / frames)
    }
  } finally {
    ff.stdin.end()
  }
  await done
  return out
}
