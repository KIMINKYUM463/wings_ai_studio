/** 여행 사진 → 몇 초짜리 움직이는 클립 (Replicate P-Video 2, 브라우저 전용) */

import { generateVideoWithSeedance } from "@/app/WingsAIStudioShotForm/ai-shopping/actions"
import { loadPhotoBitmap, photoToSmallDataUrl } from "@/lib/travel-shorts/render"
import type { TravelPhoto } from "@/lib/travel-shorts/types"
import { clipPrompt, isCalmClip } from "@/lib/travel-shorts/clip-prompt"
import { fallbackPlan, isAnchored, isSmallForClip, shotCrops, type ClipPlan, type Crop } from "@/lib/travel-shorts/clip-shot"
import { askClipCheck, askClipScene, askClipShot } from "@/lib/travel-shorts/ai-client"
import { CLIP_CHECK_FRAMES, CLIP_UNCHECKED, hasSuddenChange } from "@/lib/travel-shorts/clip-check"

export const REPLICATE_KEY_MISSING = "Replicate API 키가 없습니다. 숏폼 홈 → 설정에서 입력해 주세요."

/** 이보다 짧게 만들면 장면 도중 클립이 끝나 멈춰 보임 */
const MIN_CLIP_SEC = 5
const MAX_CLIP_SEC = 10
const CONCURRENCY = 3

export function shotformReplicateKey(): string {
  if (typeof window === "undefined") return ""
  return (localStorage.getItem("shotform_replicate_api_key") || "").trim()
}

export function clipSecondsFor(sceneSec: number): number {
  return Math.min(MAX_CLIP_SEC, Math.max(MIN_CLIP_SEC, Math.ceil(sceneSec)))
}

/** 원본에서 자른 자리를 세로 그림으로 (720p, hd 면 1080p) */
function cropToDataUrl(bmp: ImageBitmap, c: Crop, hd: boolean): string {
  const [width, height] = hd ? [1080, 1920] : [720, 1280]
  const canvas = Object.assign(document.createElement("canvas"), { width, height })
  const ctx = canvas.getContext("2d")!
  ctx.imageSmoothingQuality = "high"
  ctx.drawImage(bmp, c.x, c.y, c.w, c.h, 0, 0, width, height)
  return canvas.toDataURL("image/jpeg", 0.88)
}

/** 작은 사진: 흐린 배경 위에 사진 전체를 가운데 선명하게 (늘림은 최대 1.25배) */
function fitToDataUrl(bmp: ImageBitmap): string {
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
  return canvas.toDataURL("image/jpeg", 0.92)
}

/** 촬영의 [첫 장면, 끝 장면] */
export async function shotFrames(photo: TravelPhoto, plan: ClipPlan, hd = false): Promise<[string, string]> {
  const bmp = await loadPhotoBitmap(photo.blob)
  // 사용자가 카메라 움직임을 직접 골랐으면 그 촬영대로 자름
  const moves = photo.userShot && photo.userShot !== "living"
  if (!moves && isSmallForClip(bmp.width, bmp.height)) {
    const one = fitToDataUrl(bmp)
    bmp.close()
    return [one, one]
  }
  const [from, to] = shotCrops(plan.shot, bmp.width, bmp.height, (photo.focusByUser ? undefined : plan.focus) ?? photo.focusX ?? 0.5)
  const frames: [string, string] = [cropToDataUrl(bmp, from, hd), cropToDataUrl(bmp, to, hd)]
  bmp.close()
  return frames
}

/** 사진 한 장을 자세히 봄: 전체에서 담을 자리를 고르고, 실제로 보낼 첫 장면을 다시 보고 벌어질 일을 씀 */
export async function planTravelClip(photo: TravelPhoto): Promise<ClipPlan> {
  // 새로 그린 그림은 통째로 첫 장면. 카메라는 clipPrompt 가 천천히 한 방향으로만 움직임
  if (isCalmClip(photo)) {
    const still: ClipPlan = { shot: "living", life: "" }
    const [whole] = await shotFrames(photo, still)
    const { keep } = await askClipScene(whole, photo, still.shot).catch(() => ({ keep: undefined }))
    return { ...still, keep }
  }
  const auto = await photoToSmallDataUrl(photo.blob, 1280, 0.82).then((image) => askClipShot(image, photo)).catch(() => fallbackPlan(photo))
  // 작은 사진은 자르지 않고 통째로 보내므로 카메라를 옮기지 않고 장면 안만 살아 움직이게. 사용자가 고른 촬영이 있으면 그대로 따름
  const bmp = await loadPhotoBitmap(photo.blob)
  const small = isSmallForClip(bmp.width, bmp.height)
  bmp.close()
  const plan: ClipPlan = { ...auto, shot: photo.userShot ?? (small ? "living" : auto.shot) }
  const [first] = await shotFrames(photo, plan)
  return { ...plan, ...(await askClipScene(first, photo, plan.shot).catch(() => ({ life: "" }))) }
}

/** @param extra 검수에서 고른 고칠 점(영어) — 프롬프트 끝에 붙임 */
export async function animateTravelPhoto(photo: TravelPhoto, sceneSec: number, people = false, extra = "", hd = false): Promise<Blob> {
  const key = shotformReplicateKey()
  if (!key) throw new Error(REPLICATE_KEY_MISSING)
  const sec = clipSecondsFor(sceneSec)
  const plan = await planTravelClip(photo)
  const [first, last] = await shotFrames(photo, plan, hd)
  const url = await generateVideoWithSeedance(first, clipPrompt(photo, people, extra, plan, isCalmClip(photo)), sec, key, "p-video-2", "", isAnchored(plan.shot) ? last : undefined, hd ? "1080p" : "720p")
  // Replicate 결과 URL은 1시간 뒤 만료 → 받아서 프로젝트(IndexedDB)에 보관
  const res = await fetch(url)
  if (!res.ok) throw new Error(`생성된 영상을 받지 못했습니다. (${res.status})`)
  return res.blob()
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
  people = false,
  extraById?: Map<string, string>,
  hd = false
): Promise<{ done: number; failed: string[] }> {
  const queue = photos.filter((p) => !p.video)
  const failed: string[] = []
  let done = 0
  const worker = async () => {
    for (let photo = queue.shift(); photo; photo = queue.shift()) {
      try {
        const clip = await animateTravelPhoto(photo, sceneSecById.get(photo.id) ?? 4, people, extraById?.get(photo.id), hd)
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
