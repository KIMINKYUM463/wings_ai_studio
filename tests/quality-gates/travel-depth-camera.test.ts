import assert from "node:assert/strict"
import test from "node:test"
import { GRID_H, GRID_W, warpGrid, warpPixels } from "../../lib/travel-shorts/depth-camera.ts"

const view = { w: 0.5, h: 1, x: 0.25, y: 0, zoom: 1.2, dx: 0.05, dy: 0 }
const flat = (v: number) => ({ w: 4, h: 4, data: new Uint8Array(16).fill(v) })
const middle = ((GRID_H / 2) * (GRID_W + 1) + GRID_W / 2) * 2

test("입체 카메라: 가까운 것이 먼 것보다 많이 움직임", () => {
  const shift = (v: number) => 0.5 - warpGrid(flat(v), view)[middle]!
  assert.ok(shift(255) > shift(0) * 3, `${shift(255)} / ${shift(0)}`)
  assert.ok(shift(0) > 0)
})

test("입체 카메라: 사진 밖을 보여 주지 않고, 움직임이 없으면 사진 그대로", () => {
  for (const v of warpGrid(flat(255), { ...view, dx: 0.4, zoom: 1 })) assert.ok(v >= 0 && v <= 1)
  const still = warpGrid(flat(120), { w: 1, h: 1, x: 0, y: 0, zoom: 1, dx: 0, dy: 0 })
  const src = new Uint8ClampedArray(8 * 8 * 4).map((_, i) => (i % 4 === 3 ? 255 : (i * 7) % 200))
  const dst = new Uint8ClampedArray(src.length)
  warpPixels(src, 8, 8, still, dst, 8, 8)
  src.forEach((v, i) => assert.ok(Math.abs(v - dst[i]!) <= 1, `${i}: ${v} ${dst[i]}`))
})
