import assert from "node:assert/strict"
import test from "node:test"
import { parseCoverIdeas } from "../../lib/travel-shorts/cover-ideas.ts"

const raw = {
  ideas: [
    { kind: "의심", lines: ["수영장이", "끝이 없다고..?"] },
    { kind: "의심", lines: ["수영장이", "끝이 없다고..?"] },
    { kind: "가격", lines: ["바다 앞인데", "1박 8만원대?!"] },
    { kind: "반전", lines: ["한 줄만"] },
    { kind: "장면", lines: ["별빛 풀빌라에서", "바다 수영"] },
    { kind: "장면", lines: ["공백 빼고 열네 글자를 훌쩍 넘는 긴 줄", "바다"] },
  ],
}

test("썸네일 문구: 중복·한 줄·긴 줄·숙소 이름은 버린다", () => {
  const out = parseCoverIdeas(raw, { hasPrice: true, placeName: "별빛 풀빌라" })
  assert.deepEqual(out.map((i) => i.lines[0]), ["수영장이", "바다 앞인데"])
})

test("가격을 안 넣었으면 가격 문구는 버린다", () => {
  const out = parseCoverIdeas(raw, { hasPrice: false, placeName: "" })
  assert.ok(!out.some((i) => i.lines.join().includes("만원")))
  assert.deepEqual(parseCoverIdeas({}, { hasPrice: true, placeName: "" }), [])
})
