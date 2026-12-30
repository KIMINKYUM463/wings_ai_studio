import { type NextRequest, NextResponse } from "next/server"
import { FISH_FREE_MODEL, FISH_FREE_SPEED, fishErrorMessage } from "@/lib/fish-audio"

export const maxDuration = 60

/** 브라우저에서 바로 부르면 model 헤더가 막혀(CORS) 유료 모델로 처리되므로 서버를 거친다. 키는 저장하지 않는다 */
export async function POST(request: NextRequest) {
  const key = request.headers.get("x-wings-fish-key")?.trim()
  if (!key) return NextResponse.json({ error: "피쉬 오디오 API 키를 먼저 넣어 주세요." }, { status: 400 })
  const body = (await request.json().catch(() => null)) as { text?: unknown; voiceId?: unknown } | null
  const text = typeof body?.text === "string" ? body.text.trim() : ""
  const voiceId = typeof body?.voiceId === "string" ? body.voiceId : ""
  if (!text || text.length > 2000) return NextResponse.json({ error: "읽을 문장은 1~2,000자여야 해요." }, { status: 400 })
  if (!/^[0-9a-f]{32}$/.test(voiceId)) return NextResponse.json({ error: "목소리를 다시 골라 주세요." }, { status: 400 })
  try {
    const res = await fetch("https://api.fish.audio/v1/tts", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", model: FISH_FREE_MODEL },
      body: JSON.stringify({ text, reference_id: voiceId, format: "mp3", prosody: { speed: FISH_FREE_SPEED, normalize_loudness: true } }),
      signal: AbortSignal.timeout(55_000),
    })
    if (!res.ok) {
      const { message } = (await res.json().catch(() => ({}))) as { message?: unknown }
      const detail = typeof message === "string" ? message : ""
      console.warn("[fish-audio] 거절", res.status, detail.slice(0, 300))
      return NextResponse.json({ error: fishErrorMessage(res.status, detail) }, { status: res.status })
    }
    const audio = await res.arrayBuffer()
    if (!audio.byteLength) return NextResponse.json({ error: fishErrorMessage(502) }, { status: 502 })
    return new NextResponse(audio, { headers: { "Content-Type": "audio/mpeg" } })
  } catch {
    return NextResponse.json({ error: "피쉬 오디오 응답이 늦어요. 잠시 뒤 다시 눌러 주세요." }, { status: 504 })
  }
}
