import assert from "node:assert/strict"
import test from "node:test"
import { registerHooks } from "node:module"
import { GeminiVoiceError, geminiQuotaMessage, geminiVoiceFailure, readGeminiVoiceError, retryMinuteLimit } from "../../lib/gemini-voice-error.ts"

test("구글 한도 오류에서 하루 한도와 분당 한도를 구분함", () => {
  const quota = (quotaId: string) => ({ message: "You exceeded your current quota", details: [{ violations: [{ quotaId }] }] })
  assert.deepEqual(geminiVoiceFailure(429, quota("GenerateRequestsPerDayPerProjectPerModel-FreeTier")), { status: 429, daily: true, free: true })
  assert.deepEqual(geminiVoiceFailure(429, quota("GenerateRequestsPerMinutePerProjectPerModel-FreeTier")), { status: 429, daily: false, free: true })
  assert.equal(geminiVoiceFailure(400, undefined).daily, false)
})

test("한도 종류마다 정해 둔 문구를 보여 줌", () => {
  const winter = new Date("2026-12-23T03:00:00Z") // 한국 낮 12시
  const paidDay = geminiVoiceFailure(429, { details: [{ violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel", quotaValue: "100" }] }, { retryDelay: "18000s" }] })
  assert.deepEqual(paidDay, { status: 429, daily: true, limit: 100 })
  assert.equal(
    geminiQuotaMessage(paidDay, true, winter),
    "오늘 쓸 수 있는 Gemini 음성 횟수를 다 썼어요 (하루 100회).\n오후 5시 이후에 다시 눌러 주세요. 이미 만든 장면은 그대로 두고 나머지만 이어서 만들어요.\n급하면 타입캐스트나 일레븐랩스 목소리를 골라 주세요."
  )
  assert.match(geminiQuotaMessage(paidDay, false, new Date("2026-12-23T08:30:00Z")), /\n내일 오후 5시 이후/)
  assert.match(geminiQuotaMessage(paidDay, false, new Date("2026-07-01T03:00:00Z")), /\n오후 4시 이후/)
  const minute = geminiVoiceFailure(429, { details: [{ violations: [{ quotaId: "GenerateRequestsPerMinutePerProjectPerModel", quotaValue: "10" }] }, { retryDelay: "39.4s" }] })
  assert.equal(geminiQuotaMessage(minute), "음성 요청이 잠깐 몰렸어요.\n40초 뒤에 다시 눌러 주세요.")
  assert.match(geminiQuotaMessage({ status: 429, daily: true, free: true }), /무료 한도로 쓰이고 있어요/)
  assert.match(geminiQuotaMessage(geminiVoiceFailure(429, undefined)), /^Gemini 사용 한도에 걸렸어요/)
})

test("음성 실패 이유를 쉬운 말로 바꾸고, 예전 서버의 502 답에서도 이유를 찾음", () => {
  const daily = readGeminiVoiceError(429, { error: "Gemini TTS 오류 429: quota", status: 429, daily: true })
  assert.ok(daily.quota && daily.daily)
  assert.match(daily.message, /오후 [45]시/)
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

test("하루 한도에 걸리면 영상 전체를 다른 모델로 만들어 목소리가 섞이지 않음", async () => {
  const { buildTravelAudio } = await import("../../lib/travel-shorts/audio.ts")
  calls.length = 0
  let made = 0
  answer = (c) => (c.backup || made++ < 2 ? ok : dailyLimit)
  const audio = await buildTravelAudio(variant, voice)
  assert.equal(audio.backupVoice, true)
  assert.equal(new Set(calls.filter((c) => c.backup).map((c) => c.text)).size, 4)
})

test("두 모델 모두 막히면 바로 안내하고, 다시 누르면 이미 만든 장면은 요청하지 않음", async () => {
  const { buildTravelAudio } = await import("../../lib/travel-shorts/audio.ts")
  calls.length = 0
  const good = new Set<string>()
  answer = (c) => {
    if (c.backup || good.size >= 2) return dailyLimit
    good.add(c.text)
    return ok
  }
  await assert.rejects(buildTravelAudio(variant, voice), /오후 [45]시 이후에 다시 눌러 주세요\. 이미 만든 장면은 그대로/)
  assert.equal(calls.length, 4, "성공 2번 + 모델마다 거절 1번")
  calls.length = 0
  answer = () => ok
  assert.equal((await buildTravelAudio(variant, voice)).durationSec, 12)
  assert.equal(calls.length, 2)
  assert.ok(calls.every((c) => !good.has(c.text)))
})

test("자막이 여러 조각이고 쉼이 안 들려도 장면마다 한 번만 요청함", async () => {
  const { buildTravelAudio } = await import("../../lib/travel-shorts/audio.ts")
  calls.length = 0
  answer = () => ok
  const long = { angle: "secret", headline: ["", ""], scenes: [{ photoId: "p", line: "바다가 바로 앞에 보이는\n조용한 숙소를 찾았어요", motion: "push-in" }] } as never
  const audio = await buildTravelAudio(long, voice)
  assert.equal(calls.length, 1)
  assert.ok(audio.cues![0]!.length > 1 && audio.cues![0]!.every((c, i, all) => i === 0 || c.at > all[i - 1]!.at))
})

const minuteLimit = (retrySec: number) => ({ status: 429, body: { error: "음성 요청이 잠깐 몰렸어요.", status: 429, daily: false, limit: 10, retrySec } })

test("분당 한도: 구글이 알려 준 시간만큼 기다렸다 다시 하고, 세 번 넘게는 안 기다림", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] })
  const settle = async (p: Promise<unknown>) => {
    let end = false
    p.then(() => (end = true), () => (end = true))
    const from = Date.now()
    for (let i = 0; i < 1000 && !end; i += 1) {
      await new Promise((r) => setImmediate(r))
      if (!end) t.mock.timers.tick(1000)
    }
    return (Date.now() - from) / 1000
  }
  const limit = () => new GeminiVoiceError("한도", { status: 429, daily: false, retrySec: 40 })
  let n = 0
  const good = retryMinuteLimit(async () => { if (n++ < 1) throw limit(); return "됨" })
  const waited = await settle(good)
  assert.equal(await good, "됨")
  assert.ok(waited >= 41 && waited <= 43, `${waited}초`)

  n = 0
  const never = retryMinuteLimit(async () => { n += 1; throw limit() })
  await settle(never)
  await assert.rejects(never, /한도/)
  assert.equal(n, 4)

  for (const failure of [{ status: 429, daily: true }, { status: 400, daily: false }]) {
    n = 0
    const now = retryMinuteLimit(async () => { n += 1; throw new GeminiVoiceError("바로", failure) })
    assert.equal(await settle(now), 0)
    await assert.rejects(now, /바로/)
    assert.equal(n, 1)
  }

  n = 0
  const stopped = retryMinuteLimit(async () => { n += 1; throw limit() }, () => false)
  await settle(stopped)
  await assert.rejects(stopped, /한도/)
  assert.equal(n, 1)

  // 여행 숏폼: 1분에 10번만 받아 주는 구글을 흉내 내 장면 24개를 끝까지 만듦
  const { buildTravelAudio } = await import("../../lib/travel-shorts/audio.ts")
  const accepted: number[] = []
  answer = () => {
    const now = Date.now()
    const recent = accepted.filter((at) => now - at < 60_000)
    if (recent.length >= 10) return minuteLimit(Math.ceil((recent[0]! + 60_000 - now) / 1000))
    accepted.push(now)
    return ok
  }
  const many = { ...(variant as object), scenes: Array.from({ length: 24 }, (_, i) => ({ photoId: `p${i}`, line: `${i}번 장면이에요`, motion: "push-in" })) } as never
  const labels: string[] = []
  const built = buildTravelAudio(many, voice, (label) => labels.push(label))
  await settle(built)
  assert.equal((await built).durationSec, 72)
  assert.ok(labels.some((l) => /1분 한도 때문에 \d+초 기다리는 중/.test(l)))
  answer = () => ok
})
