import test from "node:test"
import assert from "node:assert/strict"
import { isoSeconds, searchYoutubeShorts } from "../../lib/youtube-shorts-free.ts"

test("유튜브 검색은 공식 무료 API 만 부르고, 3분 이하만 남기고, 같은 말은 다시 묻지 않는다", async () => {
  const real = globalThis.fetch
  const hosts: string[] = []
  globalThis.fetch = (async (input: string) => {
    const u = new URL(input)
    hosts.push(u.hostname)
    if (u.pathname.endsWith("/search")) return Response.json({ items: [{ id: { videoId: "aaaaaaaaaaa" } }, { id: { videoId: "bbbbbbbbbbb" } }] })
    return Response.json({ items: [
      { id: "aaaaaaaaaaa", snippet: { title: "청소" }, contentDetails: { duration: "PT45S" }, statistics: { viewCount: "1200" } },
      { id: "bbbbbbbbbbb", snippet: { title: "긴 영상" }, contentDetails: { duration: "PT3M50S" } },
    ] })
  }) as typeof fetch
  try {
    const rows = await searchYoutubeShorts("k", "청소")
    assert.deepEqual(rows.map((r) => [r.url, r.durationSec, r.viewCount]), [["https://www.youtube.com/shorts/aaaaaaaaaaa", 45, 1200]])
    await searchYoutubeShorts("k", "청소")
    assert.deepEqual(hosts, ["www.googleapis.com", "www.googleapis.com"])
    globalThis.fetch = (async () => Response.json({ error: { errors: [{ reason: "quotaExceeded" }] } }, { status: 403 })) as typeof fetch
    await assert.rejects(searchYoutubeShorts("k", "다른 말"), /무료 검색 한도/)
    await assert.rejects(searchYoutubeShorts("", "다른 말"), /키를 저장/)
  } finally {
    globalThis.fetch = real
  }
  assert.equal(isoSeconds("PT1H2M3S"), 3723)
})

test("윙스가 받아 둔 유튜브 영상 주소만 서버가 대신 연다", async () => {
  const { videoTargetError } = await import("../../lib/video-upstream-fetch.ts")
  const file = `/api/wings-shopping-v2/youtube/${"a".repeat(32)}.mp4`
  assert.equal(videoTargetError(new URL(`https://wingsaistudio.com${file}`)), null)
  for (const bad of [`https://evil.example.com${file}`, `http://10.0.0.1${file}`, "https://wingsaistudio.com/api/other", "http://localhost:3000/api/other"]) {
    assert.ok(videoTargetError(new URL(bad)), bad)
  }
})
