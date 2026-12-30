"use server"

/** 여행 사진 새로 그리기 (Replicate) */

import { REDRAW_MODELS, type RedrawQuality } from "@/lib/travel-shorts/redraw"
import { checkReplicate, orderReplicate } from "@/lib/travel-shorts/replicate"

/** 주문만 넣고 번호를 돌려줌. 사용자 키로만 결제 */
export async function startTravelRedraw(image: string, prompt: string, key: string, quality: RedrawQuality): Promise<{ id?: string; error?: string }> {
  if (!key || !image.startsWith("data:image/") || !prompt) return { error: "그림 요청이 올바르지 않아요." }
  if (!Object.hasOwn(REDRAW_MODELS, quality)) return { error: "그림 방식을 다시 골라 주세요." }
  const { model, input } = REDRAW_MODELS[quality]
  return orderReplicate("그림", model, input(prompt, image), key)
}

/** url 이 있으면 완성, error 가 있으면 실패, 둘 다 없으면 만드는 중 */
export async function checkTravelRedraw(id: string, key: string): Promise<{ url?: string; error?: string }> {
  return checkReplicate("그림", id, key)
}
