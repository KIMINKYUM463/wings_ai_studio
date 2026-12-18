'use client';
/**
 * 자동편집 개별 저장: 음성·자막 지우기 전 영상·자막 파일을 브라우저에서 만들어 내려받는다.
 * 서버에는 자막 지우기 전 영상이 남지 않으므로(문장별 원본 구간만 기록됨) 렌더와 같은 규칙으로 여기서 이어 붙인다.
 */
import JSZip from 'jszip';
import { downloadBlob } from '@/lib/shotform-factory-capcut-export';
import { safeName, videoSize, withFfmpeg, type ClipExportProgress, type ClipExportResult } from './clip-export';
import { mediaUrl } from './client';
import { planBeatParts, type Span } from './beat-plan';
import { lookFilter } from './clip-look';
import { BLACK_DETECT, parseBlackSpans } from './media/black';
import { contentCrop } from './media/crop';
import { lineTimings, splitLines } from './subtitles';
import { pieceFrameCounts } from './sync';
import type { Beat, Project } from './types';

const W = 1080;
const H = 1920;
const FPS = 30;

/** 문장별 음성 주소와 길이 (자막 제거를 마쳤으면 무음을 자른 음성 기준) */
export type VoiceTrack = { urls: string[]; durations: number[] };
type Opts = { signal: AbortSignal; onProgress: (p: ClipExportProgress) => void };

export const projectFileName = (p: Project, suffix: string) => `${safeName(p.name) || '영상'}_${suffix}`;
/** 음성01_첫마디.mp3 */
const voiceFileName = (beat: Beat, i: number, url: string) => {
  const ext = /\.(mp3|wav|m4a)(?:\?|$)/i.exec(url)?.[1]?.toLowerCase() ?? 'mp3';
  const text = safeName(beat.text, 20);
  return `음성${String(i + 1).padStart(2, '0')}${text ? `_${text}` : ''}.${ext}`;
};

async function fetchBlob(url: string, signal: AbortSignal, what: string): Promise<Blob> {
  const res = await fetch(url, { signal }).catch(() => null);
  signal.throwIfAborted();
  if (!res?.ok) throw new Error(`${what}을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.`);
  return res.blob();
}
const bytes = async (b: Blob) => new Uint8Array(await b.arrayBuffer());

/** 음성들을 문장 길이에 맞춰 하나로 잇는 필터 (렌더 concatAudios 와 같은 규칙) */
function voiceFilter(durations: number[]): string {
  const parts = durations.map((d, i) => `[${i}:a]aresample=44100,apad=whole_dur=${d.toFixed(3)},atrim=0:${d.toFixed(3)}[a${i}]`);
  return `${parts.join(';')};${durations.map((_, i) => `[a${i}]`).join('')}concat=n=${durations.length}:v=0:a=1[a]`;
}

/** 문장별 음성 파일을 그대로 ZIP 하나로 */
export async function exportVoiceZip(project: Project, beats: Beat[], voice: VoiceTrack, { signal, onProgress }: Opts): Promise<ClipExportResult> {
  const total = beats.length;
  const zip = new JSZip();
  for (const [i, b] of beats.entries()) {
    onProgress({ current: i + 1, total, message: '음성을 모으는 중...', fraction: i / total });
    zip.file(voiceFileName(b, i, voice.urls[i]!), await fetchBlob(voice.urls[i]!, signal, `${i + 1}번 음성`));
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  signal.throwIfAborted();
  downloadBlob(blob, projectFileName(project, `문장별음성_${total}개.zip`));
  return { saved: total, failed: [] };
}

/** 문장 음성을 이어 MP3 하나로 */
export async function exportFullVoice(project: Project, voice: VoiceTrack, { signal, onProgress }: Opts): Promise<ClipExportResult> {
  const report = (message: string, fraction: number) => onProgress({ current: 1, total: 1, message, fraction });
  await withFfmpeg(signal, () => report('저장 도구를 준비하는 중...', 0), async (run, ffmpeg) => {
    report('음성을 불러오는 중...', 0.2);
    for (const [i, u] of voice.urls.entries()) await ffmpeg.writeFile(`a${i}`, await bytes(await fetchBlob(u, signal, `${i + 1}번 음성`)));
    report('음성을 하나로 잇는 중...', 0.5);
    const blob = await run([
      ...voice.urls.flatMap((_, i) => ['-i', `a${i}`]),
      '-filter_complex', voiceFilter(voice.durations), '-map', '[a]', '-c:a', 'libmp3lame', '-b:a', '192k',
    ], 'voice.mp3', 'audio/mpeg');
    downloadBlob(blob, projectFileName(project, '전체음성.mp3'));
  });
  return { saved: 1, failed: [] };
}

/**
 * 자막 지우기 전 영상(소리 없음): 렌더와 같은 규칙(planBeatParts)으로 문장 길이만큼 원본 장면을 잘라 잇는다(1배속·가운데 9:16).
 */
export async function exportOriginalVideo(project: Project, beats: Beat[], durations: number[], { signal, onProgress }: Opts): Promise<ClipExportResult> {
  const total = beats.length;
  const sources = new Map(project.sources.map((s) => [s.id, s]));
  const flipped = new Set(project.clips.filter((c) => c.flip).map((c) => c.id));
  const looks = new Map(project.clips.map((c) => [c.id, c.look]));
  const black = new Map<string, Span[]>();
  const plan = () => planBeatParts(beats, project.clips, durations, (sid) => {
    const s = sources.get(sid);
    return s?.file ? { end: s.duration ?? Math.max(...project.clips.filter((c) => c.sourceId === sid).map((c) => c.end)), black: black.get(sid) } : undefined;
  });
  let parts = plan();
  if (beats.some((_, i) => !parts.some((p) => p.beat === i))) throw new Error('원본 영상이 없는 문장이 있어요. 장면 탭에서 장면을 다시 골라 주세요.');
  let shown = 0;
  let beatNow = 1;
  const report = (message: string, fraction = shown) => { shown = Math.max(shown, Math.min(1, fraction)); onProgress({ current: beatNow, total, message, fraction: shown }); };

  await withFfmpeg(signal, () => report('저장 도구를 준비하는 중...'), async (run, ffmpeg) => {
    const blobs = new Map<string, { blob: Blob; crop: string }>();
    let opened = '';
    /** 원본은 한 번에 하나만 올려 둔다 (메모리 절약) */
    const open = async (sid: string) => {
      let x = blobs.get(sid);
      if (!x) {
        report('원본 영상을 불러오는 중...');
        const s = sources.get(sid)!;
        const blob = await fetchBlob(mediaUrl(project.id, s.file!), signal, '원본 영상');
        const size = s.contentBox ? await videoSize(blob) : null;
        const c = size ? contentCrop(s.contentBox, size.width, size.height) : null;
        x = { blob, crop: c ? `crop=${c.w}:${c.h}:${c.x}:${c.y},` : '' };
        blobs.set(sid, x);
      }
      if (opened !== sid) await ffmpeg.writeFile('in.mp4', await bytes(x.blob));
      opened = sid;
      return x.crop;
    };
    const sourceIds = () => [...new Set(parts.map((p) => p.sourceId))];

    // 쓸 구간에 검은 화면이 있으면 그 자리를 빼고 다시 계획한다 (새로 쓰게 된 구간만 다시 확인)
    const checked = new Map<string, Span[]>();
    for (let round = 0; round < 4; round++) {
      let found = false;
      let k = 0;
      for (const sid of sourceIds()) {
        for (const p of parts.filter((x) => x.sourceId === sid)) {
          if (round === 0) report('장면을 확인하는 중...', (0.2 * k++) / parts.length);
          if (checked.get(sid)?.some(([a, b]) => p.start >= a - 0.01 && p.end <= b + 0.01)) continue;
          const crop = await open(sid);
          const log: string[] = [];
          const onLog = ({ message }: { message: string }) => { log.push(message); };
          ffmpeg.on('log', onLog);
          try {
            await ffmpeg.exec(['-ss', p.start.toFixed(3), '-t', (p.end - p.start + 1).toFixed(3), '-i', 'in.mp4', '-an', '-vf', `${crop}scale=160:-2,${BLACK_DETECT}`, '-f', 'null', '-']);
          } finally {
            ffmpeg.off('log', onLog);
          }
          const spans = parseBlackSpans(log.join('\n')).map(([a, b]): Span => [a + p.start, b + p.start]);
          black.set(sid, [...(black.get(sid) ?? []), ...spans]);
          checked.set(sid, [...(checked.get(sid) ?? []), [p.start, p.end + 1]]);
          if (spans.length) found = true;
        }
      }
      if (!found) break;
      parts = plan();
    }

    const lens = parts.map((p) => p.end - p.start + p.freezeAfter);
    const frames = pieceFrameCounts(lens, FPS);
    let done = 0;
    for (const sid of sourceIds()) {
      const crop = await open(sid);
      for (const [i, p] of parts.entries()) {
        if (p.sourceId !== sid) continue;
        const at = (part: number) => 0.2 + (0.75 * (done + Math.min(1, Math.max(0, part)))) / parts.length;
        beatNow = Math.min(total, Math.floor((done / parts.length) * total) + 1);
        report('장면을 이어 붙이는 중...', at(0));
        const onTick = ({ time }: { time: number }) => report('장면을 이어 붙이는 중...', at(time / 1e6 / lens[i]!));
        ffmpeg.on('progress', onTick);
        const vf = [
          ...(flipped.has(p.clipId) ? ['hflip'] : []),
          `scale=${W}:${H}:force_original_aspect_ratio=increase`, `crop=${W}:${H}`,
          ...(lookFilter(looks.get(p.clipId), W, H) ? [lookFilter(looks.get(p.clipId), W, H)] : []), 'setsar=1', `fps=${FPS}`,
          `tpad=stop_mode=clone:stop_duration=${(p.freezeAfter + 0.3).toFixed(3)}`,
        ].join(',');
        try {
          await run([
            '-ss', p.start.toFixed(3), '-t', (p.end - p.start + 0.25).toFixed(3), '-i', 'in.mp4', '-an', '-vf', crop + vf, '-frames:v', String(frames[i]),
            '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '20', '-pix_fmt', 'yuv420p', '-video_track_timescale', '90000',
          ], `v${i}.mp4`);
        } finally {
          ffmpeg.off('progress', onTick);
        }
        done++;
      }
    }
    beatNow = total;
    report('영상을 하나로 잇는 중...', 0.96);
    await ffmpeg.writeFile('list.txt', parts.map((_, i) => `file 'v${i}.mp4'`).join('\n'));
    const out = await run(['-f', 'concat', '-safe', '0', '-i', 'list.txt', '-c', 'copy', '-movflags', '+faststart'], 'final.mp4');
    downloadBlob(out, projectFileName(project, '자막지우기전.mp4'));
  });
  return { saved: 1, failed: [] };
}

function srtTime(sec: number): string {
  const ms = Math.max(0, Math.round(sec * 1000));
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
}

/** 완성 영상과 같은 시각의 한국어 자막(SRT) */
export function buildSrt(beats: Beat[], durations: number[]): string {
  let offset = 0;
  const cues = beats.flatMap((b, i) => {
    const at = offset;
    const d = durations[i]!;
    offset += d;
    const end = b.tts?.alignment.ends.at(-1) ?? 0;
    const k = end > 0.02 && d > 0.02 ? d / end : 1;
    return b.tts ? lineTimings(splitLines(b.text), b.tts.alignment, 0).map((c) => ({ text: c.text, start: at + c.start * k, end: at + c.end * k })) : [];
  });
  return cues.map((c, i) => `${i + 1}\r\n${srtTime(c.start)} --> ${srtTime(c.end)}\r\n${c.text}\r\n`).join('\r\n');
}
