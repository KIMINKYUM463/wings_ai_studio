import test from "node:test"
import assert from "node:assert/strict"
import { STAY_PROOF_PATTERN, TRAVEL_HOOK_ANGLES, recommendHookAngles } from "../../lib/travel-shorts/types.ts"

const proofLine = "다른 채널 릴스 12개 · 누적 조회수 120.5만회 · 댓글 3,400개"

test("지도에서 고른 숙소의 반응 기록을 알아본다", () => {
  assert.ok(STAY_PROOF_PATTERN.test(`조식 포함\n${proofLine}`))
  assert.ok(!STAY_PROOF_PATTERN.test("조식 포함\n오션뷰"))
})

test("반응 기록·가격이 있으면 증명형·가격형을 먼저 고른다", () => {
  assert.deepEqual(recommendHookAngles({ highlights: proofLine, priceText: "1박 8만원", hideName: false }), [
    "proof",
    "price",
    "twist",
  ])
  assert.deepEqual(recommendHookAngles({ highlights: "", priceText: "", hideName: true }), ["curiosity", "condition", "secret"])
})

test("훅 id 는 겹치지 않는다", () => {
  const ids = TRAVEL_HOOK_ANGLES.map((a) => a.id)
  assert.equal(new Set(ids).size, ids.length)
})
