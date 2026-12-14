import assert from "node:assert/strict"
import test from "node:test"
import { calmScript } from "../../lib/travel-shorts/scene-edit.ts"
import { travelScriptKey, voicedLines, type TravelAudio, type TravelScriptVariant } from "../../lib/travel-shorts/types.ts"

const script = (...lines: string[]) =>
  ({ angle: "secret", headline: ["", ""], scenes: lines.map((line, i) => ({ photoId: `p${i}`, line, motion: "push-in" })) }) as unknown as TravelScriptVariant

test("장면별 목소리: 어느 장면 글이 바뀌었는지 알고, 순서가 바뀌면 전체를 다시 만들게 함", () => {
  const v = script("안개 속에서", "온천을 즐겨요", "노을도 보여요")
  const audio = { blob: new Blob(), sceneTimes: [[0, 1], [1, 2], [2, 3]], durationSec: 3, scriptKey: travelScriptKey(v) } as TravelAudio
  const edited = { ...v, scenes: v.scenes.map((s, i) => (i === 1 ? { ...s, line: "수영도 해요" } : s)) }
  assert.deepEqual(voicedLines(audio, edited), ["안개 속에서", "온천을 즐겨요", "노을도 보여요"])
  assert.equal(voicedLines(audio, { ...v, scenes: [...v.scenes].reverse() }), null)
})

test("목소리 만들기 전에 아주 짧은 장면은 합치고 말은 빠뜨리지 않음", () => {
  const v = script("짧은", "말이에요.", "이 정도면 혼자서도 두 초는 넘게 읽는 긴 문장이에요.", "마지막도 충분히 길게 읽는 문장이라서 합치지 않고 그대로 남아요.")
  const calm = calmScript(v)
  assert.equal(calm.scenes.length, 3)
  assert.equal(calm.scenes.map((s) => s.line).join(" "), v.scenes.map((s) => s.line).join(" "))
})
