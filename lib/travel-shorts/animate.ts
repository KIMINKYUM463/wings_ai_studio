/** 여행 사진 → 몇 초짜리 움직이는 클립 (Replicate Seedance, 브라우저 전용) */

import { generateVideoWithSeedance } from "@/app/WingsAIStudioShotForm/ai-shopping/actions"
import { photoToVerticalDataUrl } from "@/lib/travel-shorts/render"
import { TRAVEL_PHOTO_ROLES, type TravelPhoto } from "@/lib/travel-shorts/types"
import { SAME_PEOPLE, labelHasPeople, travelVideoPrompt } from "@/lib/travel-shorts/may/video-prompts"

export const REPLICATE_KEY_MISSING = "Replicate API 키가 없습니다. 숏폼 홈 → 설정에서 입력해 주세요."

/** 이보다 짧게 만들면 장면 도중 클립이 끝나 멈춰 보임 */
const MIN_CLIP_SEC = 3
const MAX_CLIP_SEC = 10
const CONCURRENCY = 3

export function shotformReplicateKey(): string {
  if (typeof window === "undefined") return ""
  return (localStorage.getItem("shotform_replicate_api_key") || "").trim()
}

const travelMotionContract = (sec: number, people = false, keepPeople = false) => `IMAGE-TO-VIDEO MOTION RULES — HIGHEST PRIORITY:
Animate this exact travel / accommodation photo as a calm, real ${sec}-second camera recording.
Keep the composition, architecture, furniture, room layout and every object exactly where they are. Straight lines stay straight.
${
  people
    ? `You may add one or two natural-looking guests who fit the place: a couple or a small family seen from behind or from the side, or a first-person hand touching the water, a cup or the bed. Keep faces small or turned away, relaxed and realistic, never staring at the camera.
Do not add or remove objects, buildings, signs, text or logos.`
    : "Do not add or remove people, objects, buildings, signs, text or logos."
}${!people && keepPeople ? `\n${SAME_PEOPLE}` : ""}
Use only natural ambient motion the scene already implies: water ripples and pool reflections, waves, drifting clouds, swaying trees and plants, flickering lights (curtains stay still), steam from food or drinks.
If nothing in the photo moves by itself (steam, water, fire, waves, snow or rain), the camera moves slowly and visibly for the whole clip; a still camera on a still photo looks like a timelapse.
Rigid structures never bend, warp, melt, stretch, wobble or morph; straight lines stay perfectly straight; nothing appears or disappears.
One continuous shot from the very first frame, no cuts. Smooth, steady camera like a gimbal or dolly: no shaking, no bobbing, no wobble.
Indoors no snow or rain falls inside; weather only outside the windows. No falling leaves, petals or floating particles.
No morphing, no warping, photorealistic.`

export function clipSecondsFor(sceneSec: number): number {
  return Math.min(MAX_CLIP_SEC, Math.max(MIN_CLIP_SEC, Math.ceil(sceneSec)))
}

/** @param extra 검수에서 고른 고칠 점(영어) — 프롬프트 끝에 붙임 */
export async function animateTravelPhoto(photo: TravelPhoto, sceneSec: number, people = false, extra = ""): Promise<Blob> {
  const key = shotformReplicateKey()
  if (!key) throw new Error(REPLICATE_KEY_MISSING)
  const sec = clipSecondsFor(sceneSec)
  // 세로 9:16(주인공 중심)으로 잘라 보내야 세로 영상이 돌아옴. Replicate는 작은 파일만 data URL로 받으므로 긴 변 960px
  const image = await photoToVerticalDataUrl(photo.blob, photo.focusX ?? 0.5, 960, 0.85)
  const subject = photo.note || TRAVEL_PHOTO_ROLES.find((r) => r.id === photo.role)?.hint || "travel scene"
  // 사람 등장 연출이 아니면 maystudio 영상 프롬프트(움직임 + 가드 + 사람 규칙), 맞으면 기존 문장
  const hasPeople = labelHasPeople(photo.note ?? "")
  const url = await generateVideoWithSeedance(
    image,
    people
      ? [photo.motionPrompt ? `${subject}. ${photo.motionPrompt}` : `${subject}. Gentle, natural ambient motion.`, extra].filter(Boolean).join(" ")
      : `${subject}. ${travelVideoPrompt(photo, hasPeople, extra)}`,
    sec,
    key,
    "seedance-1-pro-fast",
    travelMotionContract(sec, people, hasPeople)
  )
  // Replicate 결과 URL은 1시간 뒤 만료 → 받아서 프로젝트(IndexedDB)에 보관
  const res = await fetch(url)
  if (!res.ok) throw new Error(`생성된 영상을 받지 못했습니다. (${res.status})`)
  return res.blob()
}

/**
 * 클립이 없는 사진만 동시에 몇 장씩 영상화. 하나가 실패해도 나머지는 계속하고,
 * 끝난 사진마다 onDone으로 바로 저장해 중간에 멈춰도 결과가 남게 함
 */
export async function animateTravelPhotos(
  photos: TravelPhoto[],
  sceneSecById: Map<string, number>,
  onDone: (photoId: string, video: Blob) => void,
  people = false,
  extraById?: Map<string, string>
): Promise<{ done: number; failed: string[] }> {
  const queue = photos.filter((p) => !p.video)
  const failed: string[] = []
  let done = 0
  const worker = async () => {
    for (let photo = queue.shift(); photo; photo = queue.shift()) {
      try {
        onDone(photo.id, await animateTravelPhoto(photo, sceneSecById.get(photo.id) ?? 4, people, extraById?.get(photo.id)))
        done += 1
      } catch (e) {
        failed.push(e instanceof Error ? e.message : String(e))
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker))
  return { done, failed }
}
