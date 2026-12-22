import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOverlayAss, DEFAULT_RENDER_OPTIONS, DEFAULT_RENDER_SUBTITLE, normalizeRenderOptions, subtitleSizePercent, type RenderOptions } from '../../lib/ai-shopping-render/overlay.ts';

const make = (options: Partial<RenderOptions> = {}, subtitle = {}) => buildOverlayAss({
  cues: [{ text: '이거 하나면 끝', start: 0, end: 2 }],
  subtitle: { ...DEFAULT_RENDER_SUBTITLE, ...subtitle },
  options: { ...DEFAULT_RENDER_OPTIONS, ...options },
  width: 1080, height: 1920, total: 10,
});

test('안내 문구 셋은 기본으로 들어가고 따로 끌 수 있다', () => {
  const marks = { adTag: /\[광고\]/, adBanner: /쿠팡 파트너스/, aiTag: /AI 생성 영상 포함/ };
  for (const re of Object.values(marks)) assert.match(make(), re);
  for (const off of Object.keys(marks) as (keyof typeof marks)[]) {
    for (const [k, re] of Object.entries(marks)) (k === off ? assert.doesNotMatch : assert.match)(make({ [off]: false }), re);
  }
});

test('영상 내내 뜨던 상단 제목은 넣지 않는다', () => {
  assert.doesNotMatch(make(), /,Head,|Style: Head/);
});

test('자막 색·위치는 편집 화면에서 고른 값을 따른다', () => {
  const ass = make({}, { color: '#FF6B00', xPercent: 30, yPercent: 15 });
  assert.match(ass, /\\pos\(324,288\)/);
  assert.match(ass, /\\1c&H006BFF&/);
  assert.match(make({}, { shadow: null }), /^(?!.*\\xshad)/s);
});

test('긴 자막은 화면 폭 안에 들어가게 줄인다', () => {
  for (const n of [5, 12, 20, 40]) assert.ok(subtitleSizePercent(82, '가'.repeat(n)) * n <= 92.01);
});

test('저장된 값이 없거나 이상하면 기본값을 쓴다', () => {
  assert.deepEqual(normalizeRenderOptions(undefined), DEFAULT_RENDER_OPTIONS);
  assert.deepEqual(normalizeRenderOptions({ adTag: false, aiTag: 'x' as never }), { ...DEFAULT_RENDER_OPTIONS, adTag: false });
});
