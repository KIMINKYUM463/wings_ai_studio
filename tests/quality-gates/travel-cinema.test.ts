import assert from "node:assert/strict"
import test from "node:test"
import { warpGrid, warpPixels } from "../../lib/travel-shorts/depth-camera.ts"
import { mayHaveWater, softenInside } from "../../lib/travel-shorts/water.ts"

test("ripples move only the water, never what is outside it", () => {
  const N = 64
  const src = new Uint8ClampedArray(N * N * 4)
  for (let i = 0; i < N * N; i++) src.set([(i * 37) % 200, (i * 91) % 200, (i * 53) % 200, 255], i * 4)
  // 아래 절반만 물
  const mask = { w: N, h: N, data: softenInside(Uint8Array.from({ length: N * N }, (_, i) => (i >= (N * N) / 2 ? 255 : 0)), N, N) }
  const grid = warpGrid({ w: 2, h: 2, data: new Uint8Array(4).fill(128) }, { x: 0, y: 0, w: 1, h: 1, dx: 0, dy: 0, zoom: 1 })
  const draw = (t?: number) => {
    const out = new Uint8ClampedArray(N * N * 4)
    warpPixels(src, N, N, grid, out, N, N, t === undefined ? undefined : { mask, t })
    return out
  }
  const half = (N * N * 4) / 2
  const [plain, a, b] = [draw(), draw(1), draw(1.5)]
  assert.deepEqual(a.subarray(0, half), plain.subarray(0, half))
  assert.notDeepEqual(a.subarray(half), plain.subarray(half))
  assert.notDeepEqual(a.subarray(half), b.subarray(half))
})

test("water is looked for only in photos that may show it", () => {
  assert.ok(mayHaveWater({ role: "room", note: "노천 온천" }))
  assert.ok(mayHaveWater({ role: "water" }))
  assert.ok(!mayHaveWater({ role: "food", note: "조식 뷔페" }))
})
