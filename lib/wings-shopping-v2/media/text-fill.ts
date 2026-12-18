/**
 * 간단히 지우기(무료): 글자 획만 찾아 주변 색으로 채운다. GPU·별도 설치 없이 ffmpeg 와 node 만 쓴다.
 * 계산이 길어 서버가 멈추지 않게 scripts/text-fill.mjs 를 별도 프로세스로 돌린다.
 */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { timedMasksForPiece, type SegmentPiece } from '../sync';
import type { Clip } from '../types';
import { FFMPEG, probeRawFps, probeSize } from './ffmpeg';
import { timedBoxesToPixels } from './mosaic';

const SCRIPT = path.join(process.cwd(), 'scripts', 'text-fill.mjs');
const TIMEOUT_MS = 15 * 60 * 1000;
const TAIL = 0.4; // renderPiece 가 조각 끝보다 조금 더 읽는 여유

/**
 * 조각에 글자가 있으면 그 구간만 잘라 글자를 지운 영상(outFile)을 만들고, 그 영상 기준으로 옮긴 조각을 돌려준다.
 * 지울 글자가 없으면 null.
 */
export async function fillTextInPiece(
  srcFile: string,
  piece: SegmentPiece,
  clips: Clip[],
  outFile: string,
  onProgress?: (fraction: number) => void,
): Promise<SegmentPiece | null> {
  const len = piece.end - piece.start;
  // 조각 시각은 배속을 뺀 원본 초로 계산한다
  const timed = timedMasksForPiece(clips, { ...piece, speed: 1 });
  if (!timed.length) return null;
  const { width, height } = await probeSize(srcFile);
  const rects = timedBoxesToPixels(timed.map((m) => (m.endOffset >= len - 0.05 ? { ...m, endOffset: len + TAIL } : m)), width, height);
  if (!rects.length) return null;
  const fps = Math.min(60, Math.max(10, await probeRawFps(srcFile)));

  const jobFile = `${outFile}.json`;
  await fs.writeFile(jobFile, JSON.stringify({
    ffmpeg: FFMPEG, input: path.resolve(srcFile), output: path.resolve(outFile), start: piece.start, duration: len + TAIL, fps, width, height, rects,
  }), 'utf8');
  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn(process.execPath, [SCRIPT, path.resolve(jobFile)], { windowsHide: true });
      // 다른 사용자의 요청이 밀리지 않게 우선순위를 낮춘다
      if (child.pid) try { os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* 이미 끝났으면 무시 */ }
      let stderr = '';
      const timer = setTimeout(() => { child.kill(); reject(new Error('간단히 지우기가 너무 오래 걸려 멈췄어요. 「모자이크」를 선택해 주세요.')); }, TIMEOUT_MS);
      child.stdout.on('data', (buf: Buffer) => {
        const last = [...buf.toString().matchAll(/PROGRESS ([\d.]+)/g)].pop();
        if (last) onProgress?.(Number(last[1]));
      });
      child.stderr.on('data', (buf: Buffer) => { stderr = (stderr + buf.toString()).slice(-2000); });
      child.on('error', (e) => { clearTimeout(timer); reject(e); });
      child.on('close', (code) => {
        clearTimeout(timer);
        if (code === 0) resolve();
        else reject(new Error(`간단히 지우기에 실패했어요. 「모자이크」를 선택해 주세요. (${stderr.split('\n').filter(Boolean).slice(-1)[0] ?? code})`));
      });
    });
  } finally {
    await fs.rm(jobFile, { force: true });
  }
  return { ...piece, start: 0, end: len };
}
