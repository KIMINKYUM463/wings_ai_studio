import test from "node:test"
import assert from "node:assert/strict"
import { equalSceneTimes, pickSevenCuts, type TravelPhotoRole } from "../../lib/travel-shorts/types.ts"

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
  assert.deepEqual(t, [[0, 5], [5, 10], [10, 15], [15, 20]])
  const short = equalSceneTimes(7, 12, 2.3)
  assert.equal(short.length, 7)
  assert.ok(Math.abs(short[6]![1] - 7 * 2.3) < 1e-9)
})
