/** OpenAI chat/completions 호출. 모델 이름은 여기서만 관리하고, 종료된(2026-10-23)·종료될(2027-01-14) 모델은 새 모델로 바꿔 보냄 */

const URL = "https://api.openai.com/v1/chat/completions"
export const OPENAI_MODEL = "gpt-6-luna"
const RETIRED = /^(gpt-3\.5|gpt-4|o1|o3|o4)/

type ChatBody = { model?: string; [key: string]: unknown }

/** 새 모델은 max_tokens 를 받지 않음. 생각을 끄면 출력 한도를 생각에 쓰지 않아 예전처럼 답 길이만 셈 */
export function toCurrentModel(body: ChatBody): ChatBody {
  if (!body.model || !RETIRED.test(body.model)) return body
  const { max_tokens, ...rest } = body
  return {
    ...rest,
    model: OPENAI_MODEL,
    reasoning_effort: "none",
    ...(max_tokens !== undefined ? { max_completion_tokens: max_tokens } : {}),
  }
}

/** fetch 와 똑같이 씀 (주소만 뺌) */
export async function fetchOpenAiChat(init: RequestInit): Promise<Response> {
  if (typeof init.body !== "string") return fetch(URL, init)
  const old = JSON.parse(init.body) as ChatBody
  const body = toCurrentModel(old)
  const send = (b: ChatBody) => fetch(URL, { ...init, body: JSON.stringify(b) })
  const res = await send(body)
  if (res.ok || body === old) return res

  const detail = await res.clone().text().catch(() => "")
  // 창의성 값을 받지 않는 모델이면 빼고 다시
  if (res.status === 400 && /temperature|top_p|penalty/.test(detail)) {
    const { temperature: _t, top_p: _p, presence_penalty: _pp, frequency_penalty: _fp, ...plain } = body
    return send(plain)
  }
  // 새 모델이 막힌 키면 예전 모델로 (종료 전까지는 됨)
  if ((res.status === 403 || res.status === 404) && /model/.test(detail)) return send(old)
  return res
}
