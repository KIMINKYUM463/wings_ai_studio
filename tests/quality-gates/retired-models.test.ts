import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { afterEach, test } from "node:test"
import { fetchGemini } from "../../lib/gemini-fetch.ts"
import { fetchOpenAiChat, OPENAI_MODEL } from "../../lib/openai-fetch.ts"
import { liveImageModel, realisticImageInput, REALISTIC_IMAGE_MODEL, runReplicateImage } from "../../lib/replicate-image.ts"
import { ContentBoxSchema } from "../../lib/wings-shopping-v2/ai/schemas.ts"

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

function fakeFetch(...answers: Array<[number, unknown]>) {
  const sent: any[] = []
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    sent.push(init?.body ? JSON.parse(String(init.body)) : undefined)
    const [status, body] = answers[sent.length - 1]!
    return new Response(JSON.stringify(body), { status })
  }) as typeof fetch
  return sent
}
const ask = (model: string) => ({ method: "POST", body: JSON.stringify({ model, temperature: 0.7, max_tokens: 500, messages: [] }) })

test("every OpenAI chat call goes through the one place that knows the current model", () => {
  const files = execFileSync("git", ["grep", "--untracked", "-l", "api.openai.com/v1/chat/completions", "--", "app", "lib", "components", ":!*.md"], { encoding: "utf8" })
  assert.deepEqual(files.trim().split("\n"), ["lib/openai-fetch.ts"])
})

test("retired OpenAI models are sent as the current one, with the length limit it accepts", async () => {
  for (const model of ["gpt-4o-mini", "gpt-4o", "gpt-4", "gpt-3.5-turbo", "o4-mini", "gpt-4.1-mini"]) {
    const sent = fakeFetch([200, {}])
    await fetchOpenAiChat(ask(model))
    assert.deepEqual(sent[0], { model: OPENAI_MODEL, reasoning_effort: "none", temperature: 0.7, max_completion_tokens: 500, messages: [] })
  }
})

test("a refused temperature is dropped, and a key without the new model uses the old one", async () => {
  let sent = fakeFetch([400, { error: { message: "Unsupported value: 'temperature'" } }], [200, {}])
  assert.equal((await fetchOpenAiChat(ask("gpt-4o"))).status, 200)
  assert.equal("temperature" in sent[1], false)
  sent = fakeFetch([403, { error: { message: "Project does not have access to model" } }], [200, {}])
  await fetchOpenAiChat(ask("gpt-4o"))
  assert.equal(sent[1].model, "gpt-4o")
})

test("other OpenAI failures come back unchanged, with a body that can still be read", async () => {
  const sent = fakeFetch([401, { error: { message: "bad key" } }])
  const res = await fetchOpenAiChat(ask("gpt-4o-mini"))
  assert.equal(((await res.json()) as any).error.message, "bad key")
  assert.equal(sent.length, 1)
})

test("a saved Imagen choice becomes a model that still exists", () => {
  assert.equal(liveImageModel("google/imagen-4-fast"), REALISTIC_IMAGE_MODEL)
  assert.equal(liveImageModel("black-forest-labs/flux-schnell"), "black-forest-labs/flux-schnell")
  assert.deepEqual(realisticImageInput("x", "1:1"), { prompt: "x", width: 1024, height: 1024, output_format: "png" })
})

test("an image order waits through a slow start and a busy status check without ordering twice", async () => {
  const sent = fakeFetch([201, { id: "a", status: "starting" }], [503, {}], [200, { id: "a", status: "processing" }], [200, { status: "succeeded", output: ["u"] }])
  assert.equal(await runReplicateImage("m", { prompt: "x" }, "k", { pollMs: 1 }), "u")
  assert.equal(sent.filter(Boolean).length, 1)
})

test("a failed, canceled or endless image order stops with a reason", async () => {
  fakeFetch([201, { id: "a", status: "failed", error: "NSFW content" }])
  await assert.rejects(runReplicateImage("m", {}, "k"), /NSFW content/)
  fakeFetch([201, { id: "a", status: "canceled" }])
  await assert.rejects(runReplicateImage("m", {}, "k"), /이미지 생성 실패/)
  fakeFetch([201, { id: "a", status: "starting" }])
  await assert.rejects(runReplicateImage("m", {}, "k", { waitMs: 0 }), /시간 초과/)
})

test("a Gemini model that never answers is given up on, and the next one is asked", async () => {
  let calls = 0
  globalThis.fetch = ((_url: string, init?: RequestInit) => {
    if (++calls > 1) return Promise.resolve(new Response("{}"))
    return new Promise((_ok, fail) => {
      const alive = setTimeout(() => {}, 5000)
      init!.signal!.addEventListener("abort", () => (clearTimeout(alive), fail(init!.signal!.reason)))
    })
  }) as typeof fetch
  assert.equal((await fetchGemini("k", { body: "{}" }, { timeoutMs: 20 })).status, 200)
  assert.equal(calls, 2)
})

test("the footage area is read from every shape the AI answers in", () => {
  const box = [0, 0, 1000, 1000]
  for (const answer of [{ box }, [{ box }], [{ box }, { box }], box]) assert.deepEqual(ContentBoxSchema.parse(answer), { box })
  assert.equal(ContentBoxSchema.safeParse([]).success, false)
})

test("every action a long-form screen uses exists in the file the site really loads (.tsx before .ts)", () => {
  for (const dir of ["app/WingsAIStudio/longform", "app/longform"]) {
    const page = readFileSync(`${dir}/page.tsx`, "utf8")
    const actions = readFileSync(`${dir}/actions.tsx`, "utf8")
    const names = page.match(/import \{([^}]*)\} from "\.\/actions"/)![1]!.replace(/\/\/.*/g, "").match(/\w+/g)!
    assert.ok(names.length > 5)
    const used = names.filter((name) => name !== "type" && page.match(new RegExp(`\\b${name}\\b`, "g"))!.length > 1)
    assert.deepEqual(used.filter((name) => !new RegExp(`export (async function|type|interface|const) ${name}\\b`).test(actions)), [])
  }
})
