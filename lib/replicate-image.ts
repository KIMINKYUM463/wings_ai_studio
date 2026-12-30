/** Replicate 이미지 주문과 완성 대기. 서비스가 끝난 모델 이름도 여기서만 관리 */

const API = "https://api.replicate.com/v1"
/** 모델이 잠들어 있으면 켜지는 데만 1분이 넘기도 함. 너무 일찍 포기하면 같은 그림을 다시 주문해 요금이 두 번 나감 */
const WAIT_MS = 180_000

export const REALISTIC_IMAGE_MODEL = "prunaai/z-image-turbo"

/** 예전에 저장한 설정에 남아 있는, 서비스가 끝난 모델 → 지금 쓸 수 있는 모델 */
const RETIRED: Record<string, string> = {
  "google/imagen-3-fast": REALISTIC_IMAGE_MODEL,
  "google/imagen-4-fast": REALISTIC_IMAGE_MODEL,
  "google/imagen-4": REALISTIC_IMAGE_MODEL,
}

export function liveImageModel<T extends string>(model: T): T {
  return (RETIRED[model] ?? model) as T
}

/** 이 모델은 비율 이름을 무시하고 가로·세로 크기만 봄 */
const SIZES: Record<string, [number, number]> = {
  "16:9": [1360, 768],
  "9:16": [768, 1360],
  "1:1": [1024, 1024],
  "21:9": [1568, 672],
}

export function realisticImageInput(prompt: string, aspectRatio = "16:9") {
  const [width, height] = SIZES[aspectRatio] ?? SIZES["16:9"]!
  return { prompt, width, height, output_format: "png" }
}

type Prediction = { id?: string; status?: string; output?: string | string[] | null; error?: string | null }

/** 완성된 이미지 주소를 돌려줌. 실패하면 이유를 담아 던짐 */
export async function runReplicateImage(
  model: string,
  input: Record<string, unknown>,
  token: string,
  opts: { waitMs?: number; pollMs?: number } = {}
): Promise<string> {
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }
  const res = await fetch(`${API}/models/${model}/predictions`, {
    method: "POST",
    headers: { ...headers, Prefer: "wait" },
    body: JSON.stringify({ input }),
  })
  if (!res.ok) throw new Error(`Replicate API 호출 실패: ${res.status} - ${await res.text()}`)

  let job = (await res.json()) as Prediction
  const deadline = Date.now() + (opts.waitMs ?? WAIT_MS)
  while (job.status === "starting" || job.status === "processing") {
    if (Date.now() >= deadline) throw new Error("이미지 생성 시간 초과")
    await new Promise((resolve) => setTimeout(resolve, opts.pollMs ?? 1500))
    const check = await fetch(`${API}/predictions/${job.id}`, { headers, cache: "no-store" })
    if (check.ok) job = (await check.json()) as Prediction
    // 잠깐 붐비거나 끊긴 것은 다시 확인 (주문은 이미 들어가 있음)
    else if (check.status !== 429 && check.status < 500) throw new Error(`상태 확인 실패: ${check.status}`)
  }
  const url = Array.isArray(job.output) ? job.output[0] : job.output
  if (job.status !== "succeeded" || !url) throw new Error(`이미지 생성 실패: ${job.error || "알 수 없는 오류"}`)
  return url
}
