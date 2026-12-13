import assert from "node:assert/strict"
import test from "node:test"
import { dayToNight, endAtNight, keywordSpan, localSeasonNote, photoLabel, seasonNote } from "../../lib/travel-shorts/caption-marks.ts"

const word = (row: string) => {
  const s = keywordSpan(row)
  return s && row.slice(...s)
}

test("핵심 단어는 조사 빼고 통째로, 한 줄에 하나만", () => {
  assert.equal(word("여름엔 미끄럼틀 수영장까지"), "미끄럼틀")
  assert.equal(word("야외 수영장 시설도"), "야외 수영장")
  assert.equal(word("객실마다 개별 바비큐장에"), "개별 바비큐장")
  assert.equal(word("불멍은 사계절"), "불멍")
  assert.equal(word("스파게티 한 그릇"), null)
  assert.equal(word("The rooftop pool"), null)
})

test("시즌 안내는 숙소 정보에 적힌 시설 장면에만", () => {
  assert.equal(seasonNote("수영장은 여름 시즌에만 운영\n조식 포함", "야외 수영장에서 물놀이"), "여름 시즌 운영")
  assert.equal(seasonNote("야외 수영장 (여름)", "미끄럼틀 수영장"), "여름 시즌 운영")
  assert.equal(seasonNote("야외 수영장 6월~9월 운영", "야외 수영장"), "6~9월 운영")
  assert.equal(seasonNote("수영장은 여름 시즌에만 운영", "창밖 바다 뷰"), undefined)
  assert.equal(seasonNote("야외 수영장은 여름에만 운영", "사계절 온수풀"), undefined)
  assert.equal(seasonNote("사계절 운영하는 온수풀", "온수풀"), undefined)
  assert.equal(seasonNote("후기 요약: 여름에 수영장 이용했는데 좋았어요", "야외 수영장"), undefined)
  assert.equal(seasonNote("겨울 여행하기 좋은 온천 스파", "노천탕 스파"), undefined)
})

test("외국어 안내에는 한국어가 남지 않음", () => {
  assert.equal(localSeasonNote("여름 시즌 운영", "en"), "Summer only")
  assert.equal(localSeasonNote("6~9월 운영", "ja"), "季節限定")
  assert.equal(localSeasonNote("2025년 리모델링", "en"), undefined)
})

test("밤 장면 뒤 마무리 말은 밤 사진 그대로", () => {
  const time = (id: string) => (id === "n" ? "night" : "day") as "night" | "day"
  const s = (photoId: string, line: string) => ({ photoId, line, motion: "rise" as const })
  const joined = endAtNight([s("a", "낮"), s("n", "야경 보기 좋으니까"), s("b", "꼭 가 보세요.")], time)
  assert.deepEqual(joined.map((x) => x.line), ["낮", "야경 보기 좋으니까 꼭 가 보세요."])
  assert.equal(endAtNight([s("n", "야경"), s("b", "수영장도 가 보세요.")], time).length, 2)
  assert.equal(endAtNight([s("a", "낮"), s("b", "가 보세요.")], time).length, 2)
})

test("첫 사진은 그대로, 나머지는 낮 → 노을 → 밤", () => {
  const p = (id: string, time?: "day" | "sunset" | "night") => ({ id, time })
  const out = dayToNight([p("hook", "night"), p("a", "night"), p("b"), p("c", "sunset"), p("d", "day")])
  assert.equal(out.map((x) => x.id).join(" "), "hook b d c a")
  assert.equal(photoLabel({ note: "정원", time: "night" }), "정원 (밤)")
})
