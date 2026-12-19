import test from 'node:test';
import assert from 'node:assert/strict';
import { motionExtras } from '../../lib/wings-shopping-v2/motion/ass.ts';
import { switchTimesOf, type BeatPart } from '../../lib/wings-shopping-v2/beat-plan.ts';

const beats = [
  { start: 0, end: 2.5, text: '첫 문장' },
  { start: 2.5, end: 5, text: '둘째 문장' },
  { start: 5, end: 7, text: '셋째 문장' },
];

test('전환 효과: 실제 컷 시각을 주면 그 시각에만 붙는다', () => {
  assert.deepEqual(motionExtras(beats, 0, [2.4]).transitions.map((x) => x.t), [2.4]);
});

test('전환 효과: 컷 정보가 없으면 예전처럼 문장 시작에 붙는다', () => {
  assert.deepEqual(motionExtras(beats, 0).transitions.map((x) => x.t), [2.5, 5]);
});

const part = (beat: number, clipId: string, sourceId: string, start: number, end: number): BeatPart =>
  ({ beat, clipId, sourceId, start, end, speed: 1, freezeAfter: 0 });

test('컷 시각: 같은 원본에서 바로 이어지면 컷이 아니다', () => {
  const ps = [part(0, 'a', 's', 0, 2), part(0, 'b', 's2', 1, 1.5), part(1, 'b', 's2', 1.5, 3), part(2, 'c', 's', 5, 6)];
  assert.deepEqual(switchTimesOf(ps).map((x) => +x.toFixed(3)), [2, 4]);
});

test('모션 다양화: 전환 5종이 고루 나오고, 스티커는 모양·좌우가 바뀌며 핵심어에도 뜬다', () => {
  const many = Array.from({ length: 12 }, (_, i) => ({ start: i * 2.5, end: i * 2.5 + 2.5, text: i % 2 ? `${i}분이면 끝` : i === 4 ? '이건 진짜 꿀템' : '그냥 문장' }));
  const ex = motionExtras(many, 0);
  assert.equal(new Set(ex.transitions.map((x) => x.style)).size, 5);
  assert.ok(new Set(ex.stickers.map((x) => x.kind)).size >= 3);
  assert.ok(new Set(ex.stickers.map((x) => x.side)).size === 2);
  assert.ok(ex.stickers.some((x) => x.label === '꿀템'));
  assert.notDeepEqual(motionExtras(many, 1).transitions.map((x) => x.style), ex.transitions.map((x) => x.style));
});
