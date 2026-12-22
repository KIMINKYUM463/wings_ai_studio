import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyYoutubeError, downloadByRoutes, maskProxy, newRouteState, pickRoutes, YoutubeDownloadError } from '../../lib/wings-shopping-v2/media/youtube-route.ts';

const BOT = 'python 실패 (code 1): ERROR: [youtube] FUTZE-yw7R4: Sign in to confirm you’re not a bot. This helps protect our community.';
const AUTH = "ERROR: Unable to download API page: ('Unable to connect to proxy', OSError('Tunnel connection failed: 407 Proxy Authentication Required'))";
const MIN = 60_000;

/** 가짜 시계: sleep 하면 시간만 흐른다 */
function setup() {
  let t = 1_000_000;
  const logs: string[] = [];
  const sleeps: number[] = [];
  const state = newRouteState();
  const opts = { paced: true, state, now: () => t, sleep: async (ms: number) => { sleeps.push(ms); t += ms; }, log: (m: string) => { logs.push(m); } };
  return { opts, state, logs, sleeps, now: () => t, pass: (ms: number) => { t += ms; } };
}

test('유튜브 오류 구분', () => {
  assert.equal(classifyYoutubeError(BOT), 'blocked');
  assert.equal(classifyYoutubeError('HTTP Error 429: Too Many Requests'), 'blocked');
  assert.equal(classifyYoutubeError(AUTH), 'proxy');
  assert.equal(classifyYoutubeError('ERROR: [youtube] x: Private video. Sign in if you have been granted access'), 'gone');
  assert.equal(classifyYoutubeError('Sign in to confirm your age'), 'gone');
  assert.equal(classifyYoutubeError('python 실패 (code null): '), 'other');
});

test('서버 직접이 되면 우회 주소를 쓰지 않는다', async () => {
  const { opts } = setup();
  const tried: string[] = [];
  assert.equal(await downloadByRoutes(['p1', 'p2'], async (p) => { tried.push(p); return 'ok'; }, opts), 'ok');
  assert.deepEqual(tried, ['']);
});

test('막힌 길은 쉬고, 되는 길만 다시 쓰고, 시간이 지나면 서버 직접부터 다시 쓴다', async () => {
  const s = setup();
  let tried: string[] = [];
  const attempt = async (p: string) => {
    tried.push(p);
    if (p === '') throw new Error(BOT);
    if (p === 'bad') throw new Error(AUTH);
    return p;
  };
  assert.equal(await downloadByRoutes(['bad', 'good'], attempt, s.opts), 'good');
  assert.equal(tried[0], '');
  s.state.restUntil.set('bad', s.now() + 6 * 60 * MIN);
  tried = [];
  await downloadByRoutes(['bad', 'good'], attempt, s.opts);
  assert.deepEqual(tried, ['good']);
  s.pass(16 * MIN);
  assert.deepEqual(pickRoutes(['bad', 'good'], s.state, s.now()), ['', 'good']);
});

test('우회 주소는 영상 하나에 3개까지, 다 막히면 쉬운 안내를 주고 쉬는 동안 접속하지 않는다', async () => {
  const s = setup();
  let calls = 0;
  const attempt = async () => { calls++; throw new Error(BOT); };
  const fail = (e: unknown) => e instanceof YoutubeDownloadError && e.kind === 'blocked' && /잠시 접속을 막았어요/.test(e.message) && !/Sign in/.test(e.message);
  await assert.rejects(downloadByRoutes(['a', 'b', 'c', 'd', 'e'], attempt, s.opts), fail);
  assert.equal(calls, 4);
  await assert.rejects(downloadByRoutes(['a', 'b', 'c', 'd', 'e'], attempt, s.opts), fail);
  assert.equal(calls, 6);
  const sleeps = s.sleeps.length;
  await assert.rejects(downloadByRoutes(['a', 'b', 'c', 'd', 'e'], attempt, s.opts), fail);
  assert.equal(calls, 6);
  assert.equal(s.sleeps.length, sleeps);
});

test('받을 수 없는 영상이면 다른 길을 시도하지 않고, 길을 쉬게 하지도 않는다', async () => {
  const s = setup();
  let calls = 0;
  await assert.rejects(downloadByRoutes(['a'], async () => { calls++; throw new Error('Private video'); }, s.opts), (e: unknown) => e instanceof YoutubeDownloadError && e.kind === 'gone');
  assert.equal(calls, 1);
  assert.equal(s.state.restUntil.size, 0);
});

test('공용 서버: 한 번에 하나씩, 5~10초 간격으로 받고 앞 작업이 실패해도 이어진다', async () => {
  const s = setup();
  let running = 0;
  let most = 0;
  const job = (fail: boolean) => downloadByRoutes([], async () => {
    most = Math.max(most, ++running);
    await new Promise((r) => setTimeout(r, 5));
    running--;
    if (fail) throw new Error('네트워크 오류');
    return 'ok';
  }, s.opts);
  const res = await Promise.allSettled([job(false), job(true), job(false)]);
  assert.deepEqual(res.map((r) => r.status), ['fulfilled', 'rejected', 'fulfilled']);
  assert.equal(most, 1);
  assert.equal(s.sleeps.length, 2);
  assert.ok(s.sleeps.every((ms) => ms >= 5_000 && ms <= 10_000));
});

test('로그에 우회 주소의 아이디·비밀번호를 남기지 않는다', async () => {
  const s = setup();
  const proxy = 'http://user:secret@1.2.3.4:80';
  assert.equal(maskProxy(proxy), 'http://***@1.2.3.4:80');
  await assert.rejects(downloadByRoutes([proxy], async (p) => { throw new Error(`fail ${p}`); }, s.opts));
  assert.equal(s.logs.length, 2);
  assert.ok(!s.logs.join().includes('secret'));
});
