import assert from "node:assert/strict"
import test from "node:test"
import { parseCoupangTravelHtml } from "../../lib/travel-shorts/coupang-travel.ts"
import { findPhotoBoxes } from "../../lib/travel-shorts/detail-cut.ts"

test("only the photo is cut out of a long detail image", () => {
  const W = 270, H = 700
  const px = new Uint8ClampedArray(W * H * 4).fill(255)
  const put = (x: number, y: number, r: number, g: number, b: number) => px.set([r, g, b, 255], (y * W + x) * 4)
  // 글자 줄: 바탕이 많이 보임
  for (let y = 20; y < 180; y++) for (let x = 30; x < 240; x += 4) put(x, y, 0, 0, 0)
  // 사진
  for (let y = 220; y < 370; y++) for (let x = 20; x < 250; x++) put(x, y, (x * 7 + y) % 200, (y * 5) % 200, (x + y * 3) % 200)
  // 제목 배너: 가로로 긴 띠
  for (let y = 400; y < 480; y++) for (let x = 0; x < W; x++) put(x, y, (x * 7) % 200, (y * 5) % 200, (x + y) % 200)
  // 단색 상자
  for (let y = 520; y < 670; y++) for (let x = 20; x < 250; x++) put(x, y, 20, 90, 200)
  const boxes = findPhotoBoxes(px, W, H)
  assert.equal(boxes.length, 1)
  const [b] = boxes
  assert.ok(b!.x >= 20 && b!.x <= 26 && b!.y >= 220 && b!.y <= 226 && b!.x + b!.w <= 250 && b!.y + b!.h <= 370 && b!.w > 215 && b!.h > 138)
})

test("detail page images come only from Coupang and only once", () => {
  const img = (u: string) => `<img src="${u}">`
  const content = img("//image15.coupangcdn.com/a.jpg") + img("//image15.coupangcdn.com/a.jpg") + img("https://evil.example/b.jpg") + img("https://image7.coupangcdn.com/c.png")
  const page = (product: object) => `<script id="travel-detail-product-data">${JSON.stringify({ product: { productName: "123", ...product } })}</script>`
  const url = "https://trip.coupang.com/tp/products/123"
  assert.deepEqual(parseCoupangTravelHtml(page({ content: { content } }), url).detailImages, ["https://image15.coupangcdn.com/a.jpg", "https://image7.coupangcdn.com/c.png"])
  assert.deepEqual(parseCoupangTravelHtml(page({}), url).detailImages, [])
  const representativeVendorItem = { price: { salePrice: 33000 } }
  assert.equal(parseCoupangTravelHtml(page({ productType: "TICKET", representativeVendorItem }), url).priceText, "33,000원~")
  assert.equal(parseCoupangTravelHtml(page({ productType: "ACCOMMODATION", representativeVendorItem }), url).priceText, "1박 33,000원~")
})
