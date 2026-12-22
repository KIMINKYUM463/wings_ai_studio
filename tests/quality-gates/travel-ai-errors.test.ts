import assert from "node:assert/strict"
import { afterEach, test } from "node:test"
import { fetchGemini, GEMINI_MODELS } from "../../lib/gemini-fetch.ts"
import { callGemini } from "../../lib/travel-shorts/gemini.ts"
import { checkReplicate, orderReplicate } from "../../lib/travel-shorts/replicate.ts"

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

/** 차례대로 답하고 보낸 요청을 기록 */
function fakeFetch(...answers: Array<[number, unknown]>) {
  const sent: Array<{ url: string; body: any }> = []
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    sent.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    const [status, body] = answers[sent.length - 1]!
    return new Response(JSON.stringify(body), { status })
  }) as typeof fetch
  return sent
}
const failed = (message: string) => ({ error: { message } })
const answer = (text: string) => ({ candidates: [{ content: { parts: [{ text }] } }] })
const ask = [{ role: "user" as const, content: "hi" }]

test("no Gemini 2.5 model is used, since Google blocks them for new accounts", () => {
  for (const models of Object.values(GEMINI_MODELS)) for (const m of models) assert.doesNotMatch(m.id, /gemini-[12]\./)
})

test("a model closed to this key falls through to the next one", async () => {
  const sent = fakeFetch([404, failed("no longer available to new users")], [200, answer('{"ok":1}')])
  assert.deepEqual(await callGemini("k", ask, 100), { ok: 1 })
  assert.match(sent[0]!.url, /gemini-3\.6-flash:/)
  assert.match(sent[1]!.url, /gemini-3\.5-flash-lite:/)
  assert.deepEqual(sent[1]!.body.generationConfig.thinkingConfig, { thinkingLevel: "MINIMAL" })
})

test("the pro tier never sends MINIMAL to 3.8, which rejects it", async () => {
  const sent = fakeFetch([200, answer("{}")])
  await callGemini("k", ask, 100, "pro")
  assert.match(sent[0]!.url, /gemini-3\.8-flash:/)
  assert.equal(sent[0]!.body.generationConfig.thinkingConfig.thinkingLevel, "LOW")
})

test("a wrong key stops at once with a Korean reason", async () => {
  const sent = fakeFetch([400, failed("API key not valid. Please pass a valid API key.")])
  await assert.rejects(callGemini("k", ask, 100), /키가 올바르지 않아요/)
  assert.equal(sent.length, 1)
})

test("a quota error is reported even when the next model is missing", async () => {
  fakeFetch([429, failed("quota")], [404, failed("not found")])
  await assert.rejects(callGemini("k", ask, 100), /한도를 넘었어요/)
})

test("Replicate failures come back as text, never as a thrown error", async () => {
  fakeFetch([402, { detail: "Insufficient credit" }])
  assert.match((await orderReplicate("영상", "a/b", {}, "k")).error!, /잔액이 부족/)
  fakeFetch([401, { detail: "Unauthenticated" }])
  assert.match((await orderReplicate("영상", "a/b", {}, "k")).error!, /키가 올바르지/)
  fakeFetch([200, { status: "failed", error: "flagged as sensitive" }])
  assert.match((await checkReplicate("영상", "abc", "k")).error!, /flagged as sensitive/)
})

test("only a throttled order may be sent again; a lost answer may already be paid for", async () => {
  fakeFetch([429, { detail: "throttled" }])
  assert.equal((await orderReplicate("영상", "a/b", {}, "k")).busy, true)
  globalThis.fetch = (async () => {
    throw new Error("network")
  }) as typeof fetch
  const lost = await orderReplicate("영상", "a/b", {}, "k")
  assert.equal(lost.busy, undefined)
  assert.ok(lost.error)
})

test("fetchGemini keeps the caller's request and makes room for thinking within the limit", async () => {
  const sent = fakeFetch([200, answer("ok")], [200, answer("ok")])
  const body = (maxOutputTokens: number) => JSON.stringify({ contents: [1], generationConfig: { temperature: 1, maxOutputTokens } })
  await fetchGemini("k", { body: body(8192) })
  await fetchGemini("k", { body: body(65536) })
  assert.deepEqual(sent[0]!.body, {
    contents: [1],
    generationConfig: { temperature: 1, maxOutputTokens: 12288, thinkingConfig: { thinkingLevel: "LOW" } },
  })
  assert.equal(sent[1]!.body.generationConfig.maxOutputTokens, 65536)
})
