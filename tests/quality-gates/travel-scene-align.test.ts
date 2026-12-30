import assert from "node:assert/strict"
import test from "node:test"
import { alignScenesToPhotos, movePhotoScene, movePhotoTo } from "../../lib/travel-shorts/scene-edit.ts"
import type { TravelScriptVariant } from "../../lib/travel-shorts/types.ts"

const v: TravelScriptVariant = {
  angle: "compare",
  headline: ["", ""],
  scenes: [
    { photoId: "c", line: "동남아 같은데", motion: "rise", sfx: "042" },
    { photoId: "a", line: "우리나라예요.", motion: "rise", sec: 3 },
    { photoId: "b", line: "꼭 가 보세요.", motion: "rise" },
  ],
}
const ids = (...x: string[]) => x.map((id) => ({ id }))

test("사진 단계: 순서를 다시 추천받아도 문장 순서·효과음·길이는 그대로", () => {
  assert.deepEqual(alignScenesToPhotos(v, ids("a", "b", "c"), ids("b", "a", "c")), v)
})

test("사진 단계: 뺀 사진은 빠지고, 새 사진만 맨 뒤에 (편집에서 뺀 장면은 안 돌아옴)", () => {
  const out = alignScenesToPhotos(v, ids("a", "b", "c", "unused"), ids("b", "c", "unused", "new"))
  assert.deepEqual(out.scenes.map((s) => s.photoId), ["c", "b", "new"])
})

const drag = (x: TravelScriptVariant, before: Array<{ id: string }>, from: number, to: number) =>
  movePhotoScene(x, movePhotoTo(before, from, to), before[from]!.id, to > from)
const order = (x: TravelScriptVariant) => x.scenes.map((s) => s.photoId).join("")

test("사진 단계: 사진을 옮기면 문장·길이·효과음도 함께 감", () => {
  const before = ids("c", "a", "b")
  const out = drag(v, before, 0, 2)
  assert.deepEqual(out.scenes.map((s) => [s.photoId, s.line, s.sfx, s.sec]), [
    ["a", "우리나라예요.", undefined, 3],
    ["b", "꼭 가 보세요.", undefined, undefined],
    ["c", "동남아 같은데", "042", undefined],
  ])
  assert.equal(order(drag(v, before, 2, 0)), "bca")
  assert.equal(movePhotoTo(before, 0, 5), before)
})

test("사진 단계: 어디서 어디로 옮겨도 영상 순서가 사진 순서와 같고 문장이 안 바뀜", () => {
  const five = { ...v, scenes: [..."abcde"].map((photoId, i) => ({ photoId, line: photoId, motion: (["push-in", "rise"] as const)[i % 2]! })) }
  for (let from = 0; from < 5; from++)
    for (let to = 0; to < 5; to++) {
      if (from === to) continue
      const out = drag(five, ids(..."abcde"), from, to)
      assert.equal(order(out), movePhotoTo([..."abcde"], from, to).join(""))
      out.scenes.forEach((s, i) => {
        assert.equal(s.line, s.photoId)
        assert.ok(i === 0 || s.motion !== out.scenes[i - 1]!.motion)
      })
    }
})

test("사진 단계: 장면에 없는 사진이 끼어 있거나, 다른 안의 장면 순서가 달라도 새 이웃 옆으로 감", () => {
  const before = ids("c", "x", "a", "y", "b")
  assert.equal(order(drag(v, before, 0, 3)), "acb")
  assert.equal(order(drag(v, before, 1, 4)), "cab")
  assert.equal(order(drag(v, ids("a", "b", "c"), 0, 1)), "cba")
})

test("새로 넣은 사진들의 카메라가 전부 확대로 이어지지 않음", () => {
  const out = alignScenesToPhotos({ ...v, scenes: [] }, [], ids("1", "2", "3", "4", "5"))
  out.scenes.forEach((s, i) => assert.ok(i === 0 || s.motion !== out.scenes[i - 1]!.motion))
})
