import assert from "node:assert/strict"
import test from "node:test"
import { alignScenesToPhotos, swapScenePhotos } from "../../lib/travel-shorts/scene-edit.ts"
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

test("사진 단계: 두 장 자리를 바꾸면 그림만 바뀌고 문장은 제자리", () => {
  const out = swapScenePhotos(v, "a", "c")
  assert.deepEqual(out.scenes.map((s) => [s.photoId, s.line]), [["a", "동남아 같은데"], ["c", "우리나라예요."], ["b", "꼭 가 보세요."]])
})
