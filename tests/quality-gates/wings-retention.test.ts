import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { purgeExpiredProjects, schedulePurge, touchProject } from '../../lib/wings-shopping-v2/retention.ts';
import { V2_PURGE_STARTS_AT } from '../../lib/wings-shopping-v2/retention-policy.ts';

const DAY = 86_400_000;
const START = Date.parse(V2_PURGE_STARTS_AT);
const NOW = START + 30 * DAY;

function setup() {
  const projectsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wings-keep-'));
  const age = (file: string, days: number) => fs.utimesSync(file, new Date(NOW - days * DAY), new Date(NOW - days * DAY));
  const add = (id: string, days: number, extra: Record<string, unknown> = {}) => {
    const dir = path.join(projectsRoot, id);
    fs.mkdirSync(path.join(dir, 'render'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify({ id, ...extra }));
    fs.writeFileSync(path.join(dir, 'render', 'a.mp4'), 'video');
    age(path.join(dir, 'project.json'), days);
    age(path.join(dir, 'render', 'a.mp4'), days);
    return dir;
  };
  const left = () => fs.readdirSync(projectsRoot).sort();
  const purge = (o: Partial<Parameters<typeof purgeExpiredProjects>[0]> = {}) =>
    purgeExpiredProjects({ projectsRoot, isBusy: () => false, now: NOW, ...o });
  return { projectsRoot, add, age, left, purge };
}

test('보관: 7일 지난 것만 지우고, 무료판도 같은 규칙을 쓴다', async () => {
  const s = setup();
  s.add('old', 7.1, { ownerId: 'user-1' });
  s.add('old-lite', 7.1, { ownerId: 'lite-00000000-0000-0000-0000-000000000000' });
  s.add('new', 6.9, { ownerId: 'user-1' });
  s.add('new-lite', 6.9, { ownerId: 'lite-00000000-0000-0000-0000-000000000000' });
  const r = await s.purge();
  assert.deepEqual(r.deleted.sort(), ['old', 'old-lite']);
  assert.deepEqual(s.left(), ['new', 'new-lite']);
});

test('보관: 만든 지 오래됐어도 안의 파일이 최근에 바뀌었으면 남긴다', async () => {
  const s = setup();
  s.age(path.join(s.add('edited', 30), 'render', 'a.mp4'), 1);
  assert.deepEqual((await s.purge()).deleted, []);
});

test('보관: 작업이 돌고 있으면 남긴다', async () => {
  const s = setup();
  s.add('busy', 30);
  assert.deepEqual((await s.purge({ isBusy: (id) => id === 'busy' })).deleted, []);
});

test('보관: 시작일 전에는 아무것도 지우지 않는다', async () => {
  const s = setup();
  s.add('ancient', 60);
  assert.deepEqual((await s.purge({ now: START - 1000 })).deleted, []);
  assert.deepEqual(s.left(), ['ancient']);
});

test('보관: 원본과 해외판은 한 묶음으로 남기거나 지운다', async () => {
  const s = setup();
  s.add('ko', 30);
  s.add('en', 2, { localizedFrom: 'ko' });
  s.add('ko2', 30);
  s.add('en2', 20, { localizedFrom: 'ko2' });
  s.add('orphan', 20, { localizedFrom: 'gone' });
  await s.purge();
  assert.deepEqual(s.left(), ['en', 'ko']);
});

test('보관: 해외판과 같이 쓰는 원본 영상(하드링크)은 다른 프로젝트를 지워도 남는다', async () => {
  const s = setup();
  const a = s.add('a', 30);
  const b = s.add('b', 1);
  fs.linkSync(path.join(a, 'render', 'a.mp4'), path.join(b, 'shared.mp4'));
  await s.purge();
  assert.deepEqual(s.left(), ['b']);
  assert.equal(fs.readFileSync(path.join(b, 'shared.mp4'), 'utf8'), 'video');
});

test('보관: 읽을 수 없는 폴더와 다른 파일은 건드리지 않는다', async () => {
  const s = setup();
  fs.writeFileSync(path.join(s.add('broken', 30), 'project.json'), '{');
  s.age(path.join(s.projectsRoot, 'broken', 'project.json'), 30);
  fs.mkdirSync(path.join(s.projectsRoot, 'no-json'));
  fs.writeFileSync(path.join(s.projectsRoot, 'structures.json'), '[]');
  assert.deepEqual((await s.purge()).deleted, []);
  assert.equal(s.left().length, 3);
});

test('보관: 열어 보면 기간이 다시 7일로 늘어난다', async () => {
  const s = setup();
  await touchProject(s.add('opened', 30), NOW);
  await touchProject(path.join(s.projectsRoot, 'missing'), NOW); // 없는 프로젝트여도 오류 없음
  assert.deepEqual((await s.purge()).deleted, []);
});

test('보관: 모의 실행은 세기만 하고, 한 번에 지우는 개수를 지킨다', async () => {
  const s = setup();
  for (let i = 0; i < 5; i++) s.add(`p${i}`, 30);
  assert.equal((await s.purge({ dryRun: true })).deleted.length, 5);
  assert.equal(s.left().length, 5);
  assert.equal((await s.purge({ limit: 2 })).deleted.length, 2);
  assert.equal(s.left().length, 3);
});

test('보관: 정리는 1시간에 한 번만 돈다', async () => {
  const s = setup();
  const o = { projectsRoot: s.projectsRoot, isBusy: () => false, now: NOW };
  const first = schedulePurge(o, NOW);
  assert.ok(first);
  assert.equal(schedulePurge(o, NOW), null);
  await first;
  assert.equal(schedulePurge(o, NOW + 1000), null);
  assert.ok(schedulePurge(o, NOW + 3_600_001));
});
