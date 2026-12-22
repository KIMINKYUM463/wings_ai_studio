import test from 'node:test';
import assert from 'node:assert/strict';
import { applyVideoFit } from '../../lib/wings-shopping-v2/templates/video-fit.ts';
import { affiliateOf, disclosureLines, overlayChoices, screenAffiliate } from '../../lib/wings-shopping-v2/publish/disclosure.ts';

const text = (slot: string, y: number) => ({ kind: 'text', slot, x: 540, y });
const base = { video: { x: 0, y: 380, w: 1080, h: 1240 }, layers: [text('title1', 165), text('comment', 1720), text('footer', 1780)] };
const slots = (t: { layers: { slot?: unknown }[] }) => t.layers.map((l) => l.slot);

test('하단 고정 글자는 영상 크기 설정과 상관없이 뺀다', () => {
  for (const fit of ['default', 'square', 'fill', undefined]) assert.deepEqual(slots(applyVideoFit(base, fit)), ['title1']);
});

test('글자가 빠진 빈 띠는 함께 빼고, 액자 틀과 여행 가격은 남긴다', () => {
  const strip = { kind: 'rect', x: 0, y: 1650, w: 1080, h: 100 };
  const frame = { kind: 'rect', x: 70, y: 1620, w: 940, h: 180 };
  const t = { ...base, layers: [strip, frame, ...base.layers, text('price', 1700)] };
  assert.deepEqual(applyVideoFit(t).layers, [frame, base.layers[0], text('price', 1700)]);
});

test('안내 문구 셋은 기본으로 들어가고, 끈 것만 빠진다', () => {
  assert.deepEqual(overlayChoices({}), { banner: true, tag: true, cta: true });
  assert.deepEqual(overlayChoices({ publish: { showCta: false } }), { banner: true, tag: true, cta: false });
  assert.deepEqual(overlayChoices({ publish: { onScreen: false } }), { banner: false, tag: false, cta: true });
  assert.equal(affiliateOf({}), 'coupang');
  assert.equal(affiliateOf({ mode: 'travel' }), 'other');
  assert.equal(affiliateOf({ publish: { affiliate: 'none' } }), 'none');
  // 업로드 글에 광고 문구를 안 넣어도, 화면 문구는 버튼만 따른다
  assert.equal(screenAffiliate({ publish: { affiliate: 'none' } }), 'coupang');
  assert.equal(screenAffiliate({ publish: { affiliate: 'sponsored' } }), 'sponsored');
});

test('초반 배너와 [광고] 표시를 따로 넣고 뺀다', () => {
  const make = (showBanner: boolean, showTag: boolean) => disclosureLines({ affiliate: 'coupang', aiUsed: true, total: 30, showBanner, showTag }).join('\n');
  assert.match(make(true, false), /쿠팡 파트너스/);
  assert.doesNotMatch(make(true, false), /\[광고\]|AI 생성/);
  assert.doesNotMatch(make(false, true), /쿠팡 파트너스/);
  assert.match(make(false, true), /\[광고\]/);
  assert.equal(make(false, false), '');
});
