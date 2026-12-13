import assert from "node:assert/strict"
import test from "node:test"
import { parsePhotoPicks, spreadIndexes } from "../../lib/travel-shorts/photo-pick.ts"

test("사진 고르기: AI 번호를 쓰고, 틀린 번호·모자란 수는 고르게 채움", () => {
  assert.deepEqual(spreadIndexes(86, 4), [0, 21, 43, 64])
  assert.deepEqual(spreadIndexes(3, 10), [0, 1, 2])
  assert.deepEqual(parsePhotoPicks({ picks: [41, "49", 41, 999, 0, 1.5] }, 86, 4), [40, 48, 0, 21])
  assert.deepEqual(parsePhotoPicks("깨짐", 12, 3), [0, 4, 8])
})
