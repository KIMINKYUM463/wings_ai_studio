import test from 'node:test';
import assert from 'node:assert/strict';
import { autoLooks, lookFilter, lookStyle } from '../../lib/wings-shopping-v2/clip-look.ts';

test('lookFilter: 확대는 크기를 유지한 채 가운데를 키우고, 색은 필터를 붙인다', () => {
  assert.equal(lookFilter(undefined, 1080, 1920), '');
  assert.equal(lookFilter({ color: 'none', zoom: 1 }, 1080, 1920), '');
  assert.equal(lookFilter({ zoom: 1.15 }, 1080, 1920), 'scale=1242:2208,crop=1080:1920');
  assert.match(lookFilter({ color: 'vivid' }, 1080, 1920), /^eq=/);
  assert.equal(lookFilter({ zoom: 9 }, 100, 100), 'scale=150:150,crop=100:100'); // 최대 1.5배
});

test('lookStyle·autoLooks: 미리보기에 반전·확대·색이 같이 들어가고, 자동은 이웃 장면끼리 다르다', () => {
  assert.deepEqual(lookStyle({ flip: true, look: { zoom: 1.08 } }), { transform: 'scale(1.08) scaleX(-1)' });
  assert.equal(lookStyle({}), undefined);
  const a = autoLooks(['a', 'b', 'c']);
  assert.notDeepEqual(a.a, a.b);
  assert.ok(Object.values(a).every((l) => (l.zoom ?? 1) > 1));
});
