import assert from "node:assert/strict"
import { test } from "node:test"
import { clipPrompt } from "../../lib/travel-shorts/clip-prompt.ts"
import { acceptRedraw, needsRedraw, redrawPrompt, undoRedraw } from "../../lib/travel-shorts/redraw.ts"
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
  const first = photo({ redraw: new Blob(["new"]), depth: { w: 1, h: 1, data: new Uint8Array(1) } as TravelPhoto["depth"] })
  const used: TravelPhoto = { ...first, ...acceptRedraw(first) }
  assert.equal(used.blob, first.redraw)
  assert.equal(used.original?.blob, first.blob)
  assert.equal(used.redraw, undefined)
  assert.equal(used.depth, undefined)
  assert.equal(used.focusX, 0.5)
  const again: TravelPhoto = { ...used, redraw: new Blob(["newer"]) }
  const twice: TravelPhoto = { ...again, ...acceptRedraw(again) }
  const undone: TravelPhoto = { ...twice, ...undoRedraw(twice) }
  assert.equal(undone.blob, first.blob)
  assert.equal(undone.focusX, 0.8)
  assert.equal(undone.focusByUser, true)
  assert.equal(undone.original, undefined)
})

test("a redraw finished while the script was being written is not lost", () => {
  const before = photo()
  const now: TravelPhoto = { ...before, ...acceptRedraw({ ...before, redraw: new Blob(["new"]) }) }
  const [kept] = keepClips([{ ...before, focusX: 0.3, note: "침실" }], [now])
  assert.equal(kept!.blob, now.blob)
  assert.equal(kept!.focusX, 0.5)
  assert.equal(kept!.original?.blob, before.blob)
  assert.equal(kept!.note, "침실")
  assert.equal(keepClips([{ ...before, focusX: 0.3 }], [before])[0]!.focusX, 0.3)
})

test("redrawn pictures keep the real place and move slowly in one direction", () => {
  assert.match(redrawPrompt(photo({ note: "객실 침대" })), /same number and position of windows[\s\S]*80% from the left[\s\S]*Do not add people/)
  const calm = clipPrompt({ note: "수영장", role: "water" }, false, "", { shot: "living", life: "", keep: "The white tower." }, true)
  assert.match(calm, /extremely slowly[\s\S]*The white tower\./)
  assert.doesNotMatch(calm, /large, continuous|locked tripod|Waves roll/)
})
