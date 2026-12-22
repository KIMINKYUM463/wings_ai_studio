/** Replicate 주문·확인. 서버 액션이 던진 오류 글은 운영에서 지워지므로 던지지 않고 돌려줌 */

const API = "https://api.replicate.com/v1"
type Kind = "그림" | "영상"

export function replicateReason(kind: Kind, status: number, detail: unknown): string {
  if (status === 401) return "Replicate API 키가 올바르지 않아요. 설정에서 확인해 주세요."
  if (status === 402) return "Replicate 잔액이 부족해요. Replicate에서 충전한 뒤 다시 눌러 주세요."
  if (status === 429) return "Replicate 요청이 몰렸어요. 잠시 뒤 다시 눌러 주세요."
  return `${kind}을 만들지 못했어요. (${status}${typeof detail === "string" ? ` ${detail.slice(0, 200)}` : ""})`
}

/** 주문만 넣고 번호를 돌려줌. busy 면 주문이 안 들어간 것이라 다시 보내도 됨 */
export async function orderReplicate(
  kind: Kind,
  model: string,
  input: Record<string, unknown>,
  key: string
): Promise<{ id?: string; error?: string; busy?: boolean }> {
  try {
    const res = await fetch(`${API}/models/${model}/predictions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ input }),
      signal: AbortSignal.timeout(60_000),
    })
    const data = (await res.json().catch(() => ({}))) as { id?: string; detail?: unknown }
    if (res.ok && data.id) return { id: data.id }
    console.error(`[travel-shorts] ${model} 주문 실패 (${res.status}):`, data.detail)
    return { error: replicateReason(kind, res.status, data.detail), ...(res.status === 429 ? { busy: true } : {}) }
  } catch {
    // 주문이 들어갔을 수도 있어 다시 보내지 않음 (두 번 결제 방지)
    return { error: "Replicate 응답이 없어요. Replicate 기록을 확인한 뒤 다시 눌러 주세요." }
  }
}

/** url 이 있으면 완성, error 가 있으면 실패, 둘 다 없으면 만드는 중 */
export async function checkReplicate(kind: Kind, id: string, key: string): Promise<{ url?: string; error?: string }> {
  if (!/^[a-z0-9]+$/i.test(id)) return { error: `${kind} 번호가 올바르지 않아요.` }
  try {
    const res = await fetch(`${API}/predictions/${id}`, {
      headers: { Authorization: `Bearer ${key}` },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    })
    if ([401, 403, 404].includes(res.status)) return { error: replicateReason(kind, res.status, "") }
    if (!res.ok) return {}
    const data = (await res.json()) as { status: string; output?: string | string[]; error?: string }
    if (data.status === "succeeded") {
      const url = Array.isArray(data.output) ? data.output[0] : data.output
      return url ? { url } : { error: `완성된 ${kind}을 찾지 못했어요.` }
    }
    if (["failed", "canceled", "aborted"].includes(data.status)) {
      console.error(`[travel-shorts] Replicate ${id} ${data.status}:`, data.error)
      return { error: `${kind}을 만들지 못했어요. ${data.error ?? ""}`.trim() }
    }
    return {}
  } catch {
    return {}
  }
}
