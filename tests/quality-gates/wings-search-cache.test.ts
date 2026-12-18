import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// 보관함 폴더를 임시 폴더로 (모듈을 불러오기 전에 정해야 한다)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wings-cache-'));
process.env.WINGS_SHOPPING_V2_DATA_DIR = path.join(tmp, 'data');
const { cachedSearch } = await import('../../lib/wings-shopping-v2/search/result-cache.ts');

const row = (url: string) => ({ platform: 'douyin' as const, url, title: 't' });

test('검색 보관함: 같은 검색어는 두 번째부터 유료 검색을 부르지 않는다', async () => {
  let calls = 0;
  const run = async () => { calls++; return [row('https://www.douyin.com/video/1')]; };
  await cachedSearch('tikhub:douyin', '拼接地垫', run);
  const again = await cachedSearch('tikhub:douyin', ' 拼接地垫 ', run);
  assert.equal(calls, 1);
  assert.equal(again[0]?.url, 'https://www.douyin.com/video/1');
});

test('검색 보관함: 실패와 빈 결과는 보관하지 않아 「다시 찾기」 때 다시 시도한다', async () => {
  let calls = 0;
  const fail = async () => { calls++; throw new Error('TikHub 400'); };
  await assert.rejects(cachedSearch('tikhub:xiaohongshu', 'a', fail));
  await assert.rejects(cachedSearch('tikhub:xiaohongshu', 'a', fail));
  const empty = async () => { calls++; return []; };
  await cachedSearch('tikhub:xiaohongshu', 'b', empty);
  await cachedSearch('tikhub:xiaohongshu', 'b', empty);
  assert.equal(calls, 4);
});

test('검색 보관함: 플랫폼이 다르면 따로 보관한다', async () => {
  let calls = 0;
  const run = async () => { calls++; return [row(`https://x/${calls}`)]; };
  await cachedSearch('youtube', 'mat', run);
  await cachedSearch('web:tiktok.com', 'mat', run);
  assert.equal(calls, 2);
});
