import assert from "node:assert/strict"
import { test } from "node:test"
import { clipPrompt } from "../../lib/travel-shorts/clip-prompt.ts"
import { autoShots, shotCrops } from "../../lib/travel-shorts/clip-shot.ts"
import { REDRAW_MODELS, REDRAW_QUALITIES, canUpgrade, holdRedraw, isRawScene, mustRedraw, needsRedraw, redrawPrompt, redrawQualityOf, redrawWon, undoRedraw, withRedraw } from "../../lib/travel-shorts/redraw.ts"
import { keepClips } from "../../lib/travel-shorts/scene-edit.ts"
import type { TravelPhoto } from "../../lib/travel-shorts/types.ts"

const photo = (patch: Partial<TravelPhoto> = {}): TravelPhoto => ({ id: "a", blob: new Blob(["old"]), role: "room", focusX: 0.8, focusByUser: true, ...patch })

test("only photos that would be stretched a lot are offered for redrawing", () => {
  assert.equal(needsRedraw(841, 395), true)
  assert.equal(needsRedraw(1000, 1000), true)
  assert.equal(needsRedraw(1536, 2752), false)
  assert.equal(needsRedraw(2400, 1600), false)
})

test("a redrawn picture replaces the photo and can be undone, also after a second redraw", () => {
  const first = photo({ redrawId: "job1", depth: { w: 1, h: 1, data: new Uint8Array(1) } as TravelPhoto["depth"] })
  const picture = new Blob(["new"])
  const used = withRedraw(first, picture)
  assert.equal(used.blob, picture)
  assert.equal(used.original?.blob, first.blob)
  assert.equal(used.redrawId, undefined)
  assert.equal(used.depth, undefined)
  assert.equal(used.focusX, 0.5)
  const twice = withRedraw(used, new Blob(["newer"]))
  const undone: TravelPhoto = { ...twice, ...undoRedraw(twice) }
  assert.equal(undone.blob, first.blob)
  assert.equal(undone.focusX, 0.8)
  assert.equal(undone.focusByUser, true)
  assert.equal(undone.original, undefined)
})

test("a redraw finished while the script was being written is not lost", () => {
  const before = photo()
  const now = withRedraw(before, new Blob(["new"]))
  const [kept] = keepClips([{ ...before, focusX: 0.3, note: "침실" }], [now])
  assert.equal(kept!.blob, now.blob)
  assert.equal(kept!.focusX, 0.5)
  assert.equal(kept!.original?.blob, before.blob)
  assert.equal(kept!.note, "침실")
  const big = new Blob(["big"])
  assert.equal(keepClips([before], [{ ...before, sharp: big }])[0]!.sharp, big)
  assert.equal(keepClips([{ ...before, focusX: 0.3 }], [before])[0]!.focusX, 0.3)
})

test("redrawn pictures keep the real place", () => {
  assert.match(redrawPrompt(photo({ note: "객실 침대" })), /same number and position of windows[\s\S]*80% from the left[\s\S]*no pool or water and no extra chairs[\s\S]*Do not add people/)
  // 싼 모델에는 사진에 없는 것의 이름을 말하지 않음 (말하면 그려 넣음)
  assert.doesNotMatch(redrawPrompt(photo({ note: "창가", role: "room" }), "cheap"), /\b(bed|building|pool|chair|furniture)/)
})

test("only drawings smaller than the finished video can be upgraded", () => {
  assert.equal(canUpgrade(768, 1376), true) // 절약
  assert.equal(canUpgrade(1440, 2560), false) // 중간
  assert.equal(canUpgrade(1536, 2752), false) // 고화질
  assert.equal(canUpgrade(0, 0), false) // 아직 크기를 못 잼
})

test("photos taken from the hotel page are only a reference, whatever their size", () => {
  const coupang = photo({ id: "cp-1-0" })
  assert.equal(mustRedraw(coupang, 4000, 3000), true)
  assert.equal(mustRedraw(photo(), 4000, 3000), false)
  assert.equal(mustRedraw(photo(), 841, 395), true)
  const drawn = withRedraw(coupang, new Blob(["new"]))
  assert.equal(mustRedraw(drawn, 1536, 2752), false)
  // 원래 사진을 직접 고른 뒤에는 또 그리자고(결제하자고) 하지 않음
  const undone: TravelPhoto = { ...drawn, ...undoRedraw(drawn) }
  assert.equal(mustRedraw(undone, 841, 395), false)
  assert.equal(isRawScene(undone), false)
  assert.equal(isRawScene(coupang), true)
  assert.equal(isRawScene({ ...coupang, video: new Blob(["v"]) }), false)
  assert.equal(isRawScene(photo({ sharp: new Blob() })), false)
})

test("a drawing that adds things stays out of the scene until the user takes it", () => {
  const before = photo({ redrawId: "job1" })
  const picture = new Blob(["new"])
  const held = holdRedraw(before, picture, "원본에 없는 것: 수영장")
  assert.equal(held.blob, before.blob)
  assert.equal(held.redrawId, undefined)
  assert.equal(keepClips([before], [held])[0]!.heldRedraw, picture)
  const used = withRedraw(held, held.heldRedraw!)
  assert.equal(used.blob, picture)
  assert.equal(used.heldRedraw, undefined)
  assert.equal(used.redrawNote, undefined)
})

test("camera moves never zoom in a lot, and neighbours differ, also for redrawn pictures", () => {
  for (const shot of ["push-in", "pull-back", "drone-forward", "drone-rise", "tilt-down", "slide-left"] as const) {
    const [a, b] = shotCrops(shot, 1536, 2752)
    assert.ok(Math.min(a.h, b.h) / 2730 > 0.77, shot)
    assert.notDeepEqual(a, b)
  }
  const drawn = [0, 1, 2, 3].map((i) => photo({ id: `cp-${i}`, original: { blob: new Blob(["old"]) } }))
  const shots = [...autoShots(drawn, new Set(drawn.map((p) => p.id))).values()]
  assert.ok(new Set(shots).size >= 3, shots.join())
  assert.ok(shots.every((s) => !s.startsWith("slide")))
})

test("every picture model only gets the photo as a reference, and the default is cheap", () => {
  for (const q of REDRAW_QUALITIES) {
    const input = REDRAW_MODELS[q].input(redrawPrompt(photo(), q), "data:image/jpeg;base64,AA")
    assert.match(String(input.prompt), /only a reference[\s\S]*from scratch/)
    assert.equal(input.aspect_ratio, "9:16")
    assert.deepEqual(input.images ?? input.image_input, ["data:image/jpeg;base64,AA"])
  }
  assert.ok(redrawWon(1, redrawQualityOf({})) <= 20)
  assert.deepEqual(REDRAW_QUALITIES.map((q) => redrawWon(1, q)), [15, 45, 75])
  // 뺀 10원 모델을 골라 둔 프로젝트는 기본값으로 열림
  assert.equal(redrawQualityOf({ redrawQuality: "lite" as never }), "cheap")
})
