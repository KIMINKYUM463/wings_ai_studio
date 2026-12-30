import test from "node:test"
import assert from "node:assert/strict"
import { fishErrorMessage, fishListUrl, parseFishVoices } from "../../lib/fish-audio.ts"

test("피쉬 오디오 목록 주소: 고른 조건만 들어감", () => {
  const q = new URL(fishListUrl({ search: " 차분한 ", gender: "female", page: 3 })).searchParams
  assert.deepEqual([q.get("title"), q.get("language"), q.get("tag"), q.get("page_number"), q.get("licensed"), q.get("title_language")], ["차분한", "ko", "female", "3", null, "ko"])
  assert.equal(new URL(fishListUrl({ korean: false, licensed: true })).searchParams.get("language"), null)
})

test("피쉬 오디오 목록: 못 쓰는 목소리는 빼고, 이상한 응답에도 안 멈춤", () => {
  const ok = { _id: "a", type: "tts", state: "trained", title: "성우", tags: ["male"], licensed: true, samples: [{ audio: "https://x/a.mp3" }] }
  const { voices, hasMore } = parseFishVoices({
    has_more: true,
    items: [ok, { ...ok, _id: "b", state: "training" }, { ...ok, _id: "c", dmca_taken_down: true }, { ...ok, _id: "d", samples: [{ audio: "javascript:1" }] }],
  })
  assert.deepEqual(voices.map((v) => v.id), ["a", "d"])
  assert.equal(voices[1]!.sampleUrl, "")
  assert.equal(hasMore, true)
  assert.deepEqual(parseFishVoices(null), { voices: [], hasMore: false })
  assert.match(fishErrorMessage(401), /키/)
  // 400 은 목소리 탓이 아닐 수 있어, 목소리가 없다고 할 때만 다른 목소리를 고르게 함
  assert.match(fishErrorMessage(400, "Reference not found"), /다른 목소리/)
  assert.doesNotMatch(fishErrorMessage(400, "speed is not supported"), /다른 목소리/)
})
