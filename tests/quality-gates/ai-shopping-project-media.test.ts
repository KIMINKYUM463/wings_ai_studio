import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MAX_PROJECT_SAVE_BYTES,
  ProjectSaveError,
  assertProjectSaveSize,
  describeProjectSaveError,
  dropDeadBlobUrls,
  replaceInlineMedia,
} from '../../lib/ai-shopping-project-media.ts';

const png = (size: number, fill = 1) => `data:image/png;base64,${Buffer.alloc(size, fill).toString('base64')}`;

test('프로젝트 저장: 장면 이미지 6장과 썸네일이 있어도 주소만 저장돼 한도 안에 든다', async () => {
  const scenes = Array.from({ length: 6 }, (_, i) => png(300_000, i + 1));
  const thumb = png(3_000_000, 99);
  const project = {
    imageUrls: scenes,
    storyboardScenes: scenes.map((url) => ({ narration: '대사', imageUrl: url, aiImageUrl: url, videoUrl: undefined })),
    thumbnailUrl: thumb,
    thumbnailImages: [{ url: thumb, isCustom: false }],
    thumbnailStudioDesign: { backgroundUrl: scenes[0], elements: [] },
    bgmUrl: '/bgm/a.mp3',
  };
  assert.throws(() => assertProjectSaveSize(project), ProjectSaveError);

  const uploaded: string[] = [];
  const cache = new Map<string, string>();
  const upload = async (blob: Blob) => {
    uploaded.push(blob.type);
    return `https://cdn.test/${uploaded.length}.png`;
  };
  const first = await replaceInlineMedia(project, upload, cache);
  assert.equal(uploaded.length, 7, '같은 이미지는 한 번만 올린다');
  assert.equal(first.failed + first.lost, 0);
  assert.doesNotMatch(JSON.stringify(first.data), /data:|blob:/);
  assert.doesNotThrow(() => assertProjectSaveSize(first.data));
  assert.equal(first.data.imageUrls[2], first.data.storyboardScenes[2].aiImageUrl);
  assert.equal(first.data.bgmUrl, '/bgm/a.mp3');
  assert.equal(project.thumbnailUrl, thumb, '화면 상태는 바꾸지 않는다');

  await replaceInlineMedia(project, upload, cache);
  assert.equal(uploaded.length, 7, '다음 저장 때 다시 올리지 않는다');
});

test('프로젝트 저장: 줌인 영상(blob:)도 올리고, 사라진 blob: 은 비운다', async () => {
  const live = URL.createObjectURL(new Blob(['video'], { type: 'video/webm' }));
  const dead = URL.createObjectURL(new Blob(['x']));
  URL.revokeObjectURL(dead);
  const r = await replaceInlineMedia({ clips: [live, dead] }, async (b) => `https://cdn.test/${b.type}`, new Map());
  assert.deepEqual(r, { data: { clips: ['https://cdn.test/video/webm', ''] }, failed: 0, lost: 1 });
  assert.deepEqual(dropDeadBlobUrls({ a: ['blob:x', 'https://a'], n: 1, z: null }), { a: ['', 'https://a'], n: 1, z: null });
});

test('프로젝트 저장: 업로드에 실패하면 다음 저장 때 다시 시도한다', async () => {
  const src = png(5_000);
  const cache = new Map<string, string>();
  const bad = await replaceInlineMedia({ src }, async () => { throw new Error('offline'); }, cache);
  assert.equal(bad.failed, 1);
  assert.equal(bad.data.src, src, '작은 이미지는 잃지 않고 그대로 남긴다');
  const good = await replaceInlineMedia({ src }, async () => 'https://cdn.test/ok.png', cache);
  assert.deepEqual(good, { data: { src: 'https://cdn.test/ok.png' }, failed: 0, lost: 0 });
});

test('프로젝트 저장: 실패 이유를 쉬운 말로 알려 준다', () => {
  let caught: unknown;
  try { assertProjectSaveSize('가'.repeat(MAX_PROJECT_SAVE_BYTES / 2)); } catch (e) { caught = e; }
  assert.match(describeProjectSaveError(caught), /너무 큽니다/);
  assert.match(describeProjectSaveError(new Error('digest property')), /인터넷 연결/);
});
