import assert from "node:assert/strict"
import test from "node:test"
import { alignScenesToPhotos, movePhotoTo, reorderScenePhotos } from "../../lib/travel-shorts/scene-edit.ts"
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

test("사진 단계: 사진을 끌어 옮기면 그림만 밀리고 문장은 제자리", () => {
  const before = ids("c", "a", "b")
  const after = movePhotoTo(before, 2, 0)
  assert.deepEqual(after.map((p) => p.id), ["b", "c", "a"])
  const out = reorderScenePhotos(v, before, after)
  assert.deepEqual(out.scenes.map((s) => [s.photoId, s.line]), [["b", "동남아 같은데"], ["c", "우리나라예요."], ["a", "꼭 가 보세요."]])
  assert.equal(movePhotoTo(before, 0, 5), before)
})

test("새로 넣은 사진들의 카메라가 전부 확대로 이어지지 않음", () => {
  const out = alignScenesToPhotos({ ...v, scenes: [] }, [], ids("1", "2", "3", "4", "5"))
  out.scenes.forEach((s, i) => assert.ok(i === 0 || s.motion !== out.scenes[i - 1]!.motion))
})
