"use server"

/** 여행 사진 다시 그리기 (Replicate Nano Banana Pro) */

import { checkReplicate, orderReplicate } from "@/lib/travel-shorts/replicate"

/** 주문만 넣고 번호를 돌려줌. 사용자 키로만 결제 */
export async function startTravelRedraw(image: string, prompt: string, key: string): Promise<{ id?: string; error?: string }> {
  if (!key || !image.startsWith("data:image/") || !prompt) return { error: "그림 요청이 올바르지 않아요." }
  return orderReplicate(
    "그림",
    "google/nano-banana-pro",
    { prompt, image_input: [image], aspect_ratio: "9:16", resolution: "2K", output_format: "jpg" },
    key
  )
}

/** url 이 있으면 완성, error 가 있으면 실패, 둘 다 없으면 만드는 중 */
export async function checkTravelRedraw(id: string, key: string): Promise<{ url?: string; error?: string }> {
  return checkReplicate("그림", id, key)
}
