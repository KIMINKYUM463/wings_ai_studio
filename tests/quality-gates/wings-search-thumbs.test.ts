import test from 'node:test';
import assert from 'node:assert/strict';
import { fixThumbUrl, freshThumbUrl, tiktokPageCover } from '../../lib/wings-shopping-v2/search/thumbnails.ts';

test('썸네일 주소: 샤오홍슈 HEIF 는 jpg 로, http 는 https 로 바꾼다', () => {
  assert.equal(
    fixThumbUrl('http://sns-na-i11.xhscdn.com/abc?imageView2/2/w/608/format/heif/q/56|imageMogr2/strip'),
    'https://sns-na-i11.xhscdn.com/abc?imageView2/2/w/608/format/jpg/q/56|imageMogr2/strip',
  );
  // 다른 사이트 주소의 format/heif 는 건드리지 않는다
  assert.equal(fixThumbUrl('https://p3-sign.douyinpic.com/x/format/heif/y'), 'https://p3-sign.douyinpic.com/x/format/heif/y');
});

test('만료된 유튜브 썸네일은 영상 번호로 새 주소를 만든다', async () => {
  assert.equal(await freshThumbUrl('https://www.youtube.com/shorts/AbCdEf12345'), 'https://i.ytimg.com/vi/AbCdEf12345/hqdefault.jpg');
  assert.equal(await freshThumbUrl('https://www.youtube.com/watch?v=AbCdEf12345'), 'https://i.ytimg.com/vi/AbCdEf12345/hqdefault.jpg');
  assert.equal(await freshThumbUrl('https://youtu.be/AbCdEf12345'), 'https://i.ytimg.com/vi/AbCdEf12345/hqdefault.jpg');
  assert.equal(await freshThumbUrl('https://www.xiaohongshu.com/explore/123'), undefined);
});

test('틱톡 영상 페이지에서 표지 주소를 읽는다', () => {
  const html = '<script>{"id":"1","cover":"https:\\u002F\\u002Fp16-common-sign.tiktokcdn-us.com\\u002Fobj\\u002Fa.jpeg?x-expires=1\\u0026s=2","x":1}</script>';
  assert.equal(tiktokPageCover(html), 'https://p16-common-sign.tiktokcdn-us.com/obj/a.jpeg?x-expires=1&s=2');
  assert.equal(tiktokPageCover('<html></html>'), undefined);
});

test('더우인·틱톡: bit_rate 목록에서 가장 큰 H.264 주소를 먼저 고른다', async () => {
  const { bestBitRates } = await import('../../lib/wings-shopping-v2/search/bit-rate.ts');
  const p = (w: number, h: number, url: string) => ({ width: w, height: h, url_list: [url] });
  const picked = bestBitRates([
    { gear_name: 'normal_720_0', bit_rate: 1_000_000, play_addr: p(720, 1280, 'a720') },
    { gear_name: 'bytevc1_1080_0', is_bytevc1: 1, bit_rate: 2_000_000, play_addr: p(1080, 1920, 'hevc1080') },
    { gear_name: 'normal_1080_0', bit_rate: 2_500_000, play_addr: p(1080, 1920, 'a1080') },
  ]) as { url_list: string[] }[];
  assert.deepEqual(picked.map((x) => x.url_list[0]), ['a1080', 'a720']);
  assert.deepEqual(bestBitRates(undefined), []);
});
