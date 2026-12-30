/** Gemini generateContent 호출. 모델 이름은 여기서만 관리하고, 막히거나 붐비면 다음 모델로 넘어감 */

type Model = { id: string; minimal: boolean }

/** 2.5 이하는 예전에 쓴 적 없는 구글 계정의 키를 404 로 막으므로 쓰지 않음 */
const FLASH: Model[] = [
  { id: "gemini-3.6-flash", minimal: true },
  { id: "gemini-3.5-flash-lite", minimal: true },
]
export const GEMINI_MODELS = {
  flash: FLASH,
  // 3.8 은 MINIMAL 을 주면 오류
  pro: [{ id: "gemini-3.8-flash", minimal: false }, ...FLASH] as Model[],
}

/** 생각에 쓰는 토큰도 출력 한도에 들어가 답이 잘릴 수 있어 더해 줌 */
const THINKING_ROOM = 4096
const MAX_OUTPUT = 65536
/** 다른 모델이면 될 수 있는 오류: 모델 없음, 한도 초과, 구글 쪽 장애 */
const TRY_NEXT = [404, 429, 500, 503, 504]

type GeminiBody = { generationConfig?: Record<string, unknown>; [key: string]: unknown }

/**
 * fetch 처럼 Response 를 돌려줌. 모두 실패하면 사용자가 풀 수 있는 이유(한도·장애)를 모델 없음보다 먼저 돌려줌
 * @param init.body generateContent 요청 JSON 글
 * @param opts.quick 생각을 거의 하지 않고 바로 답함
 * @param opts.timeoutMs 모델 하나를 기다리는 시간. 넘으면 다음 모델로, 모두 넘으면 504 를 돌려줌
 */
export async function fetchGemini(
  apiKey: string,
  init: { body: string; method?: string; headers?: Record<string, string>; signal?: AbortSignal },
  opts: { tier?: keyof typeof GEMINI_MODELS; quick?: boolean; timeoutMs?: number } = {}
): Promise<Response> {
  const body = JSON.parse(init.body) as GeminiBody
  const config = body.generationConfig ?? {}
  const limit = Number(config.maxOutputTokens)
  let failure: Response | undefined
  for (const model of GEMINI_MODELS[opts.tier ?? "flash"]) {
    const limits = [init.signal, opts.timeoutMs ? AbortSignal.timeout(opts.timeoutMs) : undefined].filter((s) => s !== undefined)
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model.id}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      signal: limits.length > 1 ? AbortSignal.any(limits) : limits[0],
      body: JSON.stringify({
        ...body,
        generationConfig: {
          ...config,
          ...(limit > 0 ? { maxOutputTokens: Math.min(MAX_OUTPUT, limit + THINKING_ROOM) } : {}),
          thinkingConfig: { thinkingLevel: opts.quick && model.minimal ? "MINIMAL" : "LOW" },
        },
      }),
    }).catch((e: unknown) => {
      if ((e as Error)?.name !== "TimeoutError" || init.signal?.aborted) throw e
      return new Response(JSON.stringify({ error: { message: "timeout" } }), { status: 504 })
    })
    if (res.ok) return res
    console.warn(`[gemini] ${model.id} 실패 (${res.status})`)
    if (!TRY_NEXT.includes(res.status)) return res
    if (!failure || failure.status === 404) failure = res
  }
  return failure!
}
