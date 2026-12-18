import test from 'node:test';
import assert from 'node:assert/strict';
import { fillMasked, keepSteady, markStrokes } from '../../scripts/text-fill.mjs';

const W = 60, H = 40;

test('간단히 지우기: 글자 획만 찾고 넓은 면은 건드리지 않는다', () => {
  const img = new Uint8Array(W * H).fill(90);
  for (let y = 0; y < H; y++) for (let x = 40; x < W; x++) img[y * W + x] = 200; // 넓은 밝은 면
  for (let y = 10; y < 30; y++) for (let x = 12; x < 16; x++) img[y * W + x] = 250; // 글자 획
  const m = new Uint8Array(W * H);
  markStrokes(img, W, H, 6, 45, m);
  assert.equal(m[20 * W + 13], 1);
  assert.equal(m[20 * W + 30], 0);
  assert.equal(m[20 * W + 50], 0);
});

test('간단히 지우기: 잠깐 스친 무늬는 빼고, 중간에 나타난 글자는 그 구간만 남긴다', () => {
  const at = (on: number[]) => Array.from({ length: 12 }, (_, t) => Uint8Array.of(on.includes(t) ? 1 : 0));
  assert.deepEqual(keepSteady(at([3, 4])).map((m: Uint8Array) => m[0]), Array(12).fill(0));
  assert.deepEqual(keepSteady(at([4, 5, 6, 7, 8, 9])).map((m: Uint8Array) => m[0]), [0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0]);
});

test('간단히 지우기: 찾은 자리는 주변 색으로 채우고 나머지 픽셀은 그대로 둔다', () => {
  const img = new Uint8Array(W * H).fill(120);
  const mask = new Uint8Array(W * H);
  for (let y = 10; y < 30; y++) for (let x = 12; x < 40; x++) { mask[y * W + x] = 1; img[y * W + x] = 255; }
  img[0] = 7;
  fillMasked(img, W, H, mask);
  assert.equal(img[0], 7);
  for (let i = 0; i < mask.length; i++) if (mask[i]) assert.ok(Math.abs(img[i]! - 120) <= 1);
});
