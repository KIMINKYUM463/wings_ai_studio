import fs from 'node:fs/promises';
import path from 'node:path';
import {
  applyPunchZooms,
  concatAudios,
  concatVideos,
  encArgs,
  FPS,
  mux,
  OUT_H,
  OUT_W,
  FFPROBE,
  probeDuration,
  runFfmpeg,
} from '@/lib/wings-shopping-v2/media/ffmpeg';
import { motionExtras, punchZoomWindows, transitionZoomWindows, type MotionBeatInfo } from '@/lib/wings-shopping-v2/motion/ass';
import type { Cue } from '@/lib/wings-shopping-v2/subtitles';
import { ensureSfx, planSfx } from '@/lib/wings-shopping-v2/audio/sfx';
import { mixAudio } from '@/lib/wings-shopping-v2/audio/mix';
import { prependStill } from '@/lib/wings-shopping-v2/thumbnails/render';
import { pieceFrameCounts } from '@/lib/wings-shopping-v2/sync';
import { exec } from '@/lib/wings-shopping-v2/media/exec';
import { SCENE_PUSH_IN_MAX } from '@/lib/shotform-scene-motion';
import { buildOverlayAss, THUMBNAIL_SECONDS, type RenderOptions, type RenderSubtitleStyle } from './overlay';

export type AiShoppingRenderInput = {
  scenes: { url: string; duration: number; kind?: 'video' | 'image' }[];
  /** 전체 나레이션 1개 (url) 또는 장면별 나레이션 (perScene[i] = scenes[i]의 음성, 슬롯 길이로 패딩) */
  narration: { url: string } | { perScene: string[] };
  /** 나레이션 기준 초 단위 자막 */
  cues: Cue[];
  subtitle: RenderSubtitleStyle;
  options: RenderOptions;
  /** 편집 화면의 확대(%)·이동(%) */
  view: { zoom: number; x: number; y: number };
  /** 장면마다 천천히 다가가는 움직임 (이미지 줌 클립은 이미 움직이므로 끈다) */
  pushIn: boolean;
  /** 장면 영상에 들어 있는 소리도 넣기 */
  clipSound: boolean;
  bgm?: { url: string; volume: number; start: number; end: number };
  userSfx?: { url: string; volume: number; start: number; end: number };
  seed?: number;
  /** 맨 앞 THUMBNAIL_SECONDS 동안만 보인다 */
  thumbnailUrl?: string;
};

export type Progress = (message: string, fraction: number) => void | Promise<void>;

const FONTS_DIR = process.env.FONTS_DIR || path.join(process.cwd(), 'public', 'fonts');
export const RENDER_ROOT = process.env.AI_SHOPPING_RENDER_DIR || path.join(process.cwd(), 'data', 'ai-shopping-renders');
const MAX_ASSET_BYTES = 400 * 1024 * 1024;
const XFADE = 0.4;

/** 서버에서 읽을 수 있는 로컬 폴더 (그 밖의 로컬 경로는 거부) */
const LOCAL_ROOTS = [path.join(process.cwd(), 'public'), path.join(process.cwd(), 'data')];

async function fetchAsset(src: string, baseUrl: string | undefined, out: string): Promise<string> {
  if (src.startsWith('data:')) {
    const m = src.match(/^data:[^;,]*(;base64)?,(.*)$/s);
    if (!m) throw new Error('잘못된 data URL');
    await fs.writeFile(out, m[1] ? Buffer.from(m[2]!, 'base64') : Buffer.from(decodeURIComponent(m[2]!)));
    return out;
  }
  if (!/^https?:\/\//i.test(src) && !src.startsWith('/')) {
    const local = path.resolve(process.cwd(), src);
    if (LOCAL_ROOTS.some((r) => local.startsWith(r + path.sep)) && !/(\.env|-key\.(json|txt))$/i.test(local)) {
      await fs.copyFile(local, out);
      return out;
    }
    throw new Error(`읽을 수 없는 경로: ${src}`);
  }
  if (src.startsWith('/') && !src.startsWith('//')) {
    // 같은 서버의 public 파일이면 바로 읽는다
    const pub = path.join(process.cwd(), 'public', decodeURIComponent(src.split('?')[0]!));
    if (pub.startsWith(LOCAL_ROOTS[0]! + path.sep) && (await fs.stat(pub).then((s) => s.isFile(), () => false))) {
      await fs.copyFile(pub, out);
      return out;
    }
    if (!baseUrl) throw new Error(`상대 경로를 풀 수 없습니다: ${src}`);
  }
  const url = new URL(src, baseUrl);
  if (!/^https?:$/.test(url.protocol)) throw new Error(`지원하지 않는 주소: ${url.protocol}`);
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`파일을 받지 못했습니다 (${res.status}): ${url.pathname}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_ASSET_BYTES) throw new Error('파일이 너무 큽니다');
  await fs.writeFile(out, buf);
  return out;
}

/** MediaRecorder webm처럼 길이 메타데이터가 없는 파일은 끝까지 디코딩해서 잰다 */
async function mediaDuration(file: string): Promise<number> {
  try {
    return await probeDuration(file);
  } catch {
    const err = await runFfmpeg(['-i', file, '-map', '0:v:0?', '-map', '0:a:0?', '-f', 'null', '-']);
    const all = [...err.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)];
    const last = all[all.length - 1];
    if (!last) throw new Error(`길이를 읽을 수 없음: ${path.basename(file)}`);
    return Number(last[1]) * 3600 + Number(last[2]) * 60 + Number(last[3]);
  }
}

const isImage = (file: string, kind?: string) => kind === 'image' || (!kind && /\.(png|jpe?g|webp|gif|bmp)$/i.test(file));
const cover = `scale=${OUT_W}:${OUT_H}:force_original_aspect_ratio=increase,crop=${OUT_W}:${OUT_H},setsar=1`;

/** 정지 이미지 → 느린 켄번스 (번갈아 확대/축소) */
async function renderImageSlot(src: string, frames: number, i: number, out: string) {
  const T = frames / FPS;
  const z = i % 2 === 0 ? `(1+0.10*t/${T.toFixed(3)})` : `(1.10-0.10*t/${T.toFixed(3)})`;
  // 미리 2배로 키워 두고 확대 → 서브픽셀 떨림 줄이기
  const vf = [
    `scale=${OUT_W * 2}:${OUT_H * 2}:force_original_aspect_ratio=increase,crop=${OUT_W * 2}:${OUT_H * 2},setsar=1`,
    `fps=${FPS}`,
    `scale=w='${OUT_W}*${z}':h='${OUT_H}*${z}':eval=frame`,
    `crop=${OUT_W}:${OUT_H}`,
    'format=yuv420p',
  ].join(',');
  await runFfmpeg(['-y', '-loop', '1', '-t', (T + 0.2).toFixed(3), '-i', src, '-vf', vf, '-frames:v', String(frames), ...encArgs(FPS), out]);
}

/**
 * 영상 → 슬롯을 정확히 채운다. 짧으면 살짝 느리게(최대 1.25배) 늘리고,
 * 그래도 모자라면 같은 클립을 0.4초 크로스페이드로 이어 붙인다 (마지막 프레임 정지 없음).
 */
async function renderVideoSlot(src: string, frames: number, out: string, pushIn: boolean, blink: { head: boolean; tail: boolean }) {
  const slot = frames / FPS;
  const d = await mediaDuration(src);
  const slow = Math.min(1.25, Math.max(1, slot / Math.max(0.1, d)));
  const len = d * slow;
  const base = `${cover},setpts=${slow.toFixed(4)}*(PTS-STARTPTS),fps=${FPS},format=yuv420p`;
  // 이어 붙일 횟수: 첫 클립 + (len - XFADE)씩 늘어나는 반복분
  const copies = len >= slot || len <= XFADE + 0.1 ? 1 : 1 + Math.ceil((slot - len) / (len - XFADE));
  const parts: string[] = [];
  for (let k = 0; k < copies; k++) parts.push(`[${k}:v]${base}[c${k}]`);
  let last = 'c0';
  for (let k = 1; k < copies; k++) {
    const offset = k * (len - XFADE);
    parts.push(`[${last}][c${k}]xfade=transition=fade:duration=${XFADE}:offset=${offset.toFixed(4)}[x${k}]`);
    last = `x${k}`;
  }
  // 아주 짧은 클립(≤0.5초)만 마지막 프레임 연장 (그 밖엔 위에서 이미 다 채워짐)
  parts.push(`[${last}]tpad=stop_mode=clone:stop_duration=${copies === 1 && len < slot ? (slot - len + 0.1).toFixed(3) : '0.1'}[fill]`);
  // 미리보기와 같은 느린 푸시인 (scenePushInScale 과 같은 식)
  const p = `min(1,t/${slot.toFixed(3)})`;
  const z = `(1+${SCENE_PUSH_IN_MAX}*${p}*${p}*(3-2*${p}))`;
  const push = pushIn ? `format=yuv444p,scale=w='${OUT_W}*${z}':h='${OUT_H}*${z}':eval=frame,crop=${OUT_W}:${OUT_H},` : '';
  // 미리보기와 같은 장면 경계 깜빡임 (한 프레임)
  const at = [...(blink.head ? ['eq(n,0)'] : []), ...(blink.tail ? [`eq(n,${frames - 1})`] : [])].join('+');
  const dim = at && frames > 2 ? `,lutyuv=y='16+(val-16)*0.12':u='128+(val-128)*0.12':v='128+(val-128)*0.12':enable='${at}'` : '';
  parts.push(`[fill]${push}format=yuv420p${dim}[v]`);
  const inputs = Array.from({ length: copies }, () => ['-i', src]).flat();
  await runFfmpeg(['-y', ...inputs, '-an', '-filter_complex', parts.join(';'), '-map', '[v]', '-frames:v', String(frames), ...encArgs(FPS), out]);
}

/** 편집 화면의 확대·이동을 영상에 적용한다 (빈 곳은 검정) */
async function applyView(src: string, view: AiShoppingRenderInput['view'], seconds: number, out: string) {
  const even = (n: number) => Math.round(n / 2) * 2;
  const w = even((OUT_W * view.zoom) / 100);
  const h = even((OUT_H * view.zoom) / 100);
  const x = Math.round((OUT_W - w) / 2 + (OUT_W * view.x) / 100);
  const y = Math.round((OUT_H - h) / 2 + (OUT_H * view.y) / 100);
  const graph = `color=c=black:s=${OUT_W}x${OUT_H}:r=${FPS}:d=${(seconds + 1).toFixed(3)}[bg];[0:v]scale=${w}:${h}:flags=lanczos[fg];[bg][fg]overlay=${x}:${y}:shortest=1,format=yuv420p[v]`;
  await runFfmpeg(['-y', '-i', src, '-filter_complex', graph, '-map', '[v]', '-an', ...encArgs(FPS), out]);
}

async function hasAudio(file: string): Promise<boolean> {
  const { stdout } = await exec(FFPROBE, ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=index', '-of', 'csv=p=0', file]);
  return stdout.trim() !== '';
}

export async function renderAiShopping(
  input: AiShoppingRenderInput,
  workDir: string,
  onProgress: Progress = () => {},
  baseUrl?: string,
): Promise<string> {
  if (!input.scenes.length) throw new Error('장면이 없습니다');
  await fs.mkdir(workDir, { recursive: true });
  const w = (n: string) => path.join(workDir, n);

  await onProgress('소재를 내려받는 중...', 0.02);
  const sceneFiles: string[] = [];
  for (const [i, s] of input.scenes.entries()) {
    const ext = path.extname(new URL(s.url.startsWith('data:') ? 'http://x/a' : s.url, 'http://x').pathname).slice(0, 6) || (s.kind === 'image' ? '.png' : '.mp4');
    const kindExt = s.url.startsWith('data:image/') ? '.png' : ext;
    sceneFiles.push(await fetchAsset(s.url, baseUrl, w(`src_${i}${kindExt}`)));
  }

  // 고른 소재를 못 받으면 조용히 빼지 않고 처음에 바로 알린다
  const pick = (label: string, url: string, name: string) =>
    fetchAsset(url, baseUrl, w(name)).catch((e) => {
      throw new Error(`${label} 파일을 불러오지 못했어요. 다시 골라 주세요. (${e instanceof Error ? e.message : e})`);
    });
  const thumb = input.thumbnailUrl ? await pick('썸네일', input.thumbnailUrl, 'thumb.img') : undefined;
  const bgm = input.bgm ? await pick('배경음악', input.bgm.url, 'bgm.audio') : undefined;
  const userSfx = input.userSfx ? await pick('효과음', input.userSfx.url, 'user_sfx.audio') : undefined;

  // 나레이션 → 하나의 오디오. 전체 길이 = 나레이션 길이
  let narration: string;
  let slots = input.scenes.map((s) => Math.max(0.2, s.duration));
  if ('perScene' in input.narration) {
    const files: string[] = [];
    for (const [i, u] of input.narration.perScene.entries()) files.push(await fetchAsset(u, baseUrl, w(`nar_${i}.audio`)));
    if (files.length !== slots.length) throw new Error('장면 수와 장면별 나레이션 수가 다릅니다');
    narration = w('narration.m4a');
    await concatAudios(files, slots, narration);
  } else {
    narration = await fetchAsset(input.narration.url, baseUrl, w('narration.audio'));
  }
  const total = await mediaDuration(narration);
  // 슬롯 합계를 나레이션 길이에 맞춘다 (비율 유지)
  const sum = slots.reduce((a, b) => a + b, 0);
  slots = slots.map((d) => (d * total) / sum);
  const starts = slots.map((_, i) => slots.slice(0, i).reduce((a, b) => a + b, 0));
  const frames = pieceFrameCounts(slots, FPS);

  const effects = input.options.autoEffects;
  const pieces: string[] = [];
  for (const [i, f] of sceneFiles.entries()) {
    await onProgress(`장면 맞추는 중... (${i + 1}/${sceneFiles.length})`, 0.05 + (0.45 * i) / sceneFiles.length);
    const out = w(`piece_${String(i).padStart(3, '0')}.mp4`);
    if (isImage(f, input.scenes[i]!.kind)) await renderImageSlot(f, frames[i]!, i, out);
    else await renderVideoSlot(f, frames[i]!, out, input.pushIn, { head: !effects && i > 0, tail: !effects && i < sceneFiles.length - 1 });
    pieces.push(out);
  }
  const video = w('video.mp4');
  await concatVideos(pieces, video);
  if (input.view.zoom !== 100 || input.view.x || input.view.y) {
    await applyView(video, input.view, total, w('video_view.mp4'));
    await fs.rename(w('video_view.mp4'), video);
  }

  // 장면별 비트: 해당 장면 안에서 시작하는 자막 줄들
  const beats: MotionBeatInfo[] = slots.map((d, i) => {
    const s = starts[i]!;
    const e = s + d;
    const text = input.cues.filter((c) => c.start >= s - 0.01 && c.start < e - 0.01).map((c) => c.text).join('\n');
    return { start: s, end: e, text: text || ' ' };
  });
  const switchTimes = starts.slice(1);

  if (effects) {
    const wins = [...punchZoomWindows(beats), ...transitionZoomWindows(motionExtras(beats, input.seed ?? 0), beats)];
    if (wins.length) {
      await onProgress('확대 모션을 넣는 중...', 0.55);
      await applyPunchZooms(video, w('video_zoom.mp4'), wins, FPS);
      await fs.rename(w('video_zoom.mp4'), video);
    }
  }

  await onProgress('나레이션·배경음악·효과음을 섞는 중...', 0.7);
  const extras = userSfx ? [{ file: userSfx, start: input.userSfx!.start, end: input.userSfx!.end, volume: input.userSfx!.volume }] : [];
  if (input.clipSound) {
    for (const [i, f] of sceneFiles.entries()) {
      if (!isImage(f, input.scenes[i]!.kind) && (await hasAudio(f))) extras.push({ file: f, start: starts[i]!, end: starts[i]! + slots[i]!, volume: 1 });
    }
  }
  await mixAudio({
    narration,
    duration: total,
    bgm,
    bgmVolume: Math.min(1, Math.max(0, input.bgm?.volume ?? 0.18)),
    bgmRange: input.bgm && { start: input.bgm.start, end: input.bgm.end },
    extras,
    sfx: effects ? planSfx(beats, switchTimes, 'viral', input.seed ?? 0) : [],
    sfxFiles: await ensureSfx(w('sfx')),
  }, w('audio.m4a'));

  await onProgress('자막과 안내 문구를 입히는 중...', 0.8);
  const ass = buildOverlayAss({
    cues: input.cues,
    subtitle: input.subtitle,
    options: input.options,
    width: OUT_W,
    height: OUT_H,
    total,
    motion: effects ? { beatStarts: starts, beats, streamSwitchTimes: switchTimes, preset: 'full', lang: 'ko', seed: input.seed ?? 0 } : undefined,
  });
  await fs.writeFile(w('subs.ass'), ass, 'utf8');
  const outFile = w('out.mp4');
  await mux(video, w('audio.m4a'), w('subs.ass'), FONTS_DIR, outFile);

  if (thumb) {
    await onProgress('썸네일을 앞에 붙이는 중...', 0.95);
    await prependStill(outFile, thumb, THUMBNAIL_SECONDS, w('with-thumb.mp4'));
    await fs.rename(w('with-thumb.mp4'), outFile);
  }
  await onProgress('완료', 1);
  return outFile;
}
