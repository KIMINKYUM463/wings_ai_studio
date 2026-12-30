/** 여행 사진 → 몇 초짜리 움직이는 클립 (Replicate P-Video, 브라우저 전용) */

import { checkTravelClip, startTravelClip, type TravelClipOrder } from "@/app/WingsAIStudioShotForm/travel-shopping/clip-actions"
import { loadPhotoBitmap, photoToSmallDataUrl } from "@/lib/travel-shorts/render"
import type { TravelPhoto } from "@/lib/travel-shorts/types"
import { clipPrompt } from "@/lib/travel-shorts/clip-prompt"
import { CLIP_MODELS, type ClipQuality } from "@/lib/travel-shorts/clip-quality"
import { fallbackPlan, isAnchored, isSmallForClip, shotCrops, type ClipPlan, type ClipShot, type Crop } from "@/lib/travel-shorts/clip-shot"
import { askClipCheck, askClipScene, askClipShot } from "@/lib/travel-shorts/ai-client"
import { CLIP_CHECK_FRAMES, CLIP_UNCHECKED, hasSuddenChange } from "@/lib/travel-shorts/clip-check"

export const REPLICATE_KEY_MISSING = "Replicate API 키가 없습니다. 숏폼 홈 → 설정에서 입력해 주세요."

/** 이보다 짧게 만들면 장면 도중 클립이 끝나 멈춰 보임 */
const MIN_CLIP_SEC = 5
const MAX_CLIP_SEC = 10
const CONCURRENCY = 3
const MAX_WAIT_MS = 10 * 60_000
/** 결제 수단이 없는 Replicate 계정은 1분에 6번까지만 받음 */
const BUSY_WAIT_MS = 12_000
const BUSY_TRIES = 6

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** 주문하고 완성될 때까지 기다려 영상 주소를 돌려줌 */
async function makeClip(order: TravelClipOrder, key: string): Promise<string> {
  let started = await startTravelClip(order, key)
  for (let i = 1; started.busy && i < BUSY_TRIES; i++) {
    await sleep(BUSY_WAIT_MS)
    started = await startTravelClip(order, key)
  }
  if (!started.id) throw new Error(started.error || "영상을 만들지 못했어요.")
  const until = Date.now() + MAX_WAIT_MS
  while (Date.now() < until) {
    await sleep(3000)
    // 잠깐 끊긴 것이면 이미 주문한 영상이라 계속 기다림
    const { url, error } = await checkTravelClip(started.id, key).catch(() => ({ url: undefined, error: undefined }))
    if (error) throw new Error(error)
    if (url) return url
  }
  throw new Error("영상이 너무 오래 걸려요. Replicate 기록을 확인한 뒤 다시 눌러 주세요.")
}

export function shotformReplicateKey(): string {
  if (typeof window === "undefined") return ""
  return (localStorage.getItem("shotform_replicate_api_key") || "").trim()
}

/** 세로로 자르면 흐려지는 작은 사진인지 */
export async function isSmallPhoto(photo: TravelPhoto): Promise<boolean> {
  const bmp = await loadPhotoBitmap(photo.blob)
  const small = isSmallForClip(bmp.width, bmp.height)
  bmp.close()
  return small
}

export function clipSecondsFor(sceneSec: number): number {
  return Math.min(MAX_CLIP_SEC, Math.max(MIN_CLIP_SEC, Math.ceil(sceneSec)))
}

/** 원본에서 자른 자리를 세로 그림으로 (720p, hd 면 1080p) */
function cropToDataUrl(bmp: ImageBitmap | HTMLCanvasElement, c: Crop, hd: boolean): string {
  const [width, height] = hd ? [1080, 1920] : [720, 1280]
  const canvas = Object.assign(document.createElement("canvas"), { width, height })
  const ctx = canvas.getContext("2d")!
  ctx.imageSmoothingQuality = "high"
  ctx.drawImage(bmp, c.x, c.y, c.w, c.h, 0, 0, width, height)
  return canvas.toDataURL("image/jpeg", 0.88)
}

/** 작은 사진: 흐린 배경 위에 사진 전체를 가운데 선명하게 (늘림은 최대 1.25배) */
function fitToCanvas(bmp: ImageBitmap): HTMLCanvasElement {
  const canvas = Object.assign(document.createElement("canvas"), { width: 720, height: 1280 })
  const ctx = canvas.getContext("2d")!
  ctx.imageSmoothingQuality = "high"
  const cover = Math.max(720 / bmp.width, 1280 / bmp.height)
  ctx.filter = "blur(28px) brightness(0.8)"
  ctx.drawImage(bmp, (720 - bmp.width * cover) / 2, (1280 - bmp.height * cover) / 2, bmp.width * cover, bmp.height * cover)
  ctx.filter = "none"
  const fit = Math.min(720 / bmp.width, 1280 / bmp.height, 1.25)
  const w = bmp.width * fit
  const h = bmp.height * fit
  ctx.drawImage(bmp, (720 - w) / 2, (1280 - h) / 2, w, h)
  return canvas
}

/** 촬영의 [첫 장면, 끝 장면] */
export async function shotFrames(photo: TravelPhoto, plan: ClipPlan, hd = false): Promise<[string, string]> {
  const bmp = await loadPhotoBitmap(photo.blob)
  // 사용자가 카메라 움직임을 직접 골랐으면 그 촬영대로 자름
  const moves = photo.userShot && photo.userShot !== "living"
  if (!moves && isSmallForClip(bmp.width, bmp.height)) {
    const whole = fitToCanvas(bmp)
    bmp.close()
    const [from, to] = shotCrops(plan.shot, whole.width, whole.height)
    return [cropToDataUrl(whole, from, false), cropToDataUrl(whole, to, false)]
  }
  const [from, to] = shotCrops(plan.shot, bmp.width, bmp.height, (photo.focusByUser ? undefined : plan.focus) ?? photo.focusX ?? 0.5)
  const frames: [string, string] = [cropToDataUrl(bmp, from, hd), cropToDataUrl(bmp, to, hd)]
  bmp.close()
  return frames
}

/** 사진 한 장을 자세히 봄: 전체에서 담을 자리를 고르고, 실제로 보낼 첫 장면을 다시 보고 벌어질 일을 씀 */
/** @param shot 앞뒤 사진과 겹치지 않게 정해 둔 촬영 (autoShots). AI 에게는 담을 자리만 물음 */
export async function planTravelClip(photo: TravelPhoto, shot: ClipShot): Promise<ClipPlan> {
  const auto: ClipPlan = photo.original ? { shot, life: "" } : await photoToSmallDataUrl(photo.blob, 1280, 0.82).then((image) => askClipShot(image, photo)).catch(() => fallbackPlan(photo))
  const plan: ClipPlan = { ...auto, shot }
  const [first] = await shotFrames(photo, plan)
  return { ...plan, ...(await askClipScene(first, photo, plan.shot).catch(() => ({ life: "" }))) }
}

/** @param extra 검수에서 고른 고칠 점(영어) — 프롬프트 끝에 붙임 */
export async function animateTravelPhoto(photo: TravelPhoto, sceneSec: number, people: boolean, extra: string, quality: ClipQuality, shot: ClipShot): Promise<Blob> {
  const key = shotformReplicateKey()
  if (!key) throw new Error(REPLICATE_KEY_MISSING)
  const sec = clipSecondsFor(sceneSec)
  const plan = await planTravelClip(photo, shot)
  const [first, last] = await shotFrames(photo, plan, CLIP_MODELS[quality].resolution === "1080p")
  const url = await makeClip(
    {
      image: first,
      lastImage: isAnchored(plan.shot) ? last : undefined,
      prompt: clipPrompt(photo, people, extra, plan),
      seconds: sec,
      quality,
    },
    key
  )
  // Replicate 결과 URL은 1시간 뒤 만료 → 받아서 프로젝트(IndexedDB)에 보관
  // 이미 결제한 영상이라 잠깐 끊겨도 버리지 않고 다시 받음
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`생성된 영상을 받지 못했습니다. (${res.status})`)
      return await res.blob()
    } catch (e) {
      if (i === 3) throw e
      await sleep(2000)
    }
  }
}

/** 어색하면 이유, 괜찮으면 빈 문자열. 영상은 그대로 쓰고 이유만 사진 칸에 알려 줌 */
export async function clipProblem(photo: TravelPhoto, clip: Blob): Promise<string> {
  const url = URL.createObjectURL(clip)
  const video = document.createElement("video")
  const when = (event: "loadeddata" | "seeked") =>
    new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timeout")), 20_000)
      video.addEventListener(event, () => (clearTimeout(timer), resolve()), { once: true })
      video.addEventListener("error", () => (clearTimeout(timer), reject(new Error("video"))), { once: true })
    })
  try {
    video.muted = true
    video.playsInline = true
    video.preload = "auto"
    const loaded = when("loadeddata")
    video.src = url
    await loaded
    const big = Object.assign(document.createElement("canvas"), { width: 360, height: 640 })
    const small = Object.assign(document.createElement("canvas"), { width: 36, height: 64 })
    const tiny = small.getContext("2d", { willReadFrequently: true })!
    const frames: string[] = []
    const diffs: number[] = []
    let last: Uint8ClampedArray | null = null
    // 촘촘히 보며 갑자기 바뀌는 곳을 찾고, 그중 몇 장을 AI 에게 보냄
    const steps = CLIP_CHECK_FRAMES * 3
    for (let i = 0; i < steps; i++) {
      const seeked = when("seeked")
      video.currentTime = 0.01 + ((video.duration - 0.1) * i) / (steps - 1)
      await seeked
      tiny.drawImage(video, 0, 0, 36, 64)
      const now = tiny.getImageData(0, 0, 36, 64).data
      if (last) {
        const before = last
        diffs.push(now.reduce((sum, v, k) => sum + Math.abs(v - before[k]!), 0) / (36 * 64 * 3))
      }
      last = now
      if (i % 3 === 2 || i === 0) {
        big.getContext("2d")!.drawImage(video, 0, 0, 360, 640)
        frames.push(big.toDataURL("image/jpeg", 0.8))
      }
    }
    if (hasSuddenChange(diffs)) return "중간에 장면이 갑자기 바뀌어요."
    const original = await photoToSmallDataUrl(photo.blob, 1024, 0.8)
    const { ok, why } = await askClipCheck(original, frames.slice(-CLIP_CHECK_FRAMES))
    return ok ? "" : why
  } catch {
    return CLIP_UNCHECKED
  } finally {
    video.removeAttribute("src")
    video.load()
    URL.revokeObjectURL(url)
  }
}

/**
 * 클립이 없는 사진만 동시에 몇 장씩 영상화. 하나가 실패해도 나머지는 계속하고,
 * 끝난 사진마다 onDone으로 바로 저장해 중간에 멈춰도 결과가 남게 함
 */
export async function animateTravelPhotos(
  photos: TravelPhoto[],
  sceneSecById: Map<string, number>,
  /** why = 직접 확인해 볼 곳 (없으면 빈 문자열) */
  onDone: (photoId: string, video: Blob, why: string) => void,
  people: boolean,
  extraById: Map<string, string>,
  quality: ClipQuality,
  /** 사진마다 쓸 촬영 (autoShots) */
  shots: Map<string, ClipShot>
): Promise<{ done: number; failed: string[] }> {
  const queue = photos.filter((p) => !p.video)
  const failed: string[] = []
  let done = 0
  const worker = async () => {
    for (let photo = queue.shift(); photo; photo = queue.shift()) {
      try {
        const clip = await animateTravelPhoto(photo, sceneSecById.get(photo.id) ?? 4, people, extraById.get(photo.id) ?? "", quality, shots.get(photo.id) ?? fallbackPlan(photo).shot)
        onDone(photo.id, clip, await clipProblem(photo, clip))
        done += 1
      } catch (e) {
        failed.push(e instanceof Error ? e.message : String(e))
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker))
  return { done, failed }
}
