import test from 'node:test';
import assert from 'node:assert/strict';
import { extractLinks, normalizeLink, readLinks, readStartUrl, xhsSearchUrl } from '../../lib/wings-shopping-v2/search/links.ts';

test('링크 추가: 앱 공유 문구(중국어 섞임)에서 링크만 뽑는다', () => {
  const dy = '7.43 复制打开抖音，看看【小王的作品】削苹果神器太好用了 # 好物 https://v.douyin.com/iRNBho6u/ GiC:/ 08/20 a@a.Nj';
  assert.deepEqual(extractLinks(dy), ['https://v.douyin.com/iRNBho6u/']);
  const xhs = '【这个削皮器绝了 - 小红书】 😆 AbCdEf 😆 http://xhslink.com/a/Zx9yQw1，复制本条信息，打开【小红书】App查看精彩内容！';
  assert.deepEqual(extractLinks(xhs), ['http://xhslink.com/a/Zx9yQw1']);
  // https 없이 붙여 넣어도, 여러 줄이어도
  assert.deepEqual(extractLinks('xhslink.com/m/AbC12\nhttps://youtu.be/dQw4w9WgXcQ\nhttps://youtu.be/dQw4w9WgXcQ'), ['https://xhslink.com/m/AbC12', 'https://youtu.be/dQw4w9WgXcQ']);
  assert.deepEqual(extractLinks('링크 없음'), []);
  // 한국어가 섞여도, 띄어쓰기 없이 바로 붙어도 링크만
  assert.deepEqual(extractLinks('캐리어 바퀴 커버 추천! http://xhslink.com/o/AbC123xYz 복사 후 샤오홍슈에서 확인하세요'), ['http://xhslink.com/o/AbC123xYz']);
  assert.deepEqual(extractLinks('이거http://xhslink.com/o/AbC123xYz복사 후 보기'), ['http://xhslink.com/o/AbC123xYz']);
  assert.deepEqual(extractLinks('https://www.rednote.com/explore/6ad0dbbc0000000018010181?xsec_token=TOK%3D에서 보기'), ['https://www.rednote.com/explore/6ad0dbbc0000000018010181?xsec_token=TOK%3D']);
});

test('샤오홍슈에서 직접 찾기: 중국어 검색어를 넣은 검색 화면을 연다', () => {
  const u = new URL(xhsSearchUrl(' 行李箱轮子保护套 & 家用 '));
  assert.equal(u.origin + u.pathname, 'https://www.rednote.com/search_result');
  assert.equal(u.searchParams.get('keyword'), '行李箱轮子保护套 & 家用');
});

test('링크 추가: 플랫폼별 주소를 쓰는 모양으로 바꾼다', () => {
  assert.deepEqual(normalizeLink('https://www.iesdouyin.com/share/video/7381234567890123456/?region=CN&mid=1'), { platform: 'douyin', url: 'https://www.douyin.com/video/7381234567890123456' });
  assert.deepEqual(normalizeLink('https://www.douyin.com/user/abc?modal_id=7381234567890123456'), { platform: 'douyin', url: 'https://www.douyin.com/video/7381234567890123456' });
  assert.deepEqual(normalizeLink('https://www.xiaohongshu.com/discovery/item/66a1b2c3d4e5f60718293a4b?app_platform=ios&xsec_token=CBab%3D&xsec_source=app_share'),
    { platform: 'xiaohongshu', url: 'https://www.xiaohongshu.com/explore/66a1b2c3d4e5f60718293a4b?xsec_token=CBab%3D' });
  assert.deepEqual(normalizeLink('https://www.tiktok.com/@shop.kr/video/7381234567890123456?is_from_webapp=1'), { platform: 'tiktok', url: 'https://www.tiktok.com/@shop.kr/video/7381234567890123456' });
  assert.deepEqual(normalizeLink('https://www.instagram.com/reels/C8abc_12/?igsh=x'), { platform: 'instagram', url: 'https://www.instagram.com/reel/C8abc_12/' });
  assert.deepEqual(normalizeLink('https://youtube.com/shorts/dQw4w9WgXcQ?si=1'), { platform: 'youtube', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' });
  // 샤오홍슈 해외판(rednote) 공유 문구 그대로
  const red = '74 [啊啊啊 | rednote - 나만의 라이프스타일을 발견하고 공유하세요] J3OnFt51VXSVeEf https://www.rednote.com/discovery/item/6ad0dbbc0000000018010181?source=webshare&xsec_token=ABUB=&xsec_source=pc_share';
  assert.deepEqual(extractLinks(red).map(normalizeLink), [{ platform: 'xiaohongshu', url: 'https://www.xiaohongshu.com/explore/6ad0dbbc0000000018010181?xsec_token=ABUB%3D' }]);
  // 영상 화면이 아닌 링크는 못 쓴다
  assert.equal(normalizeLink('https://www.douyin.com/user/MS4wLjABAAAA'), null);
  assert.equal(normalizeLink('https://www.xiaohongshu.com/user/profile/5f1'), null);
  assert.equal(normalizeLink('https://www.coupang.com/vp/products/1'), null);
});

test('링크 추가: 짧은 링크는 따라가서 바꾸고, 못 쓰는 링크는 이유를 알려 준다', async () => {
  const real = globalThis.fetch;
  const opened: string[] = [];
  globalThis.fetch = (async (url: string) => {
    opened.push(String(url));
    if (String(url).includes('v.douyin.com')) return new Response(null, { status: 302, headers: { location: 'https://www.iesdouyin.com/share/video/7381234567890123456/?region=CN' } });
    if (String(url).includes('xhslink.com/a/ok')) return new Response(null, { status: 307, headers: { location: 'https://www.xiaohongshu.com/discovery/item/66a1b2c3d4e5f60718293a4b?xsec_token=T1' } });
    return new Response('없음', { status: 404 });
  }) as typeof fetch;
  try {
    const r = await readLinks('3.07 复制打开抖音 https://v.douyin.com/iRNBho6u/ 看看\nhttp://xhslink.com/a/ok\nhttp://xhslink.com/a/broken\nhttps://www.douyin.com/user/x\nhttps://www.coupang.com/vp/products/1\nhttps://v.douyin.com/iRNBho6u/');
    assert.deepEqual(r.good, [
      { platform: 'douyin', url: 'https://www.douyin.com/video/7381234567890123456' },
      { platform: 'xiaohongshu', url: 'https://www.xiaohongshu.com/explore/66a1b2c3d4e5f60718293a4b?xsec_token=T1' },
    ]);
    assert.equal(r.failed.length, 3);
    assert.match(r.failed[0]!.reason, /짧은 링크를 열지 못했어요/);
    assert.match(r.failed[1]!.reason, /영상 화면의 링크가 아니에요/);
    assert.match(r.failed[2]!.reason, /넣을 수 있어요/);
    // 짧은 링크 주소만 열었다 (다른 사이트는 열지 않음)
    assert.ok(opened.every((u) => /v\.douyin\.com|xhslink\.com/.test(u)));
  } finally {
    globalThis.fetch = real;
  }
  const none = await readLinks('그냥 글');
  assert.equal(none.good.length, 0);
  assert.match(none.failed[0]!.reason, /링크를 찾지 못했어요/);
});

test('첫 화면: 샤오홍슈 공유 문구·짧은 링크·해외판 주소를 영상 주소로 바꾸고 다른 주소는 그대로 쓴다', async (t) => {
  const id = '6ad0dbbc0000000018010181';
  const real = `https://www.xiaohongshu.com/explore/${id}?xsec_token=ABUB%3D`;
  const red = `https://www.rednote.com/discovery/item/${id}?source=webshare&xsec_token=ABUB=&xsec_source=pc_share`;
  assert.equal(await readStartUrl(red), real);
  assert.equal(await readStartUrl(`74 [rednote - 공유] J3OnFt ${red}`), real);
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 302, headers: { location: red } }));
  assert.equal(await readStartUrl('【削皮器】 http://xhslink.com/a/Zx9yQw1，复制本条信息'), real);
  for (const same of ['https://youtube.com/shorts/dQw4w9WgXcQ?si=1', 'https://vt.tiktok.com/ZSabc/', 'https://www.instagram.com/reel/C8abc_12/?igsh=x', 'https://example.com/a.mp4'])
    assert.equal(await readStartUrl(` ${same} `), same);
  assert.equal(await readStartUrl('링크 없음'), null);
});

test('샤오홍슈 해외판 주소에서도 영상 번호를 찾는 곳이 빠지지 않음', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const dir = new URL('../../lib/wings-shopping-v2/', import.meta.url);
  for (const f of readdirSync(dir, { recursive: true }) as string[]) {
    if (!f.endsWith('.ts')) continue;
    const src = readFileSync(new URL(f.replaceAll('\\', '/'), dir), 'utf8');
    assert.ok(!src.includes('(^|\\.)xiaohongshu\\.com$'), `${f} 가 rednote.com 을 모름`);
  }
});

test('샤오홍슈: 검색 결과·프로필·404 화면에서 복사한 주소도 같은 영상으로 읽고, 프로필 주소는 거절한다', () => {
  const id = '6ad0dbbc0000000018010181';
  const want = `https://www.xiaohongshu.com/explore/${id}?xsec_token=AB%3D`;
  for (const host of ['www.xiaohongshu.com', 'www.rednote.com'])
    for (const path of [`explore/${id}`, `discovery/item/${id}`, `search_result/${id}`, `user/profile/5f1234567890abcdef123456/${id}`])
      assert.equal(normalizeLink(`https://${host}/${path}?xsec_token=AB=&xsec_source=pc_search`)?.url, want, path);
  for (const to of [`https://www.xiaohongshu.com/explore/${id}?xsec_token=AB=`, `/explore/${id}?xsec_token=AB=`])
    assert.equal(normalizeLink(`https://www.xiaohongshu.com/404?source=/404/sec&redirectPath=${encodeURIComponent(to)}`)?.url, want);
  assert.equal(normalizeLink('https://www.xiaohongshu.com/user/profile/5f1234567890abcdef123456'), null);
  assert.equal(normalizeLink('https://www.xiaohongshu.com/search_result?keyword=abc'), null);
});
