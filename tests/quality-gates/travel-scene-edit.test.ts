import assert from "node:assert/strict"
import test from "node:test"
import { addScene, moveScene, patchScene, removeScene, restoreScenes, sortPhotosByScenes } from "../../lib/travel-shorts/scene-edit.ts"
import { onlyCaptionsChanged, travelScriptKey, withSceneSecs, type TravelScriptVariant } from "../../lib/travel-shorts/types.ts"

const v = {
  angle: "proof",
  headline: ["", ""],
  scenes: ["a", "b", "c"].map((photoId) => ({ photoId, line: `${photoId} 자막`, motion: "rise" })),
} as TravelScriptVariant
const ids = (x: TravelScriptVariant) => x.scenes.map((s) => s.photoId).join("")
const audio = { blob: new Blob(), durationSec: 6, sceneTimes: [[0, 2], [2, 4], [4, 6]] as Array<[number, number]>, scriptKey: travelScriptKey(v) }

test("장면 순서·빼기·넣기는 끝을 넘지 않고, 마지막 한 장은 안 빠진다", () => {
  assert.equal(ids(moveScene(v, 0, 1)), "bac")
  assert.equal(moveScene(v, 0, -1), v)
  assert.equal(moveScene(v, 2, 1), v)
  assert.equal(ids(removeScene(v, 1)), "ac")
  assert.equal(ids(removeScene(removeScene(removeScene(v, 0), 0), 0)), "c")
  assert.equal(ids(addScene(removeScene(v, 0), "a")), "bca")
  assert.equal(addScene(v, "a"), v)
})

test("되돌려도 그 사이 고친 자막은 남는다", () => {
  const now = patchScene(moveScene(v, 0, 1), 0, { line: "고친 자막" })
  const back = restoreScenes(now, v)
  assert.equal(ids(back), "abc")
  assert.equal(back.scenes[1]!.line, "고친 자막")
})

test("안 쓰는 사진은 뒤로 간다", () => {
  const photos = ["x", "a", "b", "c"].map((id) => ({ id }))
  assert.deepEqual(sortPhotosByScenes(photos, moveScene(v, 0, 1).scenes).map((p) => p.id), ["b", "a", "c", "x"])
})

test("장면 길이를 고르면 뒤 장면이 이어서 밀린다", () => {
  assert.deepEqual(withSceneSecs(audio.sceneTimes, patchScene(v, 1, { sec: 5 }).scenes), [[0, 2], [2, 7], [7, 9]])
})

test("자막 글만 고쳤을 때만 목소리를 그대로 쓸 수 있다", () => {
  assert.equal(onlyCaptionsChanged(audio, patchScene(v, 1, { line: "새 | b: 글" })), true)
  assert.equal(onlyCaptionsChanged(audio, moveScene(v, 0, 1)), false)
  assert.equal(onlyCaptionsChanged(audio, removeScene(v, 2)), false)
  assert.equal(onlyCaptionsChanged(audio, patchScene(v, 1, { sec: 3 })), false)
  assert.equal(onlyCaptionsChanged(null, v), false)
})
