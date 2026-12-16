import assert from 'node:assert/strict';
import test from 'node:test';
import { fitLongScenes, shortBeats } from '../../lib/wings-shopping-v2/scene-fit.ts';
import type { Beat, Clip } from '../../lib/wings-shopping-v2/types.ts';

const clip = (id: string, sec: number, extra: Partial<Clip> = {}): Clip =>
  ({ id, sourceId: 's1', start: 0, end: sec, description: id, shotType: '', hasBurnedText: false, quality: 5, ...extra });
const beat = (id: string, clipId: string, voice?: number): Beat =>
  ({ id, text: id, clipId, ...(voice ? { tts: { file: '', duration: voice, alignment: { chars: [], starts: [], ends: [] }, textHash: '' } } : {}) });
const recs = (o: Record<string, string[]>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.map((clipId) => ({ clipId }))]));
const none = new Set<string>();

test('긴 장면 맞추기: 짧은 장면만 추천 중 음성보다 긴 장면으로 바꾼다', () => {
  const clips = [clip('a', 2), clip('b', 5), clip('c', 2.5), clip('d', 4)];
  const beats = [beat('1', 'a', 3.2), beat('2', 'b', 3)];
  assert.deepEqual(shortBeats(beats, clips).map((b) => b.id), ['1']);
  assert.deepEqual([...fitLongScenes(beats, clips, recs({ 1: ['c', 'd'], 2: ['d'] }), none)], [['1', 'd']]);
});

test('긴 장면 맞추기: 직접 고른 장면·AI 로 만든 영상·음성 없는 문장은 그대로 둔다', () => {
  const clips = [clip('a', 2), clip('ai', 2, { aiGenerated: true }), clip('d', 9)];
  const r = recs({ 1: ['d'], 2: ['d'], 3: ['d'] });
  assert.equal(fitLongScenes([beat('1', 'a', 3)], clips, r, new Set(['1'])).size, 0);
  assert.equal(fitLongScenes([beat('2', 'ai', 3)], clips, r, none).size, 0);
  assert.equal(fitLongScenes([beat('3', 'a')], clips, r, none).size, 0);
});

test('긴 장면 맞추기: 뺀 장면·앞뒤 문장과 같은 장면은 피하고, 맞는 것이 없으면 바꾸지 않는다', () => {
  const clips = [clip('a', 2), clip('x', 9, { excluded: true }), clip('n', 9)];
  const beats = [beat('1', 'a', 3), beat('2', 'n', 3)];
  assert.equal(fitLongScenes(beats, clips, recs({ 1: ['x', 'n', 'a'] }), none).size, 0);
  assert.equal(fitLongScenes(beats, clips, {}, none).size, 0);
});

test('긴 장면 맞추기: 다른 문장이 안 쓰는 장면을 먼저 쓰고, 이어진 두 문장에 같은 장면을 넣지 않는다', () => {
  const clips = [clip('a', 1), clip('b', 1), clip('l', 9), clip('m', 9)];
  const got = fitLongScenes([beat('1', 'a', 3), beat('2', 'b', 3), beat('3', 'l', 3)], clips, recs({ 1: ['l', 'm'], 2: ['m', 'l'] }), none);
  assert.deepEqual([...got], [['1', 'm']]);
});

test('긴 장면 맞추기: 상품 비교 영상은 같은 원본 안에서만 바꾼다', () => {
  const clips = [clip('a', 1), clip('o', 9, { sourceId: 's2' }), clip('s', 9)];
  assert.deepEqual([...fitLongScenes([beat('1', 'a', 3)], clips, recs({ 1: ['o', 's'] }), none, { sameSource: true })], [['1', 's']]);
});
