import assert from "node:assert/strict"
import test from "node:test"
import { CLIP_MODELS, CLIP_WAYS, clipWayOf, clipWon } from "../../lib/travel-shorts/clip-quality.ts"
import { freeMotions } from "../../lib/travel-shorts/scene-edit.ts"

test("영상 방식: 한 장 값과 여러 장 값을 원으로 보여 줌", () => {
  assert.deepEqual(CLIP_WAYS.map((w) => clipWon(w.id)), [0, 40, 110, 180, 360])
  assert.equal(clipWon("save", 7), 250)
  assert.equal(clipWon("standard", 2), 360)
})

test("영상 방식: 예전 프로젝트는 쓰던 화질 그대로, 가장 싼 방식만 이전 모델", () => {
  assert.equal(clipWayOf({}), "standard")
  assert.equal(clipWayOf({ clip1080: true }), "high")
  assert.equal(clipWayOf({ clip1080: true, clipWay: "save" }), "save")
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
