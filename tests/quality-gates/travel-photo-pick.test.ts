import assert from "node:assert/strict"
import test from "node:test"
import { dropSkipped, largePhotoUrl, mergePhotoNote, parsePhotoPicks, spreadIndexes } from "../../lib/travel-shorts/photo-pick.ts"

test("사진 고르기: AI 번호를 쓰고, 틀린 번호·모자란 수는 고르게 채움", () => {
  assert.deepEqual(spreadIndexes(86, 4), [0, 21, 43, 64])
  assert.deepEqual(spreadIndexes(3, 10), [0, 1, 2])
  assert.deepEqual(parsePhotoPicks({ picks: [41, "49", 41, 999, 0, 1.5] }, 86, 4), [40, 48, 0, 21])
  assert.deepEqual(parsePhotoPicks("깨짐", 12, 3), [0, 4, 8])
})

test("사진 고르기: AI 가 쓰지 말라는 사진은 모자라도 채우지 않음", () => {
  assert.deepEqual(parsePhotoPicks({ picks: [3, 1], bad: [1, 2] }, 5, 4), [2, 3, 4])
})

test("AI 분류: 글씨·얼굴 사진을 빼되 최소 장수는 남기고, 직접 올린 영상은 안 뺌", () => {
  const photos = ["a", "b", "c", "d"].map((id) => ({ id, ...(id === "d" ? { video: 1 } : {}) }))
  const skip = new Map([["a", "dull"], ["b", "text"], ["c", ""], ["d", "face"]])
  const ids = (min: number) => dropSkipped(photos, skip, min).map((p) => p.id)
  assert.deepEqual(ids(1), ["c", "d"])
  assert.deepEqual(ids(3), ["a", "c", "d"])
  assert.deepEqual(ids(5), ["a", "b", "c", "d"])
})

test("사진 가져오기: 1000px 사진은 큰 원본 주소로, 모르는 주소는 그대로", () => {
  const base = "https://i.travelapi.com/lodging/116000000/115980000/115977400/115977366/8dd3ae08"
  const big = `${base}.jpg?impolicy=resizecrop&rw=3000&ra=fit`
  assert.equal(largePhotoUrl(`${base}_z.jpg?width=1724`), big)
  assert.equal(largePhotoUrl(`${base}.jpg`), big)
  const other = "https://dry7pvlp22cox.cloudfront.net/mrt-images-prod/2026/a_z.jpg?width=1724"
  assert.equal(largePhotoUrl(other), other)
  const stay = "/image/travelConnect/hotel/C1/a.jpg"
  assert.equal(largePhotoUrl(`https://image.coupangcdn.com/image/resized_image/thumbnails/remote/1180x2360q60crop1180x630${stay}`), `https://image.coupangcdn.com${stay}`)
  assert.equal(largePhotoUrl("https://thumbnail.coupangcdn.com/thumbnails/remote/1200x1200ex/image/travelSeller/b.png"), "https://image.coupangcdn.com/image/travelSeller/b.png")
  const review = "https://image.coupangcdn.com/image/reviews/c.jpg"
  assert.equal(largePhotoUrl(review), review)
})

test("re-reading a photo replaces the AI note and keeps the stay's own fact", () => {
  assert.equal(mergePhotoNote({ id: "cp-1", note: "디럭스 트윈 · 침대 두 개" }, "창가 침실"), "디럭스 트윈 · 창가 침실")
  assert.equal(mergePhotoNote({ id: "cp-2", note: "대표 사진 · 로비 · 넓은 로비" }, "통창 로비"), "통창 로비")
  assert.equal(mergePhotoNote({ id: "ph-3", note: "예전 설명" }, "새 설명"), "새 설명")
  assert.equal(mergePhotoNote({ id: "cp-4", note: "디럭스" }, ""), "디럭스")
})
