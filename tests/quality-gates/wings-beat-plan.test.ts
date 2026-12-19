import test from 'node:test';
import assert from 'node:assert/strict';
import { coveringPatch, planBeatParts, type BeatPart, type Footage } from '../../lib/wings-shopping-v2/beat-plan.ts';

const clip = (id: string, sourceId: string, start: number, end: number, extra = {}) =>
  ({ id, sourceId, start, end, description: '', shotType: '', hasBurnedText: false, quality: 3, ...extra });
const footage = (m: Record<string, Footage>) => (id: string) => m[id];
const len = (ps: BeatPart[]) => ps.reduce((a, p) => a + p.end - p.start, 0);
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);
const moving = (ps: BeatPart[]) => assert.ok(ps.every((p) => p.freezeAfter === 0 && p.speed === 1));

test('장면 채우기: 원본이 충분하면 고른 장면부터 한 조각', () => {
  const ps = planBeatParts([{ clipId: 'a' }], [clip('a', 's', 3, 5)], [2.5], footage({ s: { end: 20 } }));
  assert.equal(ps.length, 1);
  near(ps[0]!.start, 3);
  near(len(ps), 2.5);
});

test('장면 채우기: 원본 끝에 걸리면 시작점을 앞으로 당긴다', () => {
  const ps = planBeatParts([{ clipId: 'a' }], [clip('a', 's', 8, 10)], [4], footage({ s: { end: 10 } }));
  assert.equal(ps.length, 1);
  near(len(ps), 4);
  moving(ps);
});

/** 화면이 실제로 바뀌는 횟수 (같은 원본에서 바로 이어지면 전환 아님) */
const cuts = (ps: BeatPart[]) => ps.slice(1).filter((p, i) => p.sourceId !== ps[i]!.sourceId || Math.abs(p.start - ps[i]!.end) > 1e-6).length;
const lens = (ps: BeatPart[], n: number) => Array.from({ length: n }, (_, i) => len(ps.filter((p) => p.beat === i)));

test('장면 채우기: 원본이 짧으면 다음 문장의 장면을 일찍 시작하고 전환은 늘지 않는다', () => {
  const clips = [clip('a', 's1', 0, 2), clip('b', 's2', 1, 5), clip('c', 's3', 1, 6)];
  const ps = planBeatParts([{ clipId: 'a' }, { clipId: 'b' }], clips, [3.2, 2], footage({ s1: { end: 2 }, s2: { end: 9 }, s3: { end: 6 } }));
  assert.deepEqual(ps.map((p) => [p.beat, p.clipId]), [[0, 'a'], [0, 'b'], [1, 'b']]);
  near(ps[1]!.start, 1.05); // 컷 경계(1초)에서 0.05초 비켜 씀
  near(ps[2]!.start, ps[1]!.end);
  const [a, b] = lens(ps, 2);
  near(a!, 3.2);
  near(b!, 2);
  assert.equal(cuts(ps), 1);
  moving(ps);
});

test('장면 채우기: 다음 장면에 여유가 없으면 앞 장면을 더 이어 쓴다', () => {
  const clips = [clip('b', 's2', 1, 5), clip('a', 's1', 0, 2)];
  const ps = planBeatParts([{ clipId: 'b' }, { clipId: 'a' }], clips, [2, 3.2], footage({ s1: { end: 2 }, s2: { end: 9 } }));
  assert.deepEqual(ps.map((p) => [p.beat, p.clipId]), [[0, 'b'], [1, 'b'], [1, 'a']]);
  const [a, b] = lens(ps, 2);
  near(a!, 2);
  near(b!, 3.2);
  assert.equal(cuts(ps), 1);
  moving(ps);
});

test('장면 채우기: 앞뒤 모두 짧으면 안 쓴 장면을 1초 이상 끼운다 (뺀 장면은 쓰지 않음)', () => {
  const clips = [clip('a', 's1', 0, 2), clip('x', 's3', 6, 9, { excluded: true }), clip('c', 's3', 0, 5)];
  const ps = planBeatParts([{ clipId: 'a' }], clips, [2.1], footage({ s1: { end: 2 }, s3: { end: 9 } }));
  assert.deepEqual(ps.map((p) => p.clipId), ['a', 'c']);
  assert.ok(ps.every((p) => p.end - p.start >= 1 - 1e-6));
  near(len(ps), 2.1);
});

test('장면 채우기: 다른 장면이 없으면 처음부터 다시 쓴다', () => {
  const ps = planBeatParts([{ clipId: 'a' }], [clip('a', 's', 0, 2)], [5], footage({ s: { end: 2 } }));
  near(len(ps), 5);
  moving(ps);
});

test('장면 채우기: 검은 화면은 건너뛴다', () => {
  const ps = planBeatParts([{ clipId: 'a' }], [clip('a', 's', 1, 3)], [3], footage({ s: { end: 12, black: [[3, 3.3]] } }));
  assert.ok(ps.every((p) => p.end <= 3 + 1e-6 || p.start >= 3.3 - 1e-6));
  near(len(ps), 3);
  moving(ps);
});

test('장면 채우기: 전부 검은 원본이고 다른 장면도 없으면 길이만 맞춘다', () => {
  const ps = planBeatParts([{ clipId: 'a' }], [clip('a', 's', 0, 4)], [3], footage({ s: { end: 4, black: [[0, 4]] } }));
  near(len(ps) + ps.reduce((a, p) => a + p.freezeAfter, 0), 3);
});

const inside = (ps: BeatPart[], clips: ReturnType<typeof clip>[]) =>
  ps.every((p) => { const c = clips.find((x) => x.id === p.clipId)!; return p.start >= c.start - 1e-6 && p.end <= c.end + 1e-6; });

test('깜빡임 방지: 고른 장면 안에서만 쓰고 컷 경계는 0.05초 비켜 쓴다', () => {
  const ps = planBeatParts([{ clipId: 'a' }], [clip('a', 's', 3, 6)], [2.5], footage({ s: { end: 20 } }));
  assert.equal(ps.length, 1);
  near(ps[0]!.start, 3.05);
  near(ps[0]!.end, 5.55);
});

test('깜빡임 방지: 장면이 목소리보다 짧아도 옆 컷으로 넘어가지 않는다', () => {
  const clips = [clip('a', 's', 0, 2), clip('b', 's', 2, 6)];
  const ps = planBeatParts([{ clipId: 'a' }, { clipId: 'b' }], clips, [2.5, 2], footage({ s: { end: 6 } }));
  assert.ok(inside(ps, clips), JSON.stringify(ps));
  const [a, b] = lens(ps, 2);
  near(a!, 2.5);
  near(b!, 2);
  assert.equal(cuts(ps), 1);
  moving(ps);
});

test('구간 조정: clipOffset 만큼 뒤에서 시작하고, 넘치면 장면 안쪽으로 당긴다', () => {
  const clips = [clip('a', 's', 3, 9)];
  const f = footage({ s: { end: 20 } });
  near(planBeatParts([{ clipId: 'a', clipOffset: 1 }], clips, [2], f)[0]!.start, 4);
  near(planBeatParts([{ clipId: 'a', clipOffset: 99 }], clips, [2], f)[0]!.start, 6.95);
  near(planBeatParts([{ clipId: 'a', clipOffset: -5 }], clips, [2], f)[0]!.start, 3.05);
});

test('구간 조정: 다음 문장이 일찍 시작해도 그 문장의 clipOffset 구간과 이어진다', () => {
  const clips = [clip('a', 's1', 0, 2), clip('b', 's2', 0, 10)];
  const ps = planBeatParts([{ clipId: 'a' }, { clipId: 'b', clipOffset: 4 }], clips, [2.5, 2], footage({ s1: { end: 2 }, s2: { end: 20 } }));
  const bs = ps.filter((p) => p.clipId === 'b');
  near(bs[0]!.start, 4);
  near(bs[1]!.start, bs[0]!.end);
  assert.equal(cuts(ps), 1);
});

test('coveringPatch: 컷 경계를 0.05초 비켜도 예전에 지운 Vmake 조각을 다시 쓴다 (재과금 없음)', () => {
  const saved = ['piece_src_a_3.00_3.20.mp4', 'piece_src_a_10.00_1.00.mp4', 'piece_other_3.00_9.00.mp4'];
  const hit = coveringPatch(saved, 'src_a', 3.05, 3.0);
  assert.equal(hit?.f, 'piece_src_a_3.00_3.20.mp4');
  assert.ok(Math.abs((hit?.at ?? 0) - 0.05) < 1e-9);
  assert.equal(coveringPatch(saved, 'src_a', 3.05, 3.5), null); // 조각보다 길면 새로 지운다
  assert.equal(coveringPatch(saved, 'src_a', 2.9, 1), null); // 조각보다 앞에서 시작하면 새로 지운다
  assert.deepEqual(coveringPatch(saved, 'src_a', 10, 1), { f: 'piece_src_a_10.00_1.00.mp4', at: 0 });
});

test('장면 채우기: 모자란 시간에 끼울 장면은 사람이 말하는 장면보다 상품 장면 먼저', () => {
  const clips = [clip('a', 's', 0, 1), clip('talk', 't', 0, 6, { shotType: '인물' }), clip('use', 'u', 0, 6, { shotType: '사용' })];
  const ps = planBeatParts([{ clipId: 'a' }], clips, [3], footage({ s: { end: 1 }, t: { end: 6 }, u: { end: 6 } }));
  near(len(ps), 3);
  assert.ok(!ps.some((p) => p.clipId === 'talk'), JSON.stringify(ps.map((p) => p.clipId)));
});

test('장면 채우기: 다른 모델(lookMatch false) 장면보다 같은 모습 장면 먼저', () => {
  const clips = [clip('a', 's', 0, 1), clip('other', 't', 0, 6, { lookMatch: false }), clip('same', 'u', 0, 6, { lookMatch: true })];
  const ps = planBeatParts([{ clipId: 'a' }], clips, [3], footage({ s: { end: 1 }, t: { end: 6 }, u: { end: 6 } }));
  near(len(ps), 3);
  assert.ok(!ps.some((p) => p.clipId === 'other'), JSON.stringify(ps.map((p) => p.clipId)));
});
