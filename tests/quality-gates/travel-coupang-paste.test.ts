import assert from "node:assert/strict"
import test from "node:test"
import { parseCoupangTravelHtml } from "../../lib/travel-shorts/coupang-travel.ts"

const url = "https://trip.coupang.com/tp/products/123"
const page = (id: string) =>
  `<html><link rel="canonical" href="https://trip.coupang.com/tp/products/${id}"><script type="application/json" id="travel-detail-product-data">${JSON.stringify({
    product: { productName: "바다 호텔 (구 산호텔)", location: { address: "서울 중구 명동" }, imageGroups: [{ type: "all", images: [{ originImagePath: "//image.coupangcdn.com/a.jpg" }] }] },
  })}</script></html>`

test("a pasted Coupang page gives the stay and its photos", () => {
  const got = parseCoupangTravelHtml(page("123"), url)
  assert.equal(got.placeName, "바다 호텔")
  assert.equal(got.region, "서울")
  assert.equal(got.photos[0]!.url, "https://image.coupangcdn.com/a.jpg")
})

test("another stay or copied plain text is refused", () => {
  assert.throws(() => parseCoupangTravelHtml(page("999"), url), /다른 페이지/)
  assert.throws(() => parseCoupangTravelHtml("123 바다 호텔 1박", url), /숙소/)
})
