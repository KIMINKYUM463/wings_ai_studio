import test from 'node:test';
import assert from 'node:assert/strict';
import { autoOutReason, keepMinimum } from '../../lib/wings-shopping-v2/clip-text.ts';

const big = [[0, 0, 400, 1000]]; // 40% 글자
test('autoOutReason: 다른 상품 > 글자 많음 > 통과', () => {
  assert.equal(autoOutReason({ hasBurnedText: true, textBoxes: big, offProduct: true }), 'product');
  assert.equal(autoOutReason({ hasBurnedText: true, textBoxes: big }), 'text');
  assert.equal(autoOutReason({ hasBurnedText: true, textBoxes: [[900, 0, 1000, 1000]] }), undefined); // 10%
});

test('keepMinimum: 자동 제외만 글자 적은 것부터 되살리고 사람이 뺀 건 그대로', () => {
  const mk = (o: object) => ({ hasBurnedText: false, textBoxes: [] as number[][], ...o });
  const clips = [
    mk({ excluded: false }), mk({ excluded: false }), mk({ excluded: false }), mk({ excluded: false }),
    mk({ excluded: true }), // 사람이 뺌
    mk({ excluded: true, autoOut: 'product' }),
    mk({ excluded: true, autoOut: 'text', textBoxes: big }),
    mk({ excluded: true, autoOut: 'text', textBoxes: [[0, 0, 200, 1000]] }),
  ];
  keepMinimum(clips, 6);
  assert.deepEqual(clips.map((c) => !c.excluded), [true, true, true, true, false, false, true, true]);
});
