import assert from "node:assert/strict"
import test from "node:test"
import { CLIP_MODELS, CLIP_WAYS, clipSecondsFor, clipWayOf, clipWon } from "../../lib/travel-shorts/clip-quality.ts"
import { FREE_MOTION } from "../../lib/travel-shorts/clip-shot.ts"
import { freeMotions } from "../../lib/travel-shorts/scene-edit.ts"

test("영상 방식: 만드는 초만큼 값을 원으로 보여 줌", () => {
  assert.deepEqual(CLIP_WAYS.map((w) => clipWon(w.id, 5)), [0, 40, 70, 110, 180, 360])
  assert.deepEqual(CLIP_WAYS.map((w) => clipWon(w.id, 3)), [0, 20, 40, 70, 110, 220])
  assert.equal(clipWon("save", 35), 250)
})

test("영상 길이: 장면만큼만 만들고, 목소리가 아직 없으면 조금 넉넉하게", () => {
  assert.deepEqual([2.3, 3.02, 3.2, 4.6, 14].map((s) => clipSecondsFor(s)), [3, 3, 4, 5, 10])
  assert.deepEqual([2.3, 2.6, 3.2].map((s) => clipSecondsFor(s, false)), [3, 4, 4])
})

test("영상 방식: 고르지 않았으면 가장 싼 AI 영상", () => {
  assert.equal(clipWayOf({}), "save")
  assert.equal(clipWayOf({ clipWay: "high" }), "high")
  assert.deepEqual(CLIP_MODELS.save, { model: "prunaai/p-video", resolution: "720p", draft: true, usdPerSec: 0.005 })
})

test("무료 효과: 고른 장면만 바꾸고 이어진 장면끼리 같지 않음", () => {
  const v = { angle: "secret", headline: ["", ""], scenes: ["a", "b", "c", "d", "e"].map((photoId) => ({ photoId, line: photoId, motion: "push-in" })) } as never
  const all = freeMotions(v, new Set(["a", "b", "c", "d", "e"])).scenes.map((s) => s.motion)
  all.forEach((m, i) => assert.notEqual(m, all[i + 1]))
  const one = freeMotions(v, new Set(["c"])).scenes.map((s) => s.motion)
  assert.notEqual(one[2], "push-in")
  assert.deepEqual([one[0], one[1], one[3], one[4]], Array(4).fill("push-in"))
})

test("무료 효과: 사진 카드에서 고른 효과를 그대로 쓰고, 안 고른 사진은 앞뒤와 다르게", () => {
  const v = { scenes: ["a", "b", "c"].map((photoId) => ({ photoId, line: "", motion: "push-in" as const })) } as never
  const wanted = new Map([["b", FREE_MOTION["slide-right"]], ["c", FREE_MOTION.orbit]])
  const [a, b, c] = freeMotions(v, new Set(["a", "b", "c"]), wanted).scenes.map((s) => s.motion)
  assert.equal(b, "pan-left")
  assert.notEqual(a, b)
  assert.notEqual(c, b)
})
