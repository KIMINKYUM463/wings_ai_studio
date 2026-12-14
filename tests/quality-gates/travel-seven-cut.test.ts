import test from "node:test"
import assert from "node:assert/strict"
import { captionChunkTimes, equalSceneTimes, pickSevenCuts, splitCaption, type TravelPhotoRole } from "../../lib/travel-shorts/types.ts"

const photo = (id: string, role: TravelPhotoRole) => ({ id, role })

test("7장 공식: 물놀이 2컷으로 시작해 공간·객실 뒤 남은 물놀이로 끝난다", () => {
  const photos = [
    photo("r1", "room"), photo("r2", "room"), photo("r3", "room"),
    photo("w1", "water"), photo("w2", "water"), photo("w3", "water"), photo("w4", "water"),
    photo("u1", "unique"), photo("u2", "unique"), photo("f1", "food"),
  ]
  const hook = new Map([["w1", 6], ["w2", 9], ["w3", 8], ["w4", 3], ["r3", 9]])
  const ids = pickSevenCuts(photos, hook).map((p) => p.id)
  assert.equal(ids.length, 7)
  assert.deepEqual(ids, ["w2", "w3", "u1", "u2", "r3", "r1", "w1"])
})

test("물놀이가 없으면 시선 강탈 사진으로, 칸이 모자라면 남은 사진으로 채운다", () => {
  const photos = [photo("h1", "hero"), photo("r1", "room"), photo("f1", "food"), photo("a1", "around"), photo("f2", "food")]
  const ids = pickSevenCuts(photos, new Map([["f2", 9]])).map((p) => p.id)
  assert.equal(ids[0], "h1")
  assert.equal(ids.length, 5)
  assert.equal(new Set(ids).size, 5)
})

test("배경음만 모드: 장면을 목표 길이에 고르게 나누고 너무 짧게는 안 자름", () => {
  const t = equalSceneTimes(4, 20, 2.3)
  assert.ok(Math.abs(t[3]![1] - 20) < 1e-9)
  assert.ok(t[0]![1] - t[0]![0] < t[1]![1] - t[1]![0], "첫 장면(훅)이 더 짧음")
  assert.ok(t[3]![1] - t[3]![0] > t[1]![1] - t[1]![0], "마지막 장면이 더 김")
  const seven = equalSceneTimes(7, 20, 2.3)
  assert.ok(Math.abs(seven[6]![1] - 20) < 1e-9)
  const short = equalSceneTimes(7, 12, 2.3)
  assert.equal(short.length, 7)
  assert.ok(Math.abs(short[6]![1] - 7 * 2.3) < 1e-9)
})

test("말자막: 길면 어절로 나누고 짧은 조각은 붙이되 항상 한 줄", () => {
  assert.deepEqual(splitCaption("비행기 표 끊기 전에\n여기를 먼저 보세요"), ["비행기 표 끊기 전에", "여기를 먼저 보세요"])
  const long = splitCaption("따뜻한 물에 몸 담그고\n피로를 녹여보세요\n방 다 차기 전에\n저장해 두세요")
  assert.deepEqual(long, ["따뜻한 물에 몸 담그고", "피로를 녹여보세요", "방 다 차기 전에", "저장해 두세요"])
  assert.deepEqual(splitCaption("로비랑 조식 뷔페도 깔끔하고"), ["로비랑 조식 뷔페도 깔끔하고"])
  assert.ok(splitCaption("바다와 하늘이 한눈에 들어오는 인피니티풀에서 하루 종일 놀아요").every((c) => c.replace(/\s/g, "").length <= 14))
  assert.deepEqual(splitCaption("와\n여기 국내라고요?"), ["와 여기 국내라고요?"])
})

test("말자막 시간: 장면 안에 꽉 차고, 마지막 조각은 최소 시간 보장, 모자라면 짧게", () => {
  const t = captionChunkTimes(["가나다라마바사", "아자차카"], 3, { minSec: 0.8, lastMinSec: 1.6 })
  assert.equal(t.length, 2)
  assert.equal(t[0]!.start, 0)
  assert.equal(t[1]!.end, 3)
  assert.ok(t[1]!.end - t[1]!.start >= 1.6 - 1e-9)
  assert.ok(Math.abs(t[0]!.end - t[1]!.start) < 1e-9)
  const tight = captionChunkTimes(["하나", "둘둘", "셋셋"], 1.5, { minSec: 0.8 })
  assert.equal(tight.length, 3)
  assert.equal(tight[tight.length - 1]!.end, 1.5)
  // 마지막(행동 유도) 조각은 앞 조각과 한 줄로 섞이지 않음
  const cta = captionChunkTimes(["창밖이 전부 바다", "이게 국내 숙소라고?", "댓글 남기면 DM 드려요"], 2.86, { minSec: 0.8, lastMinSec: 1.6 })
  assert.equal(cta[cta.length - 1]!.text, "댓글 남기면 DM 드려요")
  assert.ok(cta.every((c) => !c.text.includes("\n") && c.end > c.start))
  // 짧은 앞 조각도 최소 시간은 지킴
  const min = captionChunkTimes(["가나다", "가나다라마바사아자차카타파하"], 2.86, { minSec: 0.8 })
  assert.ok(min[0]!.end - min[0]!.start >= 0.8 - 1e-9)
})

test("검수 고칠 점 버튼 → 영어 지시", async () => {
  const { travelFixText } = await import("../../lib/travel-shorts/review-fixes.ts")
  assert.match(travelFixText(["steady", "no-people"]), /steady.*No people/)
  assert.equal(travelFixText([]), "")
})
