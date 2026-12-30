import Anthropic from "@anthropic-ai/sdk"
import { NextRequest, NextResponse } from "next/server"
import { guardStoryApiRequest } from "@/lib/story-shopping-security"

export const runtime = "nodejs"
export const maxDuration = 300

/** 열어 둔 예전 화면이 종료된 모델(4.5 이하) 이름을 보내도 되게 */
function currentModel(model: unknown): string {
  const name = String(model || "")
  if (/^claude-(opus-4-5|opus-4-1|opus-4-2|3-opus)/.test(name)) return "claude-opus-5-6"
  if (!name || /^claude-(sonnet-4-5|sonnet-4-2|3)/.test(name)) return "claude-sonnet-5-6"
  return name
}

export async function POST(request: NextRequest) {
  const access = await guardStoryApiRequest(request, {
    limit: 10,
    maxBytes: 600_000,
  })
  if (access.error) return access.error
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) {
    return NextResponse.json({ error: "Anthropic API 키가 설정되지 않았습니다." }, { status: 503 })
  }
  const body = await request.json()
  const messages = Array.isArray(body.messages) ? body.messages.slice(0, 30) : []
  if (!messages.length) {
    return NextResponse.json({ error: "messages가 필요합니다." }, { status: 400 })
  }
  const wanted = Math.min(20_000, Math.max(1, Number(body.max_tokens) || 2_000))
  const client = new Anthropic({ apiKey })
  try {
    const message = await client.messages.create({
      model: currentModel(body.model),
      // 생각하는 양도 출력 한도에 들어가, 짧은 제목(200)도 여유가 있어야 답이 비지 않음
      max_tokens: Math.max(4_000, wanted),
      messages,
      // 설치된 SDK 타입에는 아직 없는 값. 짧은 글은 적게 생각하고 바로 답하게 함
      ...({ output_config: { effort: wanted <= 1_000 ? "low" : "medium" } } as object),
    })
    // 화면은 첫 칸을 글로 읽으므로 생각 칸은 빼고 보냄
    const content = message.content.filter((block) => block.type === "text")
    if (!content.length || message.stop_reason === "refusal") {
      return NextResponse.json({ error: "AI가 글을 쓰지 못했습니다. 내용을 바꿔 다시 시도해 주세요." }, { status: 502 })
    }
    return NextResponse.json({ ...message, content })
  } catch (error) {
    if (!(error instanceof Anthropic.APIError)) throw error
    console.error("[MoneyTaker] Claude 오류:", error.status, error.message)
    const reason =
      error.status === 429 || (error.status ?? 0) >= 500
        ? "Claude가 지금 붐빕니다. 잠시 뒤 다시 시도해 주세요."
        : `Claude 오류 (${error.status ?? "연결 실패"})`
    return NextResponse.json({ error: reason }, { status: 502 })
  }
}
