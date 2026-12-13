import assert from "node:assert/strict"
import test from "node:test"
import { parseStayPage } from "../../lib/travel-shorts/stay-page.ts"

const data = {
  props: { q: [{ staticArea: { metaInfo: { region: { metaCityName: "남해" } }, header: { images: ["https://a/1.jpg", "https://a/2.jpg", 3] } } }], aiReview: { representReviewComment: "온천이 \"최고\"였어요" } },
}
const html = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script><h2>편의 시설</h2><style>.a{}</style><p>더보기</p><p>무료 WiFi</p><p>야외 수영장</p><p>사우나(요금 별도)</p><h2>객실 선택</h2>`

test("마이리얼트립 페이지에서 사진·지역·시설·후기 요약을 읽는다", () => {
  assert.deepEqual(parseStayPage(html), {
    photos: ["https://a/1.jpg", "https://a/2.jpg"],
    city: "남해",
    facilities: ["야외 수영장", "사우나 (유료)"],
    review: '온천이 "최고"였어요',
  })
})

test("모양이 다른 페이지는 빈 값", () => {
  assert.deepEqual(parseStayPage('<script id="__NEXT_DATA__">{깨짐</script>').photos, [])
})
