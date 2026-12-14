import assert from "node:assert/strict"
import test from "node:test"
import { readCaptionStyle } from "../../lib/travel-shorts/types.ts"

test("서버 렌더가 사용자가 고른 글꼴·자막 크기·위치·색을 지킨다", () => {
  const picked = { font: "gmarket", captionScale: 1.2, captionY: 0.6, captionStroke: 0, captionColor: "#ffe14d" }
  assert.deepEqual(readCaptionStyle(picked), picked)
})

test("이상한 값은 버리거나 범위 안으로 맞춘다", () => {
  const s = readCaptionStyle({ font: "../x", captionScale: 99, captionY: -1, captionColor: "red" })
  assert.deepEqual([s.font, s.captionScale, s.captionY, s.captionColor], [undefined, 1.5, 0.25, undefined])
  assert.equal(readCaptionStyle(undefined).font, undefined)
})
