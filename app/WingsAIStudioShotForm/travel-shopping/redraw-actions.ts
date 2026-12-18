"use server"

/** 여행 사진 다시 그리기 (Replicate Nano Banana Pro). 오류 글이 운영에서 지워지지 않게 던지지 않고 돌려줌 */

const MODEL = "https://api.replicate.com/v1/models/google/nano-banana-pro/predictions"
const PREDICTIONS = "https://api.replicate.com/v1/predictions/"

const reason = (status: number, detail: unknown) =>
  status === 401
    ? "Replicate API 키가 올바르지 않아요. 설정에서 확인해 주세요."
    : status === 402
      ? "Replicate 잔액이 부족해요. Replicate에서 충전한 뒤 다시 눌러 주세요."
      : status === 429
        ? "Replicate 요청이 몰렸어요. 잠시 뒤 다시 눌러 주세요."
        : `그림을 만들지 못했어요. (${status}${typeof detail === "string" ? ` ${detail.slice(0, 200)}` : ""})`

/** 주문만 넣고 번호를 돌려줌. 사용자 키로만 결제 */
export async function startTravelRedraw(image: string, prompt: string, key: string): Promise<{ id?: string; error?: string }> {
  if (!key || !image.startsWith("data:image/") || !prompt) return { error: "그림 요청이 올바르지 않아요." }
  try {
    const res = await fetch(MODEL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        input: { prompt, image_input: [image], aspect_ratio: "9:16", resolution: "2K", output_format: "jpg" },
      }),
      signal: AbortSignal.timeout(60_000),
    })
    const data = (await res.json().catch(() => ({}))) as { id?: string; detail?: unknown }
    return res.ok && data.id ? { id: data.id } : { error: reason(res.status, data.detail) }
  } catch {
    // 주문이 들어갔을 수도 있어 다시 보내지 않음 (두 번 결제 방지)
    return { error: "Replicate 응답이 없어요. Replicate 기록을 확인한 뒤 다시 눌러 주세요." }
  }
}

/** url 이 있으면 완성, error 가 있으면 실패, 둘 다 없으면 만드는 중 */
export async function checkTravelRedraw(id: string, key: string): Promise<{ url?: string; error?: string }> {
  if (!/^[a-z0-9]+$/i.test(id)) return { error: "그림 번호가 올바르지 않아요." }
  try {
    const res = await fetch(PREDICTIONS + id, {
      headers: { Authorization: `Bearer ${key}` },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    })
    if (res.status === 401 || res.status === 404) return { error: reason(res.status, "") }
    if (!res.ok) return {}
    const data = (await res.json()) as { status: string; output?: string | string[]; error?: string }
    if (data.status === "succeeded") {
      const url = Array.isArray(data.output) ? data.output[0] : data.output
      return url ? { url } : { error: "완성된 그림을 찾지 못했어요." }
    }
    if (["failed", "canceled", "aborted"].includes(data.status))
      return { error: `그림을 만들지 못했어요. ${data.error ?? ""}`.trim() }
    return {}
  } catch {
    return {}
  }
}
