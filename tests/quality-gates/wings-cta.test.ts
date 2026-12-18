import test from 'node:test';
import assert from 'node:assert/strict';
import { motionCallouts } from '../../lib/wings-shopping-v2/motion/ass.ts';

test('a feature line with "고정돼서" is not a purchase CTA when roles exist', () => {
  const beats = [
    { start: 0, end: 2, text: '끈 하나로 끝', role: 'hook' },
    { start: 2, end: 4, text: '구멍에 완벽히 고정돼서', role: 'feature' },
    { start: 4, end: 6, text: '직접 확인해봤더니 정말', role: 'twist' },
    { start: 6, end: 8, text: '러너 필수템임', role: 'social_proof' },
  ];
  const cta = motionCallouts(beats, true).filter((c) => c.kind === 'cta');
  assert.deepEqual(cta.map((c) => c.start), [6]); // 마지막 장면만
});

test('without roles, CTA words still trigger the pill', () => {
  const beats = [
    { start: 0, end: 2, text: '이거 보세요' },
    { start: 2, end: 4, text: '링크는 댓글에' },
    { start: 4, end: 6, text: '끝' },
  ];
  assert.ok(motionCallouts(beats, true).some((c) => c.kind === 'cta' && c.start === 2));
});

test('without roles, a mid-video "확인해 보세요" is not a CTA', () => {
  const beats = Array.from({ length: 6 }, (_, i) => ({ start: i * 2, end: i * 2 + 2, text: i === 2 ? '압축되는 거 눈으로 확인해 보세요' : `장면 ${i}` }));
  const cta = motionCallouts(beats, true).filter((c) => c.kind === 'cta');
  assert.deepEqual(cta.map((c) => c.start), [10]);
});
