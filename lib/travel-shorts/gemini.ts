/** 여행쇼핑숏폼 Gemini 호출 (JSON 답) */

import { fetchGemini } from "../gemini-fetch.ts"

export type ChatPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string; detail?: string } }
export type ChatMessage = { role: "system" | "user" | "assistant"; content: string | ChatPart[] }

export function geminiErrorText(status: number, message: string): string {
  if (status === 401 || /api key/i.test(message)) return "Gemini API 키가 올바르지 않아요. 설정에서 키를 확인해 주세요."
  if (status === 403) return "이 Gemini API 키로는 쓸 수 없어요. Google AI Studio에서 키 권한을 확인해 주세요."
  if (status === 429) return "Gemini 사용 한도를 넘었어요. 잠시 뒤 다시 누르거나 Google AI Studio에서 한도를 확인해 주세요."
  if (status === 404) return "이 Gemini API 키로 쓸 수 있는 모델이 없어요. 운영자에게 알려 주세요."
  if (status >= 500) return "Gemini가 지금 붐벼요. 잠시 뒤 다시 눌러 주세요."
  return `Gemini 오류 (${status}): ${message.slice(0, 200)}`
}

/** OpenAI 오류를 사용자가 풀 수 있는 말로 */
export function openAiErrorText(status: number, message: string): string {
  if (status === 401) return "OpenAI API 키가 올바르지 않아요. 설정에서 키를 확인해 주세요."
  if (status === 429) {
    return /quota|billing/i.test(message)
      ? "OpenAI 잔액이 부족해요. OpenAI에서 충전하거나 설정에 Gemini API 키를 넣어 주세요."
      : "OpenAI 요청이 몰렸어요. 잠시 뒤 다시 눌러 주세요."
  }
  if (status >= 500) return "OpenAI가 지금 붐벼요. 잠시 뒤 다시 눌러 주세요."
  return `OpenAI 오류 (${status}): ${message.slice(0, 200)}`
}

export async function callGemini(
  apiKey: string,
  messages: ChatMessage[],
  maxTokens: number,
  tier: "flash" | "pro" = "flash"
): Promise<Record<string, unknown>> {
  const system = messages.filter((m) => m.role === "system").map((m) => m.content as string).join("\n\n")
  const parts = messages
    .filter((m) => m.role !== "system")
    // Gemini 는 한 번에 user 하나로 보냄 — 앞선 답은 글로 붙여 재요청이 이어지게
    .flatMap((m) =>
      typeof m.content === "string"
        ? [{ type: "text", text: m.role === "assistant" ? `(앞서 쓴 답) ${m.content}` : m.content } as ChatPart]
        : m.content
    )
    .map((p) => {
      if (p.type === "text") return { text: p.text }
      const [, mimeType = "image/jpeg", data = ""] = p.image_url.url.match(/^data:([^;]+);base64,(.*)$/) ?? []
      return { inlineData: { mimeType, data } }
    })
  const res = await fetchGemini(
    apiKey,
    {
      body: JSON.stringify({
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        contents: [{ role: "user", parts }],
        generationConfig: { maxOutputTokens: maxTokens, responseMimeType: "application/json" },
      }),
    },
    { tier, quick: true, timeoutMs: 60_000 }
  )
  if (res.ok) return readAnswer(await res.json())
  const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null
  throw Object.assign(new Error(geminiErrorText(res.status, body?.error?.message ?? "")), { status: 502, timedOut: res.status === 504 })
}

function readAnswer(json: { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }): Record<string, unknown> {
  const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? ""
  if (!text) return {}
  try {
    return JSON.parse(text) as Record<string, unknown>
  } catch {
    // 4자리 16진수가 아닌 \u 를 글자 그대로로 바꿔 다시 읽음
    return JSON.parse(text.replace(/\\u(?![0-9a-fA-F]{4})/g, "\\\\u")) as Record<string, unknown>
  }
}
