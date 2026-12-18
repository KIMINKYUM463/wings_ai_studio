import assert from "node:assert/strict"
import { test } from "node:test"
import { CLIP_UNCHECKED, hasSuddenChange, parseClipCheck } from "../../lib/travel-shorts/clip-check.ts"
import { CLIP_SHOTS, parseClipScene, parseClipShot, shotCrops, type ClipShot } from "../../lib/travel-shorts/clip-shot.ts"
import { clipPrompt } from "../../lib/travel-shorts/clip-prompt.ts"

test("clips move what is in the photo and drop old camera-only lines", () => {
  const spa = clipPrompt({ note: "온천과 안개", role: "water", motionPrompt: "slow tilt down to the water." })
  assert.match(spa, /steam keeps billowing up/)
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
        if (shot === "living") continue
        for (const c of [a, b]) {
          assert.ok(c.x >= -0.01 && c.y >= -0.01 && c.x + c.w <= W + 0.01 && c.y + c.h <= H + 0.01, `${shot} ${W} ${focus}`)
          assert.ok(Math.abs(c.w / c.h - 9 / 16) < 0.001)
        }
        assert.ok(Math.abs(a.x - b.x) >= a.w * 0.2 || Math.abs(a.w / b.w - 1) > 0.25, `${shot} ${W} ${focus} barely moves`)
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

test("small Coupang photos are sent whole instead of a stretched strip", async () => {
  const { isSmallForClip } = await import("../../lib/travel-shorts/clip-shot.ts")
  assert.equal(isSmallForClip(841, 395), true)
  assert.equal(isSmallForClip(1000, 1000), false)
  assert.equal(isSmallForClip(1724, 1149), false)
})
