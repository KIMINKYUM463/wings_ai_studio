import assert from "node:assert/strict"
import test from "node:test"
import { captionStarts, speechText } from "../../lib/travel-shorts/caption-sync.ts"
import { DEFAULT_SWITCH_SEC, motifOf, sceneSwitch, switchSec } from "../../lib/travel-shorts/fx.ts"
import { timeAfterTrim } from "../../lib/travel-shorts/may/audio-trim.ts"
import { readCaptionStyle } from "../../lib/travel-shorts/types.ts"

const RATE = 16000
/** [길이(초), 소리 있음] 을 이어 붙인 파형 */
const wave = (...parts: Array<[number, boolean]>) =>
  Float32Array.from(parts.flatMap(([sec, on]) => Array.from({ length: Math.round(sec * RATE) }, (_, i) => (on ? 0.4 * Math.sin(i * 0.3) : 0))))

test("자막 시각: 쉼표에서 쉰 뒤 말이 다시 시작되는 곳을 정확히 찾음", () => {
  const chunks = ["로비랑 조식 뷔페도", "깔끔하고", "방도 넓어요"]
  assert.equal(speechText(chunks), "로비랑 조식 뷔페도, 깔끔하고, 방도 넓어요")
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
  assert.equal(sceneSwitch("off", 3), null)
  assert.equal(motifOf("겨울에도 따뜻한 온천수")?.air, "steam")
  assert.equal(motifOf("로비랑 조식 뷔페도")?.icon, "meal")
  assert.equal(motifOf("특별한 하루"), undefined)
  assert.deepEqual([readCaptionStyle({ fx: "soft", fxTurn: 2 }).fx, readCaptionStyle({ fx: "x", fxTurn: -1 }).fxTurn], ["soft", undefined])
})

test("전환 시간: 고른 값이 먼저, 짧은 장면은 절반까지, 서버는 범위 밖 값을 자름", () => {
  assert.equal(switchSec("soft", 4), DEFAULT_SWITCH_SEC.soft)
  assert.equal(switchSec("cinema", 4, 1.2), 1.2)
  assert.equal(switchSec("lively", 2, 1.5), 1)
  assert.equal(readCaptionStyle({ switchSec: 9 }).switchSec, 1.5)
  assert.equal("switchSec" in readCaptionStyle({ switchSec: "1" }), false)
  for (let i = 1; i < 6; i += 1) assert.equal(sceneSwitch("soft", i), "fade")
})
