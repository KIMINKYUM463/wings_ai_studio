import assert from "node:assert/strict"
import test from "node:test"
import { captionStarts, endsSentence, noPeriods, speechText } from "../../lib/travel-shorts/caption-sync.ts"
import { motifOf, sceneSwitch } from "../../lib/travel-shorts/fx.ts"
import { timeAfterTrim } from "../../lib/travel-shorts/may/audio-trim.ts"
import { readCaptionStyle } from "../../lib/travel-shorts/types.ts"

const RATE = 16000
/** [길이(초), 소리 있음] 을 이어 붙인 파형 */
const wave = (...parts: Array<[number, boolean]>) =>
  Float32Array.from(parts.flatMap(([sec, on]) => Array.from({ length: Math.round(sec * RATE) }, (_, i) => (on ? 0.4 * Math.sin(i * 0.3) : 0))))

test("자막 시각: 쉼표에서 쉰 뒤 말이 다시 시작되는 곳을 정확히 찾음", () => {
  const chunks = ["로비랑 조식 뷔페도", "깔끔하고", "방도 넓어요"]
  assert.equal(speechText(chunks), "로비랑 조식 뷔페도, 깔끔하고, 방도 넓어요.")
  // 0.1초짜리 틈은 자음 사이의 틈이라 무시
  const s = wave([0.2, false], [0.6, true], [0.1, false], [0.5, true], [0.3, false], [0.6, true], [0.25, false], [0.7, true], [0.3, false])
  const got = captionStarts(s, RATE, chunks)!
  assert.equal(got.length, 2)
  assert.ok(Math.abs(got[0]! - 1.7) < 0.02 && Math.abs(got[1]! - 2.55) < 0.02, String(got))
  assert.equal(captionStarts(wave([2, true]), RATE, chunks), null, "쉬지 않으면 추측하지 않음")
  assert.deepEqual(captionStarts(s, RATE, ["한 줄"]), [])
})

test("무음을 자른 만큼 자막 시각도 당겨짐", () => {
  const ranges = [{ start: 0.2, end: 1 }, { start: 1.5, end: 3 }]
  assert.ok(Math.abs(timeAfterTrim(ranges, 1.7) - 1) < 1e-9)
  assert.ok(Math.abs(timeAfterTrim(ranges, 0.1)) < 1e-9)
  assert.equal(timeAfterTrim(null, 1.7), 1.7)
})

test("화면 효과: 이웃한 전환은 서로 다르고, 말에 맞는 그림이 나옴", () => {
  for (const turn of [0, 1, 5]) for (let i = 2; i < 12; i += 1) assert.notEqual(sceneSwitch("lively", i, turn), sceneSwitch("lively", i - 1, turn))
  for (let i = 1; i < 12; i += 1) assert.deepEqual([sceneSwitch("soft", i), sceneSwitch("one", i, 3, "push")], ["cut", "push"])
  for (let turn = 0; turn < 300; turn += 1) {
    const all = Array.from({ length: 21 }, (_, i) => sceneSwitch("random", i + 1, turn))
    for (let i = 1; i < all.length; i += 1) assert.notEqual(all[i], all[i - 1], `${turn}번 조합 ${i}`)
    assert.equal(new Set(all.slice(0, 5)).size, 5)
  }
  assert.equal(sceneSwitch("off", 3), null)
  assert.equal(sceneSwitch("reels" as never, 3), "cut")
  // 고급스럽게는 어지럽지 않게 겹치기만
  for (let i = 1; i < 9; i += 1) assert.equal(sceneSwitch("cinema", i, i), "glide")
  assert.equal(motifOf("겨울에도 따뜻한 온천수")?.air, "steam")
  assert.equal(motifOf("로비랑 조식 뷔페도")?.icon, "meal")
  assert.equal(motifOf("특별한 하루"), undefined)
  assert.deepEqual([readCaptionStyle({ fx: "one", fxKind: "iris" }).fxKind, readCaptionStyle({ fxKind: "pillar" }).fxKind], ["iris", undefined])
  assert.deepEqual([readCaptionStyle({ fx: "soft", fxTurn: 2 }).fx, readCaptionStyle({ fx: "x", fxTurn: -1 }).fxTurn], ["soft", undefined])
})

test("쉼을 못 찾으면 글자 수로 나눈 시각을 씀 (다시 읽히지 않게)", async () => {
  const { guessStarts } = await import("../../lib/travel-shorts/caption-sync.ts")
  assert.deepEqual(guessStarts(6, ["가나", "가나다라", "가나다라마바"]), [1, 3])
  assert.deepEqual(guessStarts(3, ["하나"]), [])
})

test("대본에는 온점이 없고, 읽을 때만 문장 끝을 살림", () => {
  assert.equal(noPeriods("비싼 해외 휴양지 갈 필요 없어요."), "비싼 해외 휴양지 갈 필요 없어요")
  assert.equal(noPeriods("바다가 보여요. 방도 넓어요.\n저장해 두세요."), "바다가 보여요\n방도 넓어요\n저장해 두세요")
  assert.equal(noPeriods("역에서 4.5km 거리예요."), "역에서 4.5km 거리예요")
  assert.equal(noPeriods("여기 국내라고요? 음... 진짜예요!"), "여기 국내라고요? 음 진짜예요!")
  assert.equal(noPeriods("The pool is open."), "The pool is open.")
  assert.equal(speechText(["바다가 보여요", "방도 넓고", "조식도 나와요"]), "바다가 보여요. 방도 넓고, 조식도 나와요.")
  assert.ok(endsSentence("쉬기 좋아요") && !endsSentence("갈 필요") && !endsSentence("방도 넓고"))
})
