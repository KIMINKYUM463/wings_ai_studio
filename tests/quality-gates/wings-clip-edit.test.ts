import test from 'node:test';
import assert from 'node:assert/strict';
import { innerCuts, splitClip, trimClip, MIN_CLIP_LEN } from '../../lib/wings-shopping-v2/clip-edit.ts';

const clip = (id: string, start: number, end: number, extra = {}) =>
  ({ id, sourceId: 's', start, end, description: '설명', shotType: 'close', hasBurnedText: true, quality: 3, textBoxes: [[1, 2, 3, 4]], ...extra });

test('자르기: 원본 범위 안에서 시작·끝을 바꾼다', () => {
  const out = trimClip([clip('a', 2, 12), clip('b', 12, 15)], 'a', 3.5, 7.25, 20);
  assert.ok(Array.isArray(out));
  assert.deepEqual([out[0]!.start, out[0]!.end], [3.5, 7.25]);
  assert.deepEqual([out[1]!.start, out[1]!.end], [12, 15]);
});

test('자르기: 원본 밖은 원본 안으로 맞춘다', () => {
  const out = trimClip([clip('a', 2, 12)], 'a', -3, 99, 20);
  assert.ok(Array.isArray(out));
  assert.deepEqual([out[0]!.start, out[0]!.end], [0, 20]);
});

test('자르기: 너무 짧으면 거절한다', () => {
  assert.equal(typeof trimClip([clip('a', 2, 12)], 'a', 5, 5 + MIN_CLIP_LEN - 0.01, 20), 'string');
  assert.equal(typeof trimClip([clip('a', 2, 12)], 'zz', 5, 9, 20), 'string');
});

test('나누기: 두 장면으로 나누고 뒤쪽은 새 id, 설명·글자 위치를 복사한다', () => {
  const out = splitClip([clip('a', 2, 12), clip('b', 12, 15)], 'a', 5, 'a2');
  assert.ok(Array.isArray(out));
  assert.deepEqual(out.map((c) => [c.id, c.start, c.end]), [['a', 2, 5], ['a2', 5, 12], ['b', 12, 15]]);
  assert.equal(out[1]!.description, '설명');
  assert.deepEqual(out[1]!.textBoxes, [[1, 2, 3, 4]]);
  assert.notEqual(out[1]!.textBoxes, out[0]!.textBoxes);
});

test('나누기: 양 끝 0.5초 안쪽이면 거절한다', () => {
  assert.equal(typeof splitClip([clip('a', 2, 12)], 'a', 2.3, 'x'), 'string');
  assert.equal(typeof splitClip([clip('a', 2, 12)], 'a', 11.8, 'x'), 'string');
});

test('innerCuts: 장면 안에 숨은 화면 바뀜만 고른다 (경계 0.15초 안쪽은 제외)', () => {
  assert.deepEqual(innerCuts({ start: 19, end: 22.5 }, [2.33, 19.05, 21.83, 22.45]), [21.83]);
  assert.deepEqual(innerCuts({ start: 0, end: 3 }, undefined), []);
});
