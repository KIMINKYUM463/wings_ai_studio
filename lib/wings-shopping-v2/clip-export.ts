'use client';
/**
 * 장면 개별 저장: 장면은 원본 영상의 시간 구간일 뿐이라, 브라우저(ffmpeg.wasm)에서 그 구간을 잘라 MP4 로 만든다.
 * 서버(클라우드 PC)를 쓰지 않는다.
 */
import { FFmpeg } from '@ffmpeg/ffmpeg';
import JSZip from 'jszip';
import { downloadBlob } from '@/lib/shotform-factory-capcut-export';
import { mediaUrl } from './client';
import { boxesToPixels, mosaicFilter } from './media/mosaic';
import type { Clip, Project } from './types';

// umd 여야 한다: webpack 이 ffmpeg 워커를 일반(classic) 워커로 묶어서 esm 코어는 불러오지 못한다
const CORE = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/umd';

export type ClipExportProgress = { current: number; total: number; message: string; fraction: number };
export type ClipExportResult = { saved: number; failed: string[] };

/** 파일 이름에 못 쓰는 글자를 빼고 길이를 줄인다 */
export const safeName = (s: string, max = 30) =>
  s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).replace(/[. ]+$/, '');

/** 저장 파일 이름: 영상1_장면03_설명.mp4 (번호는 화면에 보이는 순서) */
function clipFileName(project: Project, clip: Clip): string {
  const s = project.sources.findIndex((x) => x.id === clip.sourceId) + 1;
  const n = project.clips.filter((c) => c.sourceId === clip.sourceId).findIndex((c) => c.id === clip.id) + 1;
  const desc = safeName(clip.description.replace(/^\[.+?\]\s*/, ''));
  return `영상${s}_장면${String(n).padStart(2, '0')}${desc ? `_${desc}` : ''}.mp4`;
}

export async function videoSize(blob: Blob): Promise<{ width: number; height: number }> {
  const url = URL.createObjectURL(blob);
  try {
    return await new Promise((resolve, reject) => {
      const v = document.createElement('video');
      v.preload = 'metadata';
      v.onloadedmetadata = () => resolve({ width: v.videoWidth, height: v.videoHeight });
      v.onerror = () => reject(new Error('영상 크기를 읽지 못했어요'));
      v.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

type RunFfmpeg = (args: string[], out: string, mime?: string) => Promise<Blob>;

/** 브라우저 ffmpeg 를 열어 작업하고 끝나면(취소 포함) 반드시 닫는다. run 은 결과 파일을 읽어 돌려준다 */
export async function withFfmpeg(signal: AbortSignal, onLoad: () => void, work: (run: RunFfmpeg, ffmpeg: FFmpeg) => Promise<void>): Promise<void> {
  const ffmpeg = new FFmpeg();
  const stop = () => ffmpeg.terminate();
  signal.addEventListener('abort', stop);
  try {
    onLoad();
    try {
      await ffmpeg.load({ coreURL: `${CORE}/ffmpeg-core.js`, wasmURL: `${CORE}/ffmpeg-core.wasm` });
    } catch (e) {
      signal.throwIfAborted();
      console.error('[clip-export] load', e);
      throw new Error('저장 도구를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.');
    }
    await work(async (args, out, mime) => {
      const code = await ffmpeg.exec([...args, '-y', out]);
      const data = code === 0 ? ((await ffmpeg.readFile(out)) as Uint8Array) : null;
      if (!data || data.byteLength < 1024) {
        console.error('[clip-export] ffmpeg', code, args.join(' '));
        throw new Error('파일을 만들지 못했어요. 다시 시도해 주세요.');
      }
      return new Blob([new Uint8Array(data)], { type: mime ?? 'video/mp4' });
    }, ffmpeg);
    signal.throwIfAborted();
  } finally {
    signal.removeEventListener('abort', stop);
    ffmpeg.terminate();
  }
}

/** 고른 장면을 잘라 내려받는다. 1개면 MP4, 여러 개면 ZIP 하나. signal 로 중간에 멈출 수 있다. */
export async function exportClips(
  project: Project,
  clips: Clip[],
  opts: { mosaic: boolean; signal: AbortSignal; onProgress: (p: ClipExportProgress) => void },
): Promise<ClipExportResult> {
  const { mosaic, signal, onProgress } = opts;
  const total = clips.length;
  const out: { name: string; blob: Blob }[] = [];
  const failed: string[] = [];
  let done = 0;
  const report = (message: string, part = 0) =>
    onProgress({ current: Math.min(done + 1, total), total, message, fraction: (done + Math.min(1, Math.max(0, part))) / total });

  await withFfmpeg(signal, () => report('저장 도구를 준비하는 중...'), async (run, ffmpeg) => {
    // 원본은 한 번에 하나만 올려 둔다 (메모리 절약)
    for (const source of project.sources) {
      const mine = clips.filter((c) => c.sourceId === source.id);
      if (!mine.length) continue;
      let size = { width: 0, height: 0 };
      try {
        report('원본 영상을 불러오는 중...');
        const res = await fetch(mediaUrl(project.id, source.file!), { signal });
        if (!res.ok) throw new Error(`원본 영상 응답 ${res.status}`);
        const blob = await res.blob();
        if (mosaic && mine.some((c) => c.textBoxes?.length)) size = await videoSize(blob);
        await ffmpeg.writeFile('in.mp4', new Uint8Array(await blob.arrayBuffer()));
      } catch (e) {
        signal.throwIfAborted();
        console.error('[clip-export] source', source.id, e);
        failed.push(...mine.map((c) => clipFileName(project, c)));
        done += mine.length;
        continue;
      }

      for (const clip of mine) {
        const name = clipFileName(project, clip);
        const len = clip.end - clip.start;
        report('장면을 자르는 중...');
        const onTick = ({ time }: { time: number }) => report('장면을 자르는 중...', time / 1e6 / len);
        ffmpeg.on('progress', onTick);
        try {
          const rects = mosaic ? boxesToPixels(clip.textBoxes ?? [], size.width, size.height) : [];
          const blob = await run([
            '-ss', clip.start.toFixed(3), '-t', len.toFixed(3), '-i', 'in.mp4',
            '-filter_complex', `${mosaicFilter(rects, 'mz')};[mz]${clip.flip ? 'hflip,' : ''}scale=trunc(iw/2)*2:trunc(ih/2)*2[v]`,
            '-map', '[v]', '-map', '0:a?',
            '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '20', '-pix_fmt', 'yuv420p',
            '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart',
          ], 'out.mp4');
          out.push({ name, blob });
        } catch (e) {
          signal.throwIfAborted();
          console.error('[clip-export] clip', clip.id, e);
          failed.push(name);
        } finally {
          ffmpeg.off('progress', onTick);
        }
        done++;
      }
      await ffmpeg.deleteFile('in.mp4').catch(() => undefined);
    }

    signal.throwIfAborted();
    if (out.length === 1) {
      downloadBlob(out[0]!.blob, out[0]!.name);
    } else if (out.length > 1) {
      onProgress({ current: total, total, message: '압축파일 하나로 묶는 중...', fraction: 1 });
      const zip = new JSZip();
      for (const f of out) zip.file(f.name, f.blob);
      const blob = await zip.generateAsync({ type: 'blob' });
      signal.throwIfAborted();
      downloadBlob(blob, `장면모음_${out.length}개.zip`);
    }
  });
  return { saved: out.length, failed };
}
