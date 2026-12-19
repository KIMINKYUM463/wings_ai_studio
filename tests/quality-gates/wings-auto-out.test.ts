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
  const mk = (o: { excluded?: boolean; autoOut?: 'text' | 'product'; textBoxes?: number[][] }) => ({ hasBurnedText: false, textBoxes: [] as number[][], ...o });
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

test('keepMinimum: 다른 상품 장면은 모자라도 되살리지 않는다', () => {
  const clips = [{ hasBurnedText: false, textBoxes: [] as number[][], excluded: true, autoOut: 'product' as const }];
  keepMinimum(clips, 6);
  assert.equal(clips[0].excluded, true);
});

test('autoOutReason: 글자 면적이 작아도 설명서·경고 카드 화면은 뺀다', () => {
  const small = [[840, 336, 976, 664]];
  assert.equal(autoOutReason({ hasBurnedText: true, textBoxes: small, shotType: '클로즈업', description: '[클로즈업] 칼날에 손이 베이지 않도록 주의하라는 경고 안내 카드를 비추는 모습' }), 'text');
  assert.equal(autoOutReason({ hasBurnedText: false, textBoxes: [], shotType: '텍스트화면', description: '' }), 'text');
  assert.equal(autoOutReason({ hasBurnedText: true, textBoxes: small, shotType: '사용', description: '[사용] 다지기에 소고기를 넣고 버튼을 눌러 갈아내는 모습' }), undefined);
});

test('ensureBeatClips: 사람이 말하는 장면은 2번까지, 나머지는 상품 장면으로 바꾼다', async () => {
  const { ensureBeatClips } = await import('../../lib/wings-shopping-v2/clip-text.ts');
  const mk = (id: string, shotType: string) => ({ id, sourceId: 's', start: 0, end: 1, description: '', shotType, hasBurnedText: false, quality: 3, textBoxes: [] as number[][] });
  const clips = [mk('t1', '인물'), mk('t2', '인물'), mk('u1', '사용'), mk('u2', '사용')];
  const beats = ['t1', 'u1', 't2', 'u2', 't1', 't2'].map((clipId, i) => ({ id: String(i), text: 'x', clipId }));
  const out = ensureBeatClips(beats, clips as never);
  assert.equal(out.filter((b) => b.clipId!.startsWith('t')).length, 2);
});
