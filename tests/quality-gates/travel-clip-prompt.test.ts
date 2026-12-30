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
        if (shot === "living" || shot === "orbit") continue // 첫 장면만 보냄 (AI 가 움직임)
        for (const c of [a, b]) {
          assert.ok(c.x >= -0.01 && c.y >= -0.01 && c.x + c.w <= W + 0.01 && c.y + c.h <= H + 0.01, `${shot} ${W} ${focus}`)
          assert.ok(Math.abs(c.w / c.h - 9 / 16) < 0.001)
        }
        assert.ok(Math.abs(a.x - b.x) >= a.w * 0.2 || Math.abs(a.y - b.y) >= a.h * 0.2 || Math.abs(a.w / b.w - 1) > 0.19, `${shot} ${W} ${focus} barely moves`)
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
  assert.doesNotMatch(out, /steam keeps billowing up/)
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

test("a clip is used only when both inspectors agree that nothing was added", async () => {
  const { crossCheck, parseNewThings } = await import("../../lib/travel-shorts/clip-check.ts")
  const good = parseClipCheck({ ok: true, why: "" })
  assert.deepEqual(crossCheck([good, parseNewThings({ added: [] })]), { ok: true, why: "" })
  assert.deepEqual(crossCheck([good, parseNewThings({ added: [{ frame: 4, what: "orange cloth", ko: "주황색 천" }] })]), { ok: false, why: "원본에 없는 것: 주황색 천" })
  assert.equal(crossCheck([parseClipCheck({ ok: false, why: "건물이 휘어요" }), parseNewThings({ added: [] })]).ok, false)
  // 한쪽이 답을 못 하면 통과시키지 않고, 찾아낸 이유가 있으면 그것을 먼저 보여 줌
  assert.deepEqual(crossCheck([good, parseNewThings(null)]), { ok: false, why: CLIP_UNCHECKED })
  assert.equal(crossCheck([parseClipCheck(null), parseNewThings({ added: [{ ko: "사람" }] })]).why, "원본에 없는 것: 사람")
  assert.equal(crossCheck([]).ok, false)
})

test("the clip prompt never asks cloth to move", () => {
  assert.match(clipPrompt({ note: "야경", role: "hero" }), /Canopies, parasols, awnings, curtains and flags keep their exact size/)
})

test("clips next to each other never get the same kind of camera move, whatever the dice say", async () => {
  const { autoShots } = await import("../../lib/travel-shorts/clip-shot.ts")
  const kind = (s: string) => ({ "push-in": "in", "drone-forward": "in", "pull-back": "out", "drone-rise": "out", "slide-left": "side", "slide-right": "side" })[s] ?? s
  const sets = [
    ["hero", "hero", "water", "water", "room", "room", "food"],
    ["room", "room", "room", "room", "room", "room", "room"],
    ["water", "around", "around", "hero", "unique", "food", "food"],
  ] as const
  for (const roles of sets)
    for (const extra of [{}, { original: { blob: new Blob() } }])
      for (let seed = 1; seed <= 200; seed++) {
        let n = seed
        const random = () => (n = (n * 16807) % 2147483647) / 2147483647
        const photos = roles.map((role, i) => ({ id: String(i), role, ...extra }))
        const shots = [...autoShots(photos, new Set(photos.map((p) => p.id)), random).values()]
        assert.equal(shots.length, roles.length)
        shots.forEach((s, i) => assert.ok(i === 0 || kind(s) !== kind(shots[i - 1]!), shots.join(" ")))
        if ("original" in extra) assert.ok(shots.every((s) => !s.startsWith("slide")))
      }
  const mixes = new Set(Array.from({ length: 50 }, () => [...autoShots(sets[1].map((role, i) => ({ id: String(i), role })), new Set(["0", "1", "2", "3"])).values()].join()))
  assert.ok(mixes.size > 5)
})

test("a move the user picked or wrote wins, and finished neighbours are avoided", async () => {
  const { autoShots, shotFromText } = await import("../../lib/travel-shorts/clip-shot.ts")
  const video = new Blob()
  const photos = [
    { id: "a", role: "room", video, clipShot: "push-in" },
    { id: "b", role: "room" },
    { id: "c", role: "room", video, clipShot: "slide-left" },
    { id: "d", role: "room", userPrompt: "드론이 위로 올라가요" },
    { id: "e", role: "room", userShot: "orbit", userPrompt: "줌인" },
  ] as const
  for (let i = 0; i < 50; i++) {
    const out = autoShots([...photos], new Set(["b", "d", "e"]))
    assert.ok(["pull-back", "tilt-down"].includes(out.get("b")!))
    assert.deepEqual([...out].slice(1), [["d", "drone-rise"], ["e", "orbit"]])
  }
  assert.equal(shotFromText("드론으로 앞으로 날아가요"), "drone-forward")
  assert.equal(shotFromText("카메라가 오른쪽으로 움직여요"), "slide-right")
  for (const scene of ["파도가 크게 쳐요", "나무가 왼쪽으로 흔들려요", "김이 위로 올라와요", ""]) assert.equal(shotFromText(scene), undefined)
})

test("drone and push-in no longer end on the same picture", () => {
  assert.notDeepEqual(shotCrops("drone-forward", 1724, 1149)[1], shotCrops("push-in", 1724, 1149)[1])
})
