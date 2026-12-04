import test from "node:test"
import assert from "node:assert/strict"
import { EMPTY_TRAVEL_INFO, STAY_PROOF_PATTERN, TRAVEL_HOOK_ANGLES, mergeImportedInfo, recommendHookAngles } from "../../lib/travel-shorts/types.ts"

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

test("링크를 불러와도 지도에서 고른 이름·지역·반응 기록은 남는다", () => {
  const picked = { ...EMPTY_TRAVEL_INFO, placeName: "소노캄 경주", region: "경북 경주시", highlights: proofLine }
  const merged = mergeImportedInfo(picked, { placeName: "다른 표기", region: "경상", highlights: "평점 4.1", priceText: "1박 20만원" })
  assert.equal(merged.placeName, "소노캄 경주")
  assert.equal(merged.region, "경북 경주시")
  assert.equal(merged.highlights, `${proofLine}\n평점 4.1`)
  assert.equal(merged.priceText, "1박 20만원")
  assert.equal(mergeImportedInfo({ ...EMPTY_TRAVEL_INFO, placeName: "옛 이름" }, { placeName: "새 이름" }).placeName, "새 이름")
})
