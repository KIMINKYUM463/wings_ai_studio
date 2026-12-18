import fs from 'node:fs/promises';
import path from 'node:path';
import { getProject, projectDir, updateProject } from './store';
import { claimStages, freshClean } from './pipeline';
import { encArgs, probeDuration, probeSize, probeVideoFps, runFfmpeg } from './media/ffmpeg';

/** 올린 영상 길이가 원래 영상과 이만큼(초)보다 다르면 받지 않는다 */
export const MAX_LENGTH_DIFF = 1;

/**
 * 직접 지우기: 사용자가 Vmake 사이트 등에서 지운 영상(uploaded)을 자막 지우기 전 영상(clean/video.mp4) 자리에 바꿔 끼운다.
 * 원래 영상과 같은 크기·fps·길이로 맞춰(모자라면 마지막 화면을 늘림) 렌더가 그대로 쓰게 한다. 원래 영상은 clean/original.mp4 로 남긴다.
 * 문제가 있으면 한국어 안내를 담은 Error 를 던지고 기존 영상은 건드리지 않는다.
 */
export async function replaceCleanVideo(id: string, uploaded: string): Promise<void> {
  // 바꿔 끼우는 동안 렌더·다시 만들기가 끼어들어 지우기 전 영상으로 완성되는 일을 막는다
  const release = claimStages(id, ['clean', 'render']);
  if (!release) throw new Error('영상을 만드는 중이에요. 끝난 뒤에 올려 주세요');
  try {
    await fitAndSwap(id, uploaded);
  } finally {
    release();
  }
}

async function fitAndSwap(id: string, uploaded: string): Promise<void> {
  const p = await getProject(id);
  if (!(await freshClean(p))) throw new Error('먼저 「자막 지우기 전 영상 만들기」를 눌러 주세요. 장면이나 대본을 바꿨다면 다시 만들어 받아야 해요');
  const dir = path.join(projectDir(id), 'clean');
  const video = path.join(dir, 'video.mp4');
  const original = path.join(dir, 'original.mp4');
  if (!(await fs.access(original).then(() => true, () => false))) await fs.copyFile(video, original);

  const want = await probeDuration(original);
  const got = await probeDuration(uploaded).catch(() => 0);
  if (!got) throw new Error('영상 파일을 읽을 수 없어요. mp4 로 저장해서 올려 주세요');
  if (Math.abs(got - want) > MAX_LENGTH_DIFF) {
    throw new Error(`길이가 달라요 (받은 영상 ${want.toFixed(1)}초, 올린 영상 ${got.toFixed(1)}초). 받은 영상을 자르지 말고 그대로 지워서 올려 주세요`);
  }
  const { width, height } = await probeSize(original);
  const fps = await probeVideoFps(original).catch(() => 30);
  const tmp = path.join(dir, `upload-fit-${Date.now()}.mp4`);
  await runFfmpeg([
    '-y', '-i', path.resolve(uploaded),
    '-vf', `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,tpad=stop_mode=clone:stop_duration=${MAX_LENGTH_DIFF + 0.5}`,
    '-t', want.toFixed(3), '-an', ...encArgs(fps), path.resolve(tmp),
  ]).catch(async (e) => {
    await fs.rm(tmp, { force: true });
    throw e;
  });
  await fs.rename(tmp, video);
  await updateProject(id, (x) => {
    if (x.clean) x.clean.uploadedAt = Date.now();
    if (x.output) x.output.stale = true;
  });
}

/** 올린 영상을 버리고 자막 지우기 전 영상으로 되돌린다 */
export async function restoreCleanVideo(id: string): Promise<void> {
  const release = claimStages(id, ['clean', 'render']);
  if (!release) throw new Error('영상을 만드는 중이에요. 끝난 뒤에 다시 눌러 주세요');
  try {
    await restore(id);
  } finally {
    release();
  }
}

async function restore(id: string): Promise<void> {
  const dir = path.join(projectDir(id), 'clean');
  const original = path.join(dir, 'original.mp4');
  if (await fs.access(original).then(() => true, () => false)) await fs.copyFile(original, path.join(dir, 'video.mp4'));
  await updateProject(id, (x) => {
    if (x.clean) delete x.clean.uploadedAt;
    if (x.output) x.output.stale = true;
  });
}
