import assert from "node:assert/strict"
import test from "node:test"
import { infoFromStay, stayConcept } from "../../lib/travel-shorts/stay-map.ts"
import { EMPTY_TRAVEL_INFO } from "../../lib/travel-shorts/types.ts"

const of = (type: string, name: string, label = "") => stayConcept({ type, name, topReel: { url: "", views: 0, label } })

test("stay concept comes from type first, then name and reel label", () => {
  assert.equal(of("온천·료칸", "바다 글램핑 온천"), "onsen")
  assert.equal(of("여행상품", "서해금빛열차 온돌 기차여행"), "train")
  assert.equal(of("기타", "피치비치", "핑크 수영장"), "pool")
  assert.equal(of("호텔·리조트", "쏠비치 진도"), "sea")
  assert.equal(of("호텔·리조트", "엘도라도리조트"), "hotel")
  assert.equal(of("여행상품", "시티 1일 버스 투어"), "trip")
  assert.equal(of("풀빌라·펜션", "영월 수월산방"), "villa")
})

test("switching stays drops the previous stay's record, price and link", () => {
  const stay = (name: string, views: number) => ({ name, region: "전남 진도군", province: "전남", type: "호텔·리조트", channels: 1, reels: 5, views, comments: 10, latest: "2026-11-01", topReel: { url: "", views, label: "" } })
  const typed = { ...EMPTY_TRAVEL_INFO, highlights: "조식 포함" }
  const first = { ...typed, ...infoFromStay(stay("가", 8_510_000), typed), priceText: "1박 7만원", bookingUrl: "https://a" }
  assert.match(first.highlights, /^조식 포함\n.*851만회/)
  const second = { ...first, ...infoFromStay(stay("나", 150_000), first) }
  assert.doesNotMatch(second.highlights, /851만|조식/)
  assert.deepEqual([second.placeName, second.priceText, second.bookingUrl], ["나", "", ""])
  assert.equal(infoFromStay(stay("나", 150_000), second).highlights, second.highlights)
})

test("쿠팡 사진은 묶음에 몇 장이 있든 빠짐없이, 겹치지 않게 가져온다", async () => {
  const { pickPhotos } = await import("../../lib/travel-shorts/coupang-travel.ts")
  const images = Array.from({ length: 23 }, (_, i) => ({ originImagePath: `a/${i}.jpg`, description: "대표 사진" }))
  const photos = pickPhotos([
    { type: "all", name: "전체", images },
    { type: "view", name: "내외관/전경", images },
  ])
  assert.equal(photos.length, 23)
  assert.equal(new Set(photos.map((p) => p.url)).size, 23)
})

test("자르는 구간은 사진 밖으로 나가지 않고, 세로 사진은 자르지 않는다", async () => {
  const { cropWindow } = await import("../../lib/travel-shorts/photo-pick.ts")
  const wide = 16 / 9
  assert.deepEqual(cropWindow(wide, 0).left, 0)
  const right = cropWindow(wide, 1)
  assert.ok(Math.abs(right.left + right.width - 1) < 1e-9)
  assert.deepEqual(cropWindow(9 / 16, 0.9), { width: 1, left: 0 })
})
