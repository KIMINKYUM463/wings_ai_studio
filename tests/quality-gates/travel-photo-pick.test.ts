import assert from "node:assert/strict"
import test from "node:test"
import { largePhotoUrl, parsePhotoPicks, spreadIndexes } from "../../lib/travel-shorts/photo-pick.ts"

test("사진 고르기: AI 번호를 쓰고, 틀린 번호·모자란 수는 고르게 채움", () => {
  assert.deepEqual(spreadIndexes(86, 4), [0, 21, 43, 64])
  assert.deepEqual(spreadIndexes(3, 10), [0, 1, 2])
  assert.deepEqual(parsePhotoPicks({ picks: [41, "49", 41, 999, 0, 1.5] }, 86, 4), [40, 48, 0, 21])
  assert.deepEqual(parsePhotoPicks("깨짐", 12, 3), [0, 4, 8])
})

test("사진 가져오기: 1000px 사진은 큰 원본 주소로, 모르는 주소는 그대로", () => {
  const base = "https://i.travelapi.com/lodging/116000000/115980000/115977400/115977366/8dd3ae08"
  const big = `${base}.jpg?impolicy=resizecrop&rw=3000&ra=fit`
  assert.equal(largePhotoUrl(`${base}_z.jpg?width=1724`), big)
  assert.equal(largePhotoUrl(`${base}.jpg`), big)
  const other = "https://dry7pvlp22cox.cloudfront.net/mrt-images-prod/2026/a_z.jpg?width=1724"
  assert.equal(largePhotoUrl(other), other)
})
