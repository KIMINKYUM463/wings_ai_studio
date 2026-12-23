import assert from "node:assert/strict"
import test from "node:test"
import { registerHooks } from "node:module"
import { geminiVoiceFailure, readGeminiVoiceError } from "../../lib/gemini-voice-error.ts"

test("구글 한도 오류에서 하루 한도와 분당 한도를 구분함", () => {
  const quota = (quotaId: string) => ({ message: "You exceeded your current quota", details: [{ violations: [{ quotaId }] }] })
  assert.deepEqual(geminiVoiceFailure(429, quota("GenerateRequestsPerDayPerProjectPerModel-FreeTier")), { status: 429, daily: true })
  assert.deepEqual(geminiVoiceFailure(429, quota("GenerateRequestsPerMinutePerProjectPerModel-FreeTier")), { status: 429, daily: false })
  assert.equal(geminiVoiceFailure(400, undefined).daily, false)
})

test("음성 실패 이유를 쉬운 말로 바꾸고, 예전 서버의 502 답에서도 이유를 찾음", () => {
  const daily = readGeminiVoiceError(429, { error: "Gemini TTS 오류 429: quota", status: 429, daily: true })
  assert.ok(daily.quota && daily.daily)
  assert.match(daily.message, /오후 5시/)
  const old = readGeminiVoiceError(502, { error: "Gemini TTS 오류 429: You exceeded your current quota" })
  assert.ok(old.quota && !old.daily)
  assert.match(readGeminiVoiceError(502, { error: "Gemini TTS 오류 400: API key not valid." }).message, /키가 맞지 않아요/)
  const cut = readGeminiVoiceError(502, {})
  assert.ok(cut.offline && !cut.quota)
  assert.match(cut.message, /연결이 끊겼어요/)
  assert.equal(readGeminiVoiceError(502, { error: "Gemini TTS가 음성을 돌려주지 않았습니다" }).message, "Gemini TTS가 음성을 돌려주지 않았습니다")
})

/** 브라우저 소리 도구만 가짜로 바꾸고 실제 buildTravelAudio 를 돌림 */
type Call = { text: string; backup: boolean }
const calls: Call[] = []
let answer: (c: Call) => { status: number; body: unknown }
class FakeBuffer {
  length: number
  numberOfChannels: number
  sampleRate: number
  data: Float32Array[]
  constructor(o: { length: number; numberOfChannels: number; sampleRate: number }) {
    this.length = o.length
    this.numberOfChannels = o.numberOfChannels
    this.sampleRate = o.sampleRate
    this.data = Array.from({ length: o.numberOfChannels }, () => new Float32Array(o.length).fill(0.5))
  }
  get duration() { return this.length / this.sampleRate }
  getChannelData(c: number) { return this.data[c]! }
  copyToChannel(d: Float32Array, c: number, at = 0) { this.data[c]!.set(d, at) }
}
class FakeContext {
  async decodeAudioData() { return new FakeBuffer({ length: 44100 * 3, numberOfChannels: 1, sampleRate: 44100 }) }
}
const realFetch = globalThis.fetch
Object.assign(globalThis, {
  AudioBuffer: FakeBuffer,
  OfflineAudioContext: FakeContext,
  localStorage: { getItem: () => "test-key" },
  fetch: async (url: string, init?: RequestInit) => {
    if (url !== "/api/ai-shopping/gemini-tts") return realFetch(url, init)
    const b = JSON.parse(String(init?.body)) as { text: string; backup?: boolean }
    const call = { text: b.text, backup: Boolean(b.backup) }
    calls.push(call)
    const a = answer(call)
    return Response.json(a.body, { status: a.status })
  },
})
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === "@/lib/shotform-factory-line-tts")
      return { url: "data:text/javascript," + encodeURIComponent('export const mergeAudioUrlsToWavBlobUrl = async (u) => ({ blobUrl: "", wavBlob: new Blob(), lineDurationsSec: u.map(() => 3) }); export const mixTtsWithBgmWavBlobUrl = async () => ({ blobUrl: "", wavBlob: new Blob() })'), shortCircuit: true }
    if (spec.startsWith("@/")) {
      const base = new URL(`../../${spec.slice(2)}`, import.meta.url).href
      return next(/\.\w+$/.test(base) ? base : `${base}.ts`, ctx)
    }
    return next(spec, ctx)
  },
})
const ok = { status: 200, body: { audioBase64: "AAAA" } }
const dailyLimit = { status: 429, body: { error: "Gemini TTS 오류 429: quota", status: 429, daily: true } }
const variant = { angle: "secret", headline: ["", ""], scenes: ["첫 장면이에요", "둘째 장면이에요", "셋째 장면이에요", "넷째 장면이에요"].map((line, i) => ({ photoId: `p${i}`, line, motion: "push-in" })) } as never
const voice = { voiceId: "gemini-Kore", style: "", speed: 1, bgmId: "none" } as never

test("하루 한도에 걸리면 영상 전체를 다른 모델로 다시 만들어 목소리가 섞이지 않음", async () => {
  const { buildTravelAudio } = await import("../../lib/travel-shorts/audio.ts")
  calls.length = 0
  let made = 0
  answer = (c) => (c.backup || made++ < 2 ? ok : dailyLimit)
  const audio = await buildTravelAudio(variant, voice)
  assert.equal(audio.backupVoice, true)
  assert.equal(new Set(calls.filter((c) => c.backup).map((c) => c.text)).size, 4)
})

test("두 모델 모두 막히면 쉬운 안내가 나오고, 다시 누르면 이미 만든 장면은 요청하지 않음", async () => {
  const { buildTravelAudio } = await import("../../lib/travel-shorts/audio.ts")
  calls.length = 0
  const good = new Set<string>()
  answer = (c) => {
    if (c.backup || good.size >= 2) return dailyLimit
    good.add(c.text)
    return ok
  }
  await assert.rejects(buildTravelAudio(variant, voice), /오후 5시/)
  assert.equal(good.size, 2)
  calls.length = 0
  answer = () => ok
  const audio = await buildTravelAudio(variant, voice)
  assert.equal(audio.backupVoice, undefined)
  assert.ok(calls.every((c) => !good.has(c.text)))
  calls.length = 0
  await buildTravelAudio(variant, voice)
  assert.ok(calls.some((c) => good.has(c.text)), "다 만든 뒤 다시 누르면 새로 읽음")
})
