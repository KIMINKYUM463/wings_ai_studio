import test from 'node:test';
import assert from 'node:assert/strict';
import { wrapLine } from '../../lib/wings-shopping-v2/ai/schemas.ts';

test('wrapLine: 끝에 한두 글자만 떨어지지 않게 고르게 나눈다', () => {
  const two = wrapLine('팔 빠질 뻔한 적 무조건 있음', 14);
  assert.equal(two.length, 2);
  for (const l of two) assert.ok([...l].length >= 6, l);
  assert.deepEqual(wrapLine('짧은 줄', 14), ['짧은 줄']);
  for (const l of wrapLine('수동 다지기 줄 당기다가 팔 빠질 뻔한 적 무조건 있음', 14)) assert.ok([...l].length <= 14 && [...l].length >= 4, l);
  assert.deepEqual(wrapLine('가나다라마바사아자차카타파하거너', 14), ['가나다라마바사아자차카타파하', '거너']); // 긴 어절은 그대로 자름
});
