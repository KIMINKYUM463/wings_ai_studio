"use server"

/** 여행 사진 → 영상 (Replicate P-Video) */

import { CLIP_MODELS, type ClipQuality } from "@/lib/travel-shorts/clip-quality"
import { checkReplicate, orderReplicate } from "@/lib/travel-shorts/replicate"

export type TravelClipOrder = { image: string; lastImage?: string; prompt: string; seconds: number; quality: ClipQuality }

/** 주문만 넣고 번호를 돌려줌. 사용자 키로만 결제 */
export async function startTravelClip(order: TravelClipOrder, key: string): Promise<{ id?: string; error?: string; busy?: boolean }> {
  const { image, lastImage, prompt, seconds, quality } = order
  const made = Object.hasOwn(CLIP_MODELS, quality) ? CLIP_MODELS[quality] : undefined
  if (!made || !key || !image.startsWith("data:image/") || !prompt || !(seconds >= 1 && seconds <= 10)) return { error: "영상 요청이 올바르지 않아요." }
  return orderReplicate(
    "영상",
    made.model,
    {
      image,
      ...(lastImage ? { last_frame_image: lastImage } : {}),
      prompt: `VIDEO DURATION: exactly ${seconds} seconds. ${prompt}`,
      duration: seconds,
      resolution: made.resolution,
      fps: 24,
      draft: made.draft,
      // AI 가 문장을 부풀리면 사진에 없던 것이 생길 수 있어 그대로 보냄
      prompt_upsampling: false,
      save_audio: false,
    },
    key
  )
}

/** url 이 있으면 완성, error 가 있으면 실패, 둘 다 없으면 만드는 중 */
export async function checkTravelClip(id: string, key: string): Promise<{ url?: string; error?: string }> {
  return checkReplicate("영상", id, key)
}
