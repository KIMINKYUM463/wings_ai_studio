import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import test from "node:test"
import { STORY_SHOPPING_SFX_CATALOG } from "../../lib/story-shopping-sfx-catalog.ts"
import { NO_SFX, SFX_PRESETS, isLibrarySfx, librarySfxClip, presetSfx, travelSfxPlan } from "../../lib/travel-shorts/sfx-plan.ts"
import { splitByChars, voiceGroups } from "../../lib/travel-shorts/voice-groups.ts"

test("효과음: 썰쇼핑숏폼 파일이 모두 있고 쓸 구간·크기가 정상", () => {
  assert.equal(STORY_SHOPPING_SFX_CATALOG.length, 304)
  for (const s of STORY_SHOPPING_SFX_CATALOG) {
    const clip = librarySfxClip(s.id)!
    assert.ok(existsSync(`public${s.src}`), s.src)
    assert.ok(clip.dur > 0 && clip.dur <= 4 && clip.gain > 0 && clip.gain < 21, JSON.stringify([s.id, clip]))
  }
})

test("효과음: 고른 것은 장면 시작에, 없음은 빠지고, 안 고르면 자동", () => {
  const timeline = { scenes: [[0, 2], [2, 4], [4, 4.5], [4.5, 7]] as Array<[number, number]> }
  const plan = travelSfxPlan(timeline, [{ sfx: "none" }, { sfx: "042" }, {}, {}])
  assert.deepEqual(plan.map((c) => [c.src.split("/").pop(), +c.at.toFixed(2)]), [["sfx-042.mp3", 2], ["sfx-whoosh.mp3", 3.8], ["sfx-ding.mp3", 4.5]])
  // 짧은 장면이 이어지면 「휙」을 건너뜀
  const fast = travelSfxPlan({ scenes: [[0, 1], [1, 2], [2, 3], [3, 4]] }, [{}, {}, {}, {}])
  assert.deepEqual(fast.map((c) => c.src.split("-").pop()), ["impact.mp3", "whoosh.mp3", "ding.mp3"])
})

test("음성: 한 문장은 한 번에 읽고 장면 시각은 글자 수로 나눔", () => {
  assert.deepEqual(voiceGroups([{ line: "안개 속에서" }, { line: "즐기는 온천이 있어요." }, { line: "따뜻한 물에" }, { line: "담그면", sec: 3 }, { line: "풀려요." }]), [[0, 1], [2], [3], [4]])
  const times = splitByChars(["안개 속에서", "즐기는 온천이 있어요."], 3)
  assert.ok(Math.abs(times[0]! + times[1]! - 3) < 1e-9 && times[0]! < times[1]!)
})

test("효과음 템플릿: 실제로 있는 소리만, 너무 붙은 장면은 비우고, 최소는 처음·마지막만", () => {
  const timeline = { scenes: [[0, 2], [2, 2.5], [2.5, 4], [4, 6], [6, 8]] as Array<[number, number]> }
  for (const p of SFX_PRESETS) {
    for (let turn = 0; turn < 10; turn += 1) {
      const out = presetSfx(p.id, timeline, turn)
      assert.equal(out.length, 5)
      assert.ok(out.every((id) => id === NO_SFX || isLibrarySfx(id)), p.id)
      assert.ok(out[0] !== NO_SFX && out[4] !== NO_SFX)
    }
  }
  assert.equal(presetSfx("viral", timeline)[2], NO_SFX)
  assert.deepEqual(presetSfx("minimal", timeline).slice(1, 4), [NO_SFX, NO_SFX, NO_SFX])
  assert.notDeepEqual(presetSfx("viral", timeline, 0), presetSfx("viral", timeline, 1))
})
