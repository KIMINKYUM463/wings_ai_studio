import assert from "node:assert/strict"
import { test } from "node:test"
import { CLIP_UNCHECKED, hasSuddenChange, parseClipCheck } from "../../lib/travel-shorts/clip-check.ts"
import { CLIP_POWERS, CLIP_SCENE_PROMPT, CLIP_SHOTS, isAnchored, parseClipScene, parseClipShot, shotCrops, type ClipShot } from "../../lib/travel-shorts/clip-shot.ts"
import { clipPrompt, isStillRoom } from "../../lib/travel-shorts/clip-prompt.ts"
import { travelFixText } from "../../lib/travel-shorts/review-fixes.ts"

test("clips move what is in the photo and drop old camera-only lines", () => {
  const spa = clipPrompt({ note: "온천과 안개", role: "water", motionPrompt: "slow tilt down to the water." })
  assert.match(spa, /steam keeps rising/)
  assert.doesNotMatch(spa, /floating in the air/)
  assert.doesNotMatch(spa, /slow tilt/)
  assert.match(spa, /No people appear\./)
  assert.match(clipPrompt({ note: "정원", role: "around", motionPrompt: "Bamboo sways in the wind." }), /Bamboo sways in the wind\./)
})

test("every camera move really travels and stays inside the photo", () => {
  for (const [W, H] of [[1724, 1149], [900, 1600], [1000, 1000]] as const)
    for (const focus of [0, 0.5, 1])
      for (const shot of Object.keys(CLIP_SHOTS) as ClipShot[]) {
        const [a, b] = shotCrops(shot, W, H, focus)
        if (shot === "living" || shot === "orbit") continue // 첫 장면만 보냄 (AI 가 움직임)
        for (const c of [a, b]) {
          assert.ok(c.x >= -0.01 && c.y >= -0.01 && c.x + c.w <= W + 0.01 && c.y + c.h <= H + 0.01, `${shot} ${W} ${focus}`)
          assert.ok(Math.abs(c.w / c.h - 9 / 16) < 0.001)
        }
        assert.ok(Math.abs(a.x - b.x) >= a.w * 0.2 || Math.abs(a.y - b.y) >= a.h * 0.2 || Math.abs(a.w / b.w - 1) > 0.25, `${shot} ${W} ${focus} barely moves`)
      }
  assert.ok(shotCrops("slide-right", 1724, 1149)[1].x > shotCrops("slide-right", 1724, 1149)[0].x)
})

test("the AI picks the place and the move, unknown answers fall back to the photo's role", () => {
  assert.deepEqual(parseClipShot([{ shot: "drone-rise", focus: 0.72 }], "room"), { shot: "drone-rise", focus: 0.72, life: "" })
  assert.deepEqual(parseClipShot({ shot: "toString", focus: 3 }, "food"), { shot: "slide-left", life: "" })
  const plan = { ...parseClipShot({ shot: "drone-rise" }, "around"), ...parseClipScene({ life: "Leaves thrash.", keep: "The white tower." }) }
  assert.match(clipPrompt({ note: "정원", role: "around" }, false, "", plan), /Leaves thrash\.[\s\S]*drone lifts up[\s\S]*The white tower\./)
})

test("people in the photo stay as they are, review fixes come last", () => {
  const p = clipPrompt({ note: "수영장의 가족", role: "water" }, false, "Slower.")
  assert.match(p, /faces, hands, bodies and clothes stay exactly/)
  assert.ok(p.endsWith("Slower."))
})

test("only a clear pass lets a clip into the video", () => {
  assert.deepEqual(parseClipCheck({ ok: true, why: "" }), { ok: true, why: "" })
  assert.deepEqual(parseClipCheck({ ok: false, why: "손 모양이 변해요" }), { ok: false, why: "손 모양이 변해요" })
  assert.deepEqual(parseClipCheck(null), { ok: false, why: CLIP_UNCHECKED })
  assert.equal(parseClipCheck({ ok: "true" }).ok, false)
})

test("a cut stands out from steady movement", () => {
  assert.equal(hasSuddenChange([6, 7, 6, 8, 7]), false)
  assert.equal(hasSuddenChange([6, 7, 60, 8, 7]), true)
  assert.equal(hasSuddenChange([1, 1, 5, 1, 1]), false)
})

test("the user's own prompt replaces the AI-picked motion but keeps the guards", () => {
  const out = clipPrompt({ note: "온천과 안개", role: "water", userPrompt: "Big waves crash on the rocks." })
  assert.match(out, /Big waves crash on the rocks\./)
  assert.doesNotMatch(out, /steam keeps rising/)
  assert.match(out, /No people appear\./)
})

test("shots the user can pick (orbit, tilt down) stay inside the photo", () => {
  for (const shot of ["orbit", "tilt-down"] as ClipShot[]) {
    const [a, b] = shotCrops(shot, 1724, 1149, 0.5)
    for (const c of [a, b]) assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.w <= 1724 + 1e-6 && c.y + c.h <= 1149 + 1e-6)
    assert.match(clipPrompt({ note: "리조트", role: "hero" }, false, "", { shot, life: "" }), new RegExp(CLIP_SHOTS[shot].slice(0, 30)))
  }
  const [top, bottom] = shotCrops("tilt-down", 1724, 1149, 0.5)
  assert.ok(bottom.y > top.y)
})

test("small Coupang photos are sent whole instead of a stretched strip", async () => {
  const { isSmallForClip } = await import("../../lib/travel-shorts/clip-shot.ts")
  assert.equal(isSmallForClip(841, 395), true)
  assert.equal(isSmallForClip(1000, 1000), false)
  assert.equal(isSmallForClip(1724, 1149), false)
})

test("rooms never get a storm: curtains hang still at every strength", () => {
  const room = { note: "바다 보이는 객실", role: "room" } as const
  for (const { id } of CLIP_POWERS) {
    const out = clipPrompt({ ...room, motionPower: id }, false, "", { shot: "push-in", life: "Sunlight moves over the bed." })
    assert.match(out, /as motionless as in a photograph/)
    assert.doesNotMatch(out, /dissolve|crossfade|double image/i)
    assert.match(CLIP_SCENE_PROMPT("객실", "push-in", id), /Never mention curtains/)
    assert.doesNotMatch(CLIP_SCENE_PROMPT("객실", "push-in", id), /curtains billow|impossible to miss|big and obvious and/)
  }
  // 안 고르면 기본
  assert.match(clipPrompt({ note: "정원", role: "around" }), /as in a light breeze/)
  assert.match(clipPrompt({ note: "정원", role: "around", motionPower: "calm" }), /almost windless day/)
  assert.doesNotMatch(clipPrompt({ note: "정원", role: "around" }), /strong breeze|race across|curtains/)
})

test("the user's own words win over the default strength and the still curtains", () => {
  const out = clipPrompt({ note: "객실", role: "room", userPrompt: "The curtain sways slightly." })
  assert.doesNotMatch(out, /light breeze|as motionless as/)
  assert.match(clipPrompt({ note: "바다", role: "water", userPrompt: "Big waves.", motionPower: "strong" }), /Big waves\.[\s\S]*never like a storm/)
  assert.match(CLIP_SCENE_PROMPT("객실", "living", "calm", "Less wind."), /"Less wind\."\. It outranks/)
  assert.doesNotMatch(CLIP_SCENE_PROMPT("객실", "living"), /outranks/)
})

test("redrawn photos stay slow unless a strength is picked, and their curtains hang still too", () => {
  const room = { note: "객실", role: "room" } as const
  const plan = { shot: "living", life: "" } as const
  const slow = clipPrompt(room, false, "", plan, true)
  assert.match(slow, /slowly and only a little\.[\s\S]*as motionless as in a photograph/)
  assert.doesNotMatch(slow, /leaves, curtains/)
  assert.match(clipPrompt({ ...room, motionPower: "strong" }, false, "", plan, true), /never like a storm/)
})

// 12-22 실제 영상 시험: "바람 없음·펄럭이지 않음"이라고 써도 커튼이 날렸음 → 그런 낱말이 아예 없어야 함
test("a still room never names wind or curtains and is pinned to the photo at both ends", () => {
  for (const motionPower of ["calm", "normal", "strong"] as const) {
    const out = clipPrompt({ note: "커튼과 화분이 있는 객실", role: "room", motionPower })
    assert.doesNotMatch(out, /curtain|커튼|wind(?!ow)|breeze|billow|sway/i)
    assert.match(out, /from the given first frame to the given last frame/)
  }
  assert.equal(isStillRoom({ note: "객실", role: "room", userPrompt: "The curtains stay still." }), true)
  assert.equal(isStillRoom({ note: "객실", role: "room", userPrompt: "The curtain sways slightly." }), false)
  assert.equal(isStillRoom({ note: "정원", role: "around" }), false)
  assert.equal(isAnchored("push-in"), false)
  // 끝 장면이 없으면 카메라가 거의 안 움직였음
  assert.equal(isAnchored("drone-forward"), true)
  assert.doesNotMatch(travelFixText(["still-objects", "less-wind"]), /curtain|wind|breeze/i)
})
