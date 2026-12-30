import test from "node:test"
import assert from "node:assert/strict"
import { isSabangHost, sabangVideoId, sabangVideoUrl } from "../../lib/sabang/host.ts"
import { SABANG_ONLY, sabangAnswer, sabangReason, searchApiFetch } from "../../lib/sabang/index.ts"
import { extractTiktok, tiktokOn, tiktokTopics } from "../../lib/sabang/tiktok.ts"
import { SabangError } from "../../lib/sabang/types.ts"

const DOUYIN = "/api/v1/douyin/search/fetch_video_search_v2"
const tikhub = () => {
  const calls: string[] = []
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push(`${new URL(url).hostname} ${(init.headers as Record<string, string>).Authorization}`)
    return new Response("{}")
  }) as unknown as typeof fetch
  return { calls, fetchImpl }
}

test("사방이 답하면 TikHub 를 부르지 않는다", async () => {
  const { calls, fetchImpl } = tikhub()
  const res = await searchApiFetch(DOUYIN, "user-key", {}, { answer: async () => ({ code: 200 }), fetchImpl })
  assert.deepEqual(await res.json(), { code: 200 })
  assert.deepEqual(calls, [])
})

test("사방이 맡지 않거나 실패하면 저장된 TikHub 키로 넘어간다", async () => {
  for (const answer of [async () => null, async () => { throw new SabangError("막힘") }]) {
    const { calls, fetchImpl } = tikhub()
    await searchApiFetch(DOUYIN, "user-key", {}, { answer, fetchImpl })
    assert.deepEqual(calls, ["api.tikhub.io Bearer user-key"])
  }
})

test("TikHub 키가 없으면 까닭을 알려 주고 TikHub 를 부르지 않는다", async () => {
  const { calls, fetchImpl } = tikhub()
  const res = await searchApiFetch(DOUYIN, SABANG_ONLY, {}, { answer: async () => { throw new SabangError("더우인: 막힘") }, fetchImpl })
  assert.equal(sabangReason(res.status, `TikHub 428: ${await res.text()}`), "더우인: 막힘")
  assert.deepEqual(calls, [])
})

test("더우인: 검색 때 받은 주소가 열리면 다시 돈 내고 묻지 않고, 만료됐을 때만 묻는다", async () => {
  process.env.EVERYINFRA_API_KEY = "k"
  const real = globalThis.fetch
  const asked: string[] = []
  let open = true
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    if (!String(url).includes("everyinfra")) return new Response("ab", { status: open ? 206 : 403 })
    const { action } = JSON.parse(String(init.body)) as { action: string }
    asked.push(action)
    const row = { id: "7300000000000000001", media_type: "video", text: "제목", video_url: `https://v.douyinvod.com/${action}.mp4` }
    return Response.json({ results: action === "search" ? [row] : row })
  }) as typeof fetch
  try {
    const search = () => sabangAnswer(DOUYIN, { keyword: "收纳", cursor: 0 })
    const detail = async () => JSON.stringify(await sabangAnswer("/api/v1/douyin/app/v3/fetch_one_video?aweme_id=7300000000000000001"))
    await search()
    await search()
    assert.match(await detail(), /search\.mp4/)
    assert.deepEqual(asked, ["search"])
    open = false
    assert.match(await detail(), /제목.*video\.mp4/)
    assert.deepEqual(asked, ["search", "video"])
  } finally {
    globalThis.fetch = real
    delete process.env.EVERYINFRA_API_KEY
  }
  assert.equal(await sabangAnswer(DOUYIN, { keyword: "收纳" }), null) // 키가 없으면 맡지 않는다
})

test("틱톡은 Vercel 과 공용 클라우드 PC 에서 저절로 켜지지 않는다", () => {
  process.env.VERCEL = "1"
  assert.equal(tiktokOn(), false)
  delete process.env.VERCEL
  process.env.WINGS_V2_MULTI_USER = "1"
  assert.equal(tiktokOn(), false)
  delete process.env.WINGS_V2_MULTI_USER
})

test("틱톡 영상 주소와 주제 바꾸기", () => {
  assert.equal(sabangVideoId(sabangVideoUrl("123")), "123")
  assert.equal(sabangVideoId("https://evil.example.com/123.mp4"), null)
  assert.equal(isSabangHost("www.tiktok.com"), false)
  assert.deepEqual(tiktokTopics("욕실 청소"), ["욕실 청소", "청소"])
  const v = extractTiktok({ a: [{ id: "70000000001", desc: "d", author: { uniqueId: "me" }, video: { cover: "c", duration: 9 } }] })
  assert.equal(v[0]!.url, "https://www.tiktok.com/@me/video/70000000001")
})
