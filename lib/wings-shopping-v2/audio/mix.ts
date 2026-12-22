import fs from 'node:fs/promises';
import path from 'node:path';
import { runFfmpeg } from '../media/ffmpeg';
import type { SfxEvent, SfxFiles } from './sfx';
import { gainToTarget } from './loudness';

export type MixInput = {
  narration: string;
  duration: number;
  bgm?: string;
  /** 0~1, 나레이션이 없을 때 BGM 크기 (기본 0.18) */
  bgmVolume?: number;
  /** BGM 이 나오는 구간(초). 없으면 처음부터 끝까지 */
  bgmRange?: { start: number; end: number };
  /** 그대로 얹을 소리 (사용자 효과음·원본 클립 소리) */
  extras?: { file: string; start: number; end: number; volume: number }[];
  sfx: SfxEvent[];
  sfxFiles: SfxFiles;
  sfxVolume?: number;
};

/**
 * 나레이션 + 배경음악(반복·페이드·나레이션 나올 때 자동으로 줄어듦) + 효과음 → 스테레오 AAC
 * 결과 길이 = 나레이션 길이 (영상과 싱크 유지)
 */
export async function mixAudio(m: MixInput, out: string): Promise<void> {
  const D = m.duration;
  const inputs: string[] = ['-i', path.resolve(m.narration)];
  const parts: string[] = [];
  const mixIn: string[] = [];
  let idx = 1;
  const norm = 'aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo';
  // 나레이션(모노)을 그냥 스테레오로 바꾸면 ffmpeg가 -3dB 낮춘다 → 왼쪽 채널을 양쪽에 그대로 복사
  const narNorm = 'aresample=44100,pan=stereo|c0=c0|c1=c0,aformat=sample_fmts=fltp:channel_layouts=stereo';

  if (m.bgm) {
    inputs.push('-stream_loop', '-1', '-i', path.resolve(m.bgm));
    parts.push(`[0:a]${narNorm},asplit=2[nar][sc]`);
    const from = Math.min(D, Math.max(0, m.bgmRange?.start ?? 0));
    const len = Math.max(0.05, Math.min(D, m.bgmRange?.end ?? D) - from);
    const fadeOut = Math.max(0, len - 1.5);
    const place = len < D - 0.01 ? `,adelay=${Math.round(from * 1000)}:all=1,apad,atrim=0:${D.toFixed(3)}` : '';
    parts.push(`[${idx}:a]${norm},atrim=0:${len.toFixed(3)},volume=${(m.bgmVolume ?? 0.18).toFixed(3)},afade=t=in:d=0.6,afade=t=out:st=${fadeOut.toFixed(3)}:d=1.5${place}[bgr]`);
    parts.push('[bgr][sc]sidechaincompress=threshold=0.035:ratio=7:attack=15:release=380:makeup=1[bgd]');
    mixIn.push('[nar]', '[bgd]');
    idx++;
  } else {
    parts.push(`[0:a]${narNorm}[nar]`);
    mixIn.push('[nar]');
  }

  for (const e of m.extras ?? []) {
    const len = Math.min(D, e.end) - e.start;
    if (len <= 0.02) continue;
    inputs.push('-i', path.resolve(e.file));
    parts.push(`[${idx}:a]${norm},atrim=0:${len.toFixed(3)},adelay=${Math.max(0, Math.round(e.start * 1000))}:all=1,volume=${e.volume.toFixed(3)}[x${idx}]`);
    mixIn.push(`[x${idx}]`);
    idx++;
  }

  for (const e of m.sfx) {
    if (e.t >= D) continue;
    inputs.push('-i', path.resolve(m.sfxFiles[e.kind]));
    const ms = Math.max(0, Math.round(e.t * 1000));
    const vol = (m.sfxVolume ?? 0.62) * (e.gain ?? 1);
    // 바이럴 효과음(와우·띠링 등)은 꼬리가 길어 2.2초까지 두고 끝을 페이드로 자른다
    const trim = e.kind.startsWith('viral:') ? 'atrim=0:2.2,afade=t=out:st=1.9:d=0.3' : 'atrim=0:1.35';
    parts.push(`[${idx}:a]${norm},${trim},adelay=${ms}:all=1,volume=${vol.toFixed(3)}[s${idx}]`);
    mixIn.push(`[s${idx}]`);
    idx++;
  }

  const graph = mixIn.length === 1
    ? `${parts.join(';')};[nar]atrim=0:${D.toFixed(3)},alimiter=limit=0.95[out]`
    : `${parts.join(';')};${mixIn.join('')}amix=inputs=${mixIn.length}:normalize=0:duration=first,atrim=0:${D.toFixed(3)},alimiter=limit=0.95[out]`;
  // 목소리·BGM 에 따라 결과 크기가 −22~−11 LUFS 로 들쭉날쭉해서, 섞은 뒤 재서 −14 로 맞춘다 (끝은 −1dB 리미터)
  const mixed = path.resolve(`${out}.mix.wav`);
  await runFfmpeg(['-y', ...inputs, '-filter_complex', graph, '-map', '[out]', '-c:a', 'pcm_f32le', mixed]);
  try {
    const gain = gainToTarget(await runFfmpeg(['-i', mixed, '-af', 'loudnorm=print_format=json', '-f', 'null', '-']));
    await runFfmpeg(['-y', '-i', mixed, '-af', `volume=${gain.toFixed(2)}dB,alimiter=limit=0.891:level=disabled`, '-c:a', 'aac', '-b:a', '192k', path.resolve(out)]);
  } finally {
    await fs.rm(mixed, { force: true });
  }
}
