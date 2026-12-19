import test from 'node:test';
import assert from 'node:assert/strict';
import { dropAskBeats } from '../../lib/wings-shopping-v2/clip-text.ts';

test('마무리 없음: 끝의 댓글·링크 안내 문장은 빼고 앞 문장은 둔다', () => {
  const b = (text: string) => ({ text, clipId: null });
  const out = dropAskBeats([b('접으면 틈새에 쏙 들어감'), b('꿀템 정보 필요하면 댓글에 카트 남겨주셈')]);
  assert.deepEqual(out.map((x) => x.text), ['접으면 틈새에 쏙 들어감']);
  assert.equal(dropAskBeats([b('댓글 반응이 뜨거웠음'), b('이제 장보기가 즐거워짐')]).length, 2);
});
