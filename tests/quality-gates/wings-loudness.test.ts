import test from 'node:test';
import assert from 'node:assert/strict';
import { gainToTarget } from '../../lib/wings-shopping-v2/audio/loudness.ts';

test('gainToTarget: 작은 소리는 올리고 큰 소리는 내려 −14 LUFS 에 맞춘다', () => {
  assert.equal(gainToTarget('{\n\t"input_i" : "-21.00",\n\t"input_tp" : "-2.7"'), 7);
  assert.equal(gainToTarget('"input_i" : "-11.50"'), -2.5);
  assert.equal(gainToTarget('"input_i" : "-inf"'), 0); // 무음은 건드리지 않는다
  assert.equal(gainToTarget('no stats'), 0);
});
