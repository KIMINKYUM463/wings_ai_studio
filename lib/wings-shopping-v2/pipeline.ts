import { autoOutReason, ensureBeatClips, keepMinimum, lowTextPool, textArea } from './clip-text';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { nanoid } from 'nanoid';
import { getProject, newProjectId, projectDir, saveNewProject, setJob, updateProject } from './store';
import { BROWSER_KEY_HEADERS, requestHeader } from './request-ctx';
import { LocalizeSchema, applyLocalization, cloneProjectFiles, localizePrompt, requireLang } from './i18n/localize';
import type { Clip, MosaicMode, Project, Source, Stage } from './types';
import { detectPlatform, download, normalizeYoutubeUrl } from './media/ytdlp';
import {
  applyPunchZooms, composeTemplate, concatAudios, concatVideos, cutsToClips, detectScenes, ensureBrowserPlayable, extractFrame, mux, OUT_H, OUT_W, probeDuration, probeFootage, probeSize, probeTargetFps, renderPiece, runFfmpeg, trimSpeechSilence,
} from './media/ffmpeg';
import { beatCalloutMotionLines, punchZoomWindows , motionExtras, transitionZoomWindows } from './motion/ass';
import { analyzeItem, analyzeReference, analyzeReferenceYoutube, describeClips, detectContentBox, detectTextBoxes, generateJson, writeScript, writeSsulScript } from './ai/gemini';
import { DEFAULT_REMIX_TEMPLATE_ID, getRemixTemplate, getTemplate } from './templates/catalog';
import { prependStill } from './thumbnails/render';
import { buildTemplateAss } from './templates/ass';
import { applyVideoFit } from './templates/video-fit';
import { templateData, modeDefaults } from './ssul/settings';
import { getPlaybook } from './ssul/playbook';
import { getCustomStructure } from './ssul/custom-structures';
import type { SsulScriptOptions } from './ssul/prompt';

/** 구조 복제 템플릿을 골랐으면 보관함에서 꺼내 대본 옵션에 붙인다 (지워졌으면 자동 추천으로) */
async function withCustomStructure(o: SsulScriptOptions): Promise<SsulScriptOptions> {
  if (!o.structureId?.startsWith('custom:')) return o;
  const custom = await getCustomStructure(o.structureId);
  return custom ? { ...o, custom } : { ...o, structureId: 'auto' };
}
import { canonicalUrl, ensureSearchQueries, sameVideo, searchVideos } from './search/search';
import { resolveThumbnail, saveThumbnail } from './search/thumbnails';
import { defaultVoice, listVoices, synthesize as tts, voiceStyle } from './tts';
import { GeminiVoiceError, resumableQuotaError, retryMinuteLimit } from '../gemini-voice-error';

import {
  PAD,
  pieceFrameCounts,
  pieceOutputDuration,
  planContinuousOriginalStreams,
  timedMasksForPiece,
  type SegmentPiece,
} from './sync';
import { buildAss, lineTimings, splitLines, type Cue } from './subtitles';
import { fxSettings } from './audio/settings';
import { generateBgm } from './audio/bgm';
import { ensureSfx, planSfx } from './audio/sfx';
import { mixAudio } from './audio/mix';
import { screenAffiliate, disclosureLines, overlayChoices, withDisclosure } from './publish/disclosure';
import { packText } from './publish/pack';
import { langFonts, withLangFont } from './i18n/fonts';
import { badgeLines, badgeStyle, itemSpans } from './review/badge';
import { itemNames, reviewQueries } from './review/search';
import { isStoryMode, type Beat, type CharAlignment, type StoryMode } from './types';
import { downloadSourceVideo } from '@/lib/shotform-auto-edit-ffmpeg';
import { withTimeout } from '@/lib/shotform-auto-edit-script-step';
import { remixScriptTemplatePrompt } from '@/lib/shotform-remix-script-templates';
import { synthesizeChosenLine } from '@/lib/shotform-remix-chosen-tts';
import { ttsProviderFromVoiceId } from '@/lib/shotform-tts-providers';
import { removeChineseSubtitlesFromLocalFile } from '@/lib/shotform-vmake-client';
import { hasLook, lookFilter } from './clip-look';
import { coveringPatch, planBeatParts, switchTimesOf, type Footage } from './beat-plan';
import { fillTextInPiece } from './media/text-fill';
import { VMAKE_SUBTITLE_REMOVAL_TIMEOUT_MS } from '@/lib/shotform-vmake-subtitle-removal';
import { mvpAudioCatalogItem } from '@/lib/mvp-studio-audio-catalog';

export const REF_SOURCE_ID = 'ref';
const FONTS_DIR = process.env.FONTS_DIR || path.join(process.cwd(), 'public', 'fonts');

const rel = (id: string, ...p: string[]) => path.join(projectDir(id), ...p);
const exists = (f: string) => fs.access(f).then(() => true, () => false);
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function pool<T>(items: T[], limit: number, fn: (t: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, async () => {
    while (queue.length) await fn(queue.shift()!);
  }));
}

// 지금 이 서버 프로세스에서 실제로 돌고 있는 작업. 핫리로드 후에도 유지되도록 globalThis에 둔다.
const g = globalThis as unknown as { __liveJobs?: Set<string> };
const live = (g.__liveJobs ??= new Set<string>());
const jobKey = (id: string, stage: Stage) => `${id}:${stage}`;

export function isRunning(id: string, stage: Stage): boolean {
  return live.has(jobKey(id, stage));
}

/** 이 프로젝트에서 어떤 단계든 돌고 있는지 */
export function hasLiveJob(id: string): boolean {
  return [...live].some((key) => key.startsWith(`${id}:`));
}

/** 여러 단계를 한꺼번에 점유한다 (예: 올린 영상 바꿔 끼우는 동안 렌더·다시 만들기 막기). 이미 돌고 있으면 null */
export function claimStages(id: string, stages: Stage[]): (() => void) | null {
  const keys = stages.map((st) => jobKey(id, st));
  if (keys.some((k) => live.has(k))) return null;
  keys.forEach((k) => live.add(k));
  return () => keys.forEach((k) => live.delete(k));
}

/**
 * 작업 실행 래퍼: 상태를 running → done/error로 기록한다. 예외를 던지지 않는다.
 * 같은 단계가 이미 돌고 있으면 아무것도 하지 않는다. 확인과 점유가 같은 틱에서 일어나서 연속 클릭에도 안전하다.
 */
export async function runJob(id: string, stage: Stage, fn: (progress: (m: string, p?: number) => Promise<unknown>) => Promise<void>) {
  const key = jobKey(id, stage);
  if (live.has(key)) return;
  live.add(key);
  const progress = (message: string, p?: number) => setJob(id, stage, { state: 'running', message, progress: p });
  try {
    await progress('시작하는 중...', 0);
    await fn(progress);
    await setJob(id, stage, { state: 'done', progress: 1 });
  } catch (e) {
    console.error(`[${stage}]`, e);
    await setJob(id, stage, { state: 'error', message: msg(e) }).catch(() => {});
  } finally {
    live.delete(key);
  }
}
const job = runJob;

/** 저장된 상태는 running인데 실제로 도는 작업이 없으면(서버 재시작 등) 중단됨으로 보여준다. */
export function withLiveJobs(p: Project): Project {
  const jobs = { ...p.jobs };
  for (const [stage, j] of Object.entries(jobs) as [Stage, NonNullable<Project['jobs'][Stage]>][]) {
    if (j.state === 'running' && !isRunning(p.id, stage)) {
      jobs[stage] = { ...j, state: 'error', message: '작업이 중단되었습니다 (서버 재시작). 다시 실행해 주세요.' };
    }
  }
  return { ...p, jobs, cleanFresh: !!p.clean && p.clean.key === cleanKey(p) };
}

/** 앞 단계가 바뀌었을 때 뒤 단계 데이터를 정리한다. */
export function markStale(p: Project): void {
  const srcIds = p.sources ? new Set(p.sources.map((s) => s.id)) : null;
  const valid = new Set(p.clips.filter((c) => !c.excluded && (!srcIds || srcIds.has(c.sourceId))).map((c) => c.id));
  for (const b of p.script?.beats ?? []) if (b.clipId && !valid.has(b.clipId)) b.clipId = null;
  if (p.output) p.output.stale = true;
}

/** 음성 생성 방식이 바뀌면 올린다 → 예전 음성 파일은 다시 만들어짐 (v2: Gemini 문장만 전송 + 속도 보정) */
const TTS_VERSION = 'v2';
export const ttsHash = (text: string, voiceId: string, speed: number) =>
  crypto.createHash('sha1').update(`${text}|${voiceId}|${speed}|${TTS_VERSION}`).digest('hex').slice(0, 16);

// ① 분석
export function runAnalyze(id: string) {
  return job(id, 'analyze', async (progress) => {
    const p = await getProject(id);
    if (p.item) {
      // 품목으로 시작: 참고 영상이 없으니 품목 정보로 검색어를 만들고 바로 영상을 찾는다
      await progress(`AI가 '${p.item}' 소개 영상을 찾을 검색어를 만드는 중...`, 0.3);
      const analysis = await analyzeItem(p.item);
      await updateProject(id, (x) => { x.analysis = analysis; x.name = analysis.productName || p.item!; });
      void runSearch(id);
      return;
    }
    const url = normalizeYoutubeUrl(p.referenceUrl) ?? p.referenceUrl;
    const file = rel(id, 'sources', `${REF_SOURCE_ID}.mp4`);
    await progress('레퍼런스 영상을 내려받는 중...', 0.1);
    let dl: { file: string; duration: number; title?: string } = { file, duration: 0 };
    const youtubeUrl = normalizeYoutubeUrl(p.referenceUrl);
    let downloaded = true;
    if (await exists(file)) dl.duration = await probeDuration(file);
    else {
      try {
        dl = await download(url, file);
      } catch (e) {
        // 유튜브가 서버 다운로드를 막아도 분석은 Gemini 가 주소로 직접 볼 수 있다
        if (!youtubeUrl) {
          console.error('[wings-v2] reference download', e);
          throw new Error('이 링크에서 영상을 받지 못했어요. 유튜브·틱톡·인스타·샤오홍슈 영상 주소인지 확인해 주세요');
        }
        downloaded = false;
      }
    }
    await progress('AI가 영상을 분석하는 중... (1~2분)', 0.4);
    const analysis = downloaded ? await analyzeReference(file) : await analyzeReferenceYoutube(youtubeUrl!);
    if (!downloaded && !analysis.duration) analysis.duration = analysis.estimatedDurationSec || 0;
    await updateProject(id, (x) => {
      x.analysis = analysis;
      x.name = analysis.productName || x.name;
      if (!downloaded) return;
      x.referenceSourceId = REF_SOURCE_ID;
      if (!x.sources.some((s) => s.id === REF_SOURCE_ID)) {
        x.sources.unshift({ id: REF_SOURCE_ID, url: p.referenceUrl, platform: detectPlatform(p.referenceUrl), title: dl.title ?? '레퍼런스', file: `sources/${REF_SOURCE_ID}.mp4`, duration: dl.duration, status: 'ready' });
      }
    });
  });
}

// ② 검색
export function runSearch(id: string) {
  return job(id, 'search', async (progress) => {
    const p = await getProject(id);
    if (!p.analysis) throw new Error('먼저 영상 분석을 끝내야 합니다');
    await progress('YouTube·TikTok·Instagram·더우인·샤오홍슈에서 검색하는 중...', 0.2);
    const warnings: string[] = [];
    // 썰·리믹스 공통: YouTube·TikTok 검색어가 비어 있으면 상품명·키워드로 채운다
    const filled = ensureSearchQueries(p.analysis);
    const queries = p.mode === 'review' ? reviewQueries(filled, p.reviewInfo) : filled;
    await updateProject(id, (x) => {
      if (x.analysis) x.analysis.searchQueries = queries;
    });
    const limit = p.mode === 'review' ? Math.min(8, Math.max(4, itemNames(p.reviewInfo).length + 2)) : 4;
    const found = await searchVideos(queries, [p.referenceUrl], (w) => warnings.push(w), limit);
    // 품목으로 시작했으면 한글 제목에 품목명이 없는 영상(예: 사과인데 복숭아)은 뺀다. 외국어 제목은 남긴다
    const words = (p.item ?? '').split(/\s+/).filter((w) => /^[가-힣]+$/.test(w)); // "완도 전복" → 완도·전복 중 하나라도
    const results = words.length ? found.filter((r) => !/[가-힣]/.test(r.title ?? '') || words.some((w) => (r.title ?? '').includes(w))) : found;
    await progress(`썸네일을 가져오는 중... (${results.length}개)`, 0.7);
    await pool(results, 6, async (r) => {
      r.thumbnail = await resolveThumbnail(r);
      // 틱톡·더우인 썸네일 주소는 몇 시간 뒤 만료돼 검은 칸이 되므로 지금 받아 저장해 둔다
      r.thumbFile = await saveThumbnail(projectDir(id), r).catch(() => undefined);
    });
    // 링크로 직접 넣은 영상은 「다시 찾기」를 눌러도 남긴다 (맨 앞에)
    await updateProject(id, (x) => {
      const manual = (x.searchResults ?? []).filter((r) => r.manual);
      x.searchResults = [...manual, ...results.filter((r) => !manual.some((m) => sameVideo(m.url, r.url)))];
      x.searchWarnings = warnings;
    });
  });
}

// ③ 소스 다운로드 + 장면 라이브러리
/** 다른 상품 판별용: 상품 이름 + 참고 영상 속 모습 (이름만 주면 '업소용 대형 분쇄기'도 같은 다지기로 본다) */
export function productLook(a?: { productName?: string; scenes?: { description?: string }[] }): string | undefined {
  if (!a?.productName) return undefined;
  const look = (a.scenes ?? []).map((s) => s.description ?? '').filter(Boolean).slice(0, 3).join(' / ').slice(0, 300);
  return look ? `${a.productName} — 참고 영상 속 모습: ${look}` : a.productName;
}

export function runSources(id: string) {
  return job(id, 'sources', async (progress) => {
    // 선택 목록과 소스 목록 동기화
    await updateProject(id, (x) => {
      // 같은 영상의 다른 URL 형태(shorts / watch / youtu.be)는 같은 소스로 본다
      const keep = new Set(x.selected.map(canonicalUrl));
      // URL 없는 소스(직접 업로드)는 항상 유지
      x.sources = x.sources.filter((s) => !s.url || keep.has(canonicalUrl(s.url)) || s.id === REF_SOURCE_ID);
      for (const url of x.selected) {
        // 이미 있는 소스도 새 검색 결과에 재생 주소가 있으면 채운다 (예전에 실패한 샤오홍슈를 다시 받을 수 있게)
        const old = x.sources.find((s) => s.url && sameVideo(s.url, url));
        const fresh = x.searchResults?.find((r) => r.url === url)?.directUrl;
        if (old && fresh && old.status !== 'ready') { old.directUrl = fresh; old.url = url; }
        if (!old) {
          const hit = x.searchResults?.find((r) => r.url === url);
          x.sources.push({ id: nanoid(8).replace(/[^A-Za-z0-9]/g, 'x'), url, platform: detectPlatform(url), title: hit?.title, directUrl: hit?.directUrl, status: 'pending' });
        }
      }
      const refPicked = x.selected.some((u) => sameVideo(u, x.referenceUrl));
      const ids = new Set(x.sources.filter((s) => s.id !== REF_SOURCE_ID || refPicked).map((s) => s.id));
      x.clips = x.clips.filter((c) => ids.has(c.sourceId));
      markStale(x);
    });

    const p = await getProject(id);
    const refPicked = p.selected.some((u) => sameVideo(u, p.referenceUrl));
    if (!p.sources.some((s) => s.id !== REF_SOURCE_ID || refPicked)) throw new Error('담은 영상이 없어요. 검색 결과에서 쓸 영상을 먼저 담아 주세요');
    const todo = p.sources.filter((s) => (s.id !== REF_SOURCE_ID || refPicked) && (s.status !== 'ready' || !p.clips.some((c) => c.sourceId === s.id)));
    let done = 0;
    await pool(todo, 3, async (s) => {
      const res = await processSource(id, s, productLook(p.analysis));
      await updateProject(id, (x) => {
        const t = x.sources.find((y) => y.id === s.id);
        if (!t) return;
        Object.assign(t, res.source);
        x.clips = x.clips.filter((c) => c.sourceId !== s.id).concat(res.clips);
        // 리믹스 선택 영상으로 시작한 프로젝트는 실제 원본 최대 길이를 대본 기준 길이로 반영한다
        if (!x.referenceSourceId && x.analysis) {
          const maxReady = x.sources.reduce((m, row) => Math.max(m, row.duration ?? 0), 0);
          if (maxReady > 5) x.analysis.duration = maxReady;
        }
      });
      done++;
      await progress(`영상 처리 중... (${done}/${todo.length})`, done / Math.max(1, todo.length));
    });
    // 자동으로 뺀 장면이 많아 쓸 장면이 모자라면 덜 나쁜 것부터 되살린다 (모든 소스를 받은 뒤 한 번)
    if (todo.length) await updateProject(id, (x) => keepMinimum(x.clips));
  });
}

async function processSource(id: string, s: Source, product?: string): Promise<{ source: Partial<Source>; clips: Clip[] }> {
  const relFile = s.file ?? `sources/${s.id}.mp4`;
  const file = rel(id, relFile);
  let duration = s.duration;
  try {
    if (!(await exists(file))) {
      const preferDirectFirst = s.platform === 'douyin' || s.platform === 'xiaohongshu';
      if (preferDirectFirst && s.directUrl) {
        await fs.mkdir(path.dirname(file), { recursive: true });
        try {
          await downloadSourceVideo(s.directUrl, file);
          duration = await probeDuration(file);
        } catch {
          await fs.rm(file, { force: true }).catch(() => {});
        }
      }
      if (!(await exists(file)) && s.url) {
        try {
          const dl = await download(s.url, file);
          duration = dl.duration;
        } catch (dlErr) {
          if (!preferDirectFirst && s.directUrl) {
            await fs.mkdir(path.dirname(file), { recursive: true });
            await downloadSourceVideo(s.directUrl, file);
            duration = await probeDuration(file);
          } else {
            throw dlErr;
          }
        }
      }
      if (!(await exists(file))) {
        return { source: { status: 'needsUpload', error: '파일이 없습니다' }, clips: [] };
      }
    }
    if (await ensureBrowserPlayable(file)) duration = await probeDuration(file);
    duration ??= await probeDuration(file);
  } catch (e) {
    return { source: { status: 'needsUpload', error: `다운로드 실패: ${msg(e).slice(0, 200)}` }, clips: [] };
  }
  try {
    const cuts = await detectScenes(file);
    const base = cutsToClips(cuts, duration, s.id);
    let desc: Awaited<ReturnType<typeof describeClips>> = [];
    try {
      desc = await describeClips(file, base, product);
    } catch (e) {
      console.error('describeClips', e);
    }
    const byId = new Map(desc.map((d) => [d.id, d]));
    const clips: Clip[] = base.map((c) => ({
      ...c,
      description: byId.get(c.id)?.description ?? '',
      shotType: byId.get(c.id)?.shotType ?? '',
      hasBurnedText: byId.get(c.id)?.hasBurnedText ?? false,
      quality: byId.get(c.id)?.quality ?? 3,
      textBoxes: byId.get(c.id)?.textBoxes ?? [],
    }));
    await fs.mkdir(rel(id, 'frames'), { recursive: true });
    for (const c of clips) {
      await extractFrame(file, (c.start + c.end) / 2, rel(id, 'frames', `${c.id}.jpg`)).catch(() => {});
    }
    await refineTextBoxes(id, file, clips);
    // 글자 범벅·다른 상품 장면은 처음부터 빼 둔다 (장면 목록에서 다시 켤 수 있음)
    for (const c of clips) {
      c.offProduct = byId.get(c.id)?.offProduct;
      c.lookMatch = byId.get(c.id)?.lookMatch;
      c.autoOut = autoOutReason(c);
      if (c.autoOut) c.excluded = true;
    }
    const contentBox = await findContentBox(id, s.id, file, duration);
    return { source: { status: 'ready', file: relFile, duration, error: undefined, contentBox, cuts }, clips };
  } catch (e) {
    return { source: { status: 'error', error: msg(e).slice(0, 300) }, clips: [] };
  }
}

/**
 * 장면마다 정지 화면 2장(30%, 70% 지점)으로 글자 위치를 다시 찾아 textBoxes를 덮어쓴다.
 * 영상 전체를 보고 짐작한 위치보다 정확하다. 실패하면 기존 값을 그대로 둔다.
 */
export async function refineTextBoxes(id: string, file: string, clips: Clip[]) {
  try {
    const dir = rel(id, 'frames', 'det');
    await fs.mkdir(dir, { recursive: true });
    const scan = async (list: Clip[], at: readonly number[]) => {
      const images: { key: string; file: string }[] = [];
      for (const c of list) {
        for (const f of at) {
          const out = path.join(dir, `${c.id}_${Math.round(f * 100)}.jpg`);
          await extractFrame(file, c.start + (c.end - c.start) * f, out, 720);
          images.push({ key: `${c.id}_${Math.round(f * 100)}`, file: out });
        }
      }
      const found = await detectTextBoxes(images);
      return new Map(list.map((c) => [c.id, at.flatMap((f) => found[`${c.id}_${Math.round(f * 100)}`] ?? [])]));
    };
    const first = await scan(clips, [0.3, 0.7]);
    // 글자가 잠깐씩만 뜨는 영상(더우인 자막)은 두 장 모두 빈 화면일 수 있다 → 글자가 있다는 장면은 세 장 더 본다
    const retry = clips.filter((c) => c.hasBurnedText && !first.get(c.id)?.length);
    const second = retry.length ? await scan(retry, [0.1, 0.5, 0.9]) : new Map<string, number[][]>();
    for (const c of clips) {
      const boxes = [...(first.get(c.id) ?? []), ...(second.get(c.id) ?? [])];
      // 다시 봐도 못 찾으면 영상 전체를 보고 짐작한 위치(c.textBoxes)를 그대로 둔다
      if (boxes.length || !c.hasBurnedText) c.textBoxes = boxes;
    }
  } catch (e) {
    console.error('refineTextBoxes', e);
  }
}

/** 소스가 템플릿 영상(제목 띠·앱 UI 등)이면 실제 푸티지 영역을 찾는다. 실패하면 자르지 않는다. */
async function findContentBox(id: string, sourceId: string, file: string, duration: number): Promise<number[] | undefined> {
  try {
    const dir = rel(id, 'frames', 'det');
    await fs.mkdir(dir, { recursive: true });
    const frames = [];
    for (const f of [0.3, 0.7]) {
      const out = path.join(dir, `${sourceId}_content_${f}.jpg`);
      await extractFrame(file, duration * f, out, 540);
      frames.push(out);
    }
    return await detectContentBox(frames);
  } catch (e) {
    console.error('findContentBox', e);
    return undefined;
  }
}

function proportionalAlignment(text: string, duration: number): CharAlignment {
  const chars = [...text.replace(/\s*\n\s*/g, ' ').trim()];
  if (!chars.length) return { chars: [], starts: [], ends: [] };
  const step = Math.max(0.01, duration / chars.length);
  return {
    chars,
    starts: chars.map((_, idx) => Math.round(idx * step * 10000) / 10000),
    ends: chars.map((_, idx) => Math.round((idx + 1) * step * 10000) / 10000),
  };
}

// ④ 대본
export function runScript(id: string) {
  return job(id, 'script', async (progress) => {
    const p = await getProject(id);
    if (!p.analysis) throw new Error('먼저 영상 분석을 끝내야 합니다');
    const usable = p.clips.filter((c) => !c.excluded);
    if (!usable.length) throw new Error('사용할 클립이 없습니다. 영상 선택 단계를 먼저 끝내세요');
    await progress('AI가 대본을 쓰고 장면을 고르는 중...', 0.3);
    const target = Math.min(50, Math.max(20, p.analysis.duration || p.analysis.estimatedDurationSec || 32));
    if (p.lang && p.lang !== 'ko') throw new Error('해외판은 대본을 새로 쓰지 않습니다. 원본(한국어) 프로젝트에서 대본을 고친 뒤 해외판을 다시 만들거나, 여기서 문장을 직접 고치세요');
    const story = isStoryMode(p.mode);
    const maxSec = p.mode === 'review' ? 50 : 48;
    const facts = p.mode === 'travel' ? p.travelInfo : p.mode === 'review' ? p.reviewInfo : undefined;
    const structurePrompt = p.scriptTemplateId ? remixScriptTemplatePrompt(p.scriptTemplateId) : undefined;
    // 쇼핑 숏폼: 중국어 등 글자가 박힌 장면은 모자이크해도 티가 나서 글자 적은 장면 위주로 고른다
    const pool = story ? usable : lowTextPool(usable);
    const rawScript = story
      ? await writeSsulScript(p.analysis, usable, await withCustomStructure({ ...(p.ssul ?? modeDefaults(p.mode as StoryMode)), targetSeconds: p.ssul?.targetSeconds || Math.min(maxSec, Math.max(22, target)) }), getPlaybook(p.mode), facts)
      : await writeScript(p.analysis, pool, target, structurePrompt, !!p.item);
    const script = { ...rawScript, beats: ensureBeatClips(rawScript.beats, pool) };
    await updateProject(id, (x) => {
      x.script = script;
      markStale(x);
    });
  });
}

export type ExtraTtsKeys = {
  typecastApiKey?: string;
  elevenlabsApiKey?: string;
};

// ④-2 음성
export function runTts(id: string, extraKeys?: ExtraTtsKeys) {
  // 본문에 키가 없으면 브라우저가 헤더로 실어 보낸 수강생 본인 키를 쓴다
  const typecastApiKey = extraKeys?.typecastApiKey || requestHeader(BROWSER_KEY_HEADERS.typecast) || undefined;
  const elevenlabsApiKey = extraKeys?.elevenlabsApiKey || requestHeader(BROWSER_KEY_HEADERS.elevenlabs) || undefined;
  return job(id, 'tts', async (progress) => {
    let p = await getProject(id);
    if (!p.script?.beats.length) throw new Error('대본이 없습니다');
    const empty = p.script.beats.flatMap((b, i) => (b.text.trim() ? [] : [i + 1]));
    if (empty.length) throw new Error(`${empty.join(', ')}번 장면 대본이 비어 있어요. 글을 넣거나 그 장면을 지워 주세요`);

    const customProvider = p.customVoice?.voiceId ? ttsProviderFromVoiceId(p.customVoice.voiceId) : null;
    if (customProvider && p.customVoice) {
      const { voiceId, style, speed } = p.customVoice;
      const beats = p.script.beats;
      const errors: string[] = [];
      for (let i = 0; i < beats.length; i++) {
        const b = beats[i];
        const spokenText = b.text.replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim();
        if (!spokenText) continue;
        const hash = ttsHash(b.text, `${voiceId}:${style}`, speed);
        if (b.tts?.textHash === hash && (await exists(rel(id, b.tts.file)))) continue;
        await progress(`음성 생성 중... (${i + 1}/${beats.length})`, i / beats.length);
        try {
          const r = await synthesizeChosenLine(
            {
              voiceId,
              style,
              speed,
              typecastApiKey,
              elevenlabsApiKey,
            },
            spokenText,
            rel(id, 'tts', b.id),
          );
          const relOut = `tts/${path.basename(r.file)}`;
          const alignment = proportionalAlignment(b.text, r.duration);
          await updateProject(id, (x) => {
            const t = x.script?.beats.find((y) => y.id === b.id);
            if (t && t.text === b.text) t.tts = { file: relOut, duration: r.duration, alignment, textHash: hash };
            if (x.output) x.output.stale = true;
          });
        } catch (e) {
          errors.push(`${i + 1}번: ${msg(e)}`);
          await dropStaleTts(id, b.id);
        }
      }
      if (errors.length) throw new Error(`일부 문장의 음성을 만들지 못했어요. 다른 목소리가 섞이지 않게 실패한 문장은 비워 뒀어요 — ${errors.join(' / ')}`);
      return;
    }

    const voices = await listVoices();
    if (!voices.length) throw new Error('사용 가능한 목소리가 없습니다');
    // 목소리가 없거나 예전 제공자(예: Google) 목소리면 현재 제공자(Gemini)의 모드별 기본 목소리로 바꾼다
    if (!p.voice.voiceId || !voices.some((v) => v.id === p.voice.voiceId)) {
      const d = defaultVoice(p.mode);
      p = await updateProject(id, (x) => { x.voice = voices.some((v) => v.id === d.voiceId) ? d : { voiceId: voices[0].id, speed: x.voice.speed }; });
    }
    const { voiceId, speed } = p.voice;
    const beats = p.script!.beats;
    const errors: string[] = [];
    let quota: GeminiVoiceError | undefined;
    for (let i = 0; i < beats.length; i++) {
      const b = beats[i];
      const hash = ttsHash(b.text, voiceId, speed);
      const out = `tts/${b.id}.mp3`;
      if (b.tts?.textHash === hash && (await exists(rel(id, b.tts.file)))) continue;
      // 하루 한도거나 기다려도 안 풀린 한도면 더 요청하지 않고, 예전 목소리만 비운다
      if (quota) { await dropStaleTts(id, b.id); continue; }
      try {
        const r = await retryMinuteLimit(async () => {
          await progress(`음성 생성 중... (${i + 1}/${beats.length})`, i / beats.length);
          try {
            return await tts(b.text, voiceId, speed, { prev: beats[i - 1]?.text, next: beats[i + 1]?.text, style: voiceStyle(p.mode), lang: p.lang }, rel(id, out));
          } catch (e) {
            if (e instanceof GeminiVoiceError && e.quota && !e.daily) await progress(`Gemini 1분 한도가 풀리길 기다리는 중... (${i + 1}/${beats.length}) 자동으로 이어서 만들어요`, i / beats.length);
            throw e;
          }
        });
        await updateProject(id, (x) => {
          const t = x.script?.beats.find((y) => y.id === b.id);
          if (t && t.text === b.text) t.tts = { file: out, duration: r.duration, alignment: r.alignment, textHash: hash };
          if (x.output) x.output.stale = true;
        });
      } catch (e) {
        // 한도 안내는 장면마다 되풀이하지 않고 한 번만
        if (e instanceof GeminiVoiceError && e.quota) quota = e;
        else errors.push(`${i + 1}번: ${msg(e)}`);
        await dropStaleTts(id, b.id);
      }
    }
    if (quota) throw resumableQuotaError(quota);
    if (errors.length) throw new Error(`일부 문장의 음성을 만들지 못했어요. 다른 목소리가 섞이지 않게 실패한 문장은 비워 뒀어요 — ${errors.join(' / ')}`);
  });
}

/** 새 목소리로 못 만든 문장의 예전 음성을 지운다 (예전 목소리가 섞여 남지 않게) */
async function dropStaleTts(id: string, beatId: string) {
  await updateProject(id, (x) => {
    const t = x.script?.beats.find((y) => y.id === beatId);
    if (t) delete t.tts;
    if (x.output) x.output.stale = true;
  }).catch(() => {});
}

function expectedBeatHash(p: Project, b: Beat): string {
  if (p.customVoice?.voiceId && ttsProviderFromVoiceId(p.customVoice.voiceId)) {
    return ttsHash(b.text, `${p.customVoice.voiceId}:${p.customVoice.style}`, p.customVoice.speed);
  }
  return ttsHash(b.text, p.voice.voiceId, p.voice.speed);
}

function scaleAlignment(alignment: CharAlignment, newDuration: number): CharAlignment {
  const oldEnd = alignment.ends.length ? alignment.ends[alignment.ends.length - 1]! : 0;
  if (oldEnd <= 0.02 || newDuration <= 0.02) return alignment;
  const ratio = newDuration / oldEnd;
  return {
    chars: alignment.chars,
    starts: alignment.starts.map((t) => Math.round(t * ratio * 10000) / 10000),
    ends: alignment.ends.map((t) => Math.round(t * ratio * 10000) / 10000),
  };
}

export type ExtraRenderOptions = {
  vmakeApiKey?: string;
  vmakeSecretAccessKey?: string;
  /** true일 때만 보관된 Vmake 영상을 무시하고 새로 Vmake 유료 API를 호출한다 */
  forceVmake?: boolean;
};

/** 프로젝트에 Vmake 자막 제거 완료 마스터 영상(vmake-clean.mp4)이 있는지 확인하고, 이전 버전 폴더에 있으면 승격 보관한다 */
export async function ensureVmakeMasterPath(id: string): Promise<string | null> {
  const master = rel(id, 'vmake-clean.mp4');
  if (await exists(master)) return master;

  const p = await getProject(id).catch(() => null);
  const wasVmake = p && (p.mosaicMode === 'vmake' || p.mosaic === false);
  if (wasVmake) {
    for (const candidate of [rel(id, 'vmake-cache', 'legacy.mp4'), rel(id, 'render', 'video.mp4')]) {
      const st = await fs.stat(candidate).catch(() => null);
      if (st && st.size > 50_000) {
        await fs.copyFile(candidate, master).catch(() => {});
        if (await exists(master)) return master;
      }
    }
  }
  return null;
}

const mosaicModeOf = (p: Project): MosaicMode => p.mosaicMode ?? (p.mosaic === false ? 'vmake' : 'v2');

/** 렌더에 쓸 템플릿 (썰 모드 또는 리믹스 커스텀 템플릿) */
function renderTemplateOf(p: Project) {
  const storyMode = isStoryMode(p.mode);
  const remixTpl = !storyMode && p.remixTemplateId && p.remixTemplateId !== DEFAULT_REMIX_TEMPLATE_ID
    ? getRemixTemplate(p.remixTemplateId)
    : null;
  const tpl = storyMode ? getTemplate(p.ssul?.templateId) : remixTpl;
  return {
    storyMode,
    template: tpl ? applyVideoFit({ ...tpl, introPoster: tpl.introPoster || !!p.ssul?.introPoster, ...(p.ssul?.coverVariant ? { posterStyle: 'top' as const, posterVariant: p.ssul.coverVariant } : {}), posterBottomFill: !!p.ssul?.coverBottomFill, posterZoom: !!p.ssul?.coverZoom }, p.ssul?.videoFit) : null,
  };
}

/**
 * 자막 지운 영상이 지금 프로젝트와 맞는지 가리는 열쇠.
 * 장면·원본·음성·글자 지우기 방식·영상 크기가 바뀔 때만 달라진다 (효과음·배경음악·모션·자막 디자인은 무관).
 */
export function cleanKey(p: Project): string {
  const { storyMode, template } = renderTemplateOf(p);
  const mode = mosaicModeOf(p);
  const size = storyMode && template && mode !== 'vmake' ? [template.video.w, template.video.h] : null;
  const shortSource = (p.script?.beats ?? []).some((bt) => {
    const c = p.clips.find((x) => x.id === bt.clipId);
    const dur = p.sources.find((x) => x.id === c?.sourceId)?.duration;
    return !!dur && !!bt.tts && dur < bt.tts.duration;
  });
  const data = {
    mode, size,
    sources: p.sources.map((x) => [x.id, x.file, x.status, x.duration, x.contentBox]),
    clips: p.clips.map((c) => [c.id, c.sourceId, c.start, c.end, !!c.excluded, mode === 'v2' ? c.textBoxes : null, !!c.flip, ...(hasLook(c.look) ? [c.look] : [])]),
    tts: (p.script?.beats ?? []).map((bt) => [bt.tts?.file, bt.tts?.textHash]),
    // 문장마다 고른 장면 (문장별로 잘라 쓰므로 장면을 바꾸면 다시 만들어야 함)
    beatClips: (p.script?.beats ?? []).map((bt) => (bt.clipOffset ? `${bt.clipId}@${bt.clipOffset}` : bt.clipId ?? '')),
    // 장면 채우기·모자이크 시각을 고치면서 올림. 유료(vmake)는 다시 만들다 과금되지 않게, 원본이 문장보다 짧아 화면이 멈췄던 경우만 다시 만든다
    // per-beat-4: 문장 화면을 고른 장면 안에서만 씀(깜빡임 수정). vmake 는 올리지 않는다 (다시 만들면 과금)
    // per-beat-5: 모자란 시간에 끼울 장면으로 '인물'(말하는 장면)을 뒤로 미룸
    v: mode !== 'vmake' ? 'per-beat-5' : shortSource ? 'per-beat-2-fill' : 'per-beat-2',
  };
  return crypto.createHash('sha1').update(JSON.stringify(data)).digest('hex').slice(0, 16);
}

const cleanTts = (id: string, i: number) => rel(id, 'clean', `tts_${String(i).padStart(3, '0')}.wav`);

/** 자막 지운 영상이 지금 프로젝트에 맞으면 그 정보를, 아니면 null */
export async function freshClean(p: Project): Promise<Project['clean'] | null> {
  if (!p.clean || p.clean.key !== cleanKey(p)) return null;
  return (await exists(rel(p.id, 'clean', 'video.mp4'))) ? p.clean : null;
}

/**
 * 원본 장면을 1배속으로 이어 붙이고 글자를 지운 영상 + 무음 자른 문장별 음성을 clean/ 에 만든다.
 * 렌더는 이것을 그대로 가져다 효과음·배경음악·모션·자막만 입힌다.
 */
async function buildCleanVideo(id: string, progress: (m: string, f?: number) => Promise<unknown>, opts?: ExtraRenderOptions): Promise<NonNullable<Project['clean']>> {
  const p = await getProject(id);
  const beats = p.script?.beats ?? [];
  if (!beats.length) throw new Error('대본이 없습니다');

  const mosaicMode = mosaicModeOf(p);
  if (mosaicMode === 'vmake' && opts?.forceVmake) {
    // 새로 지우기: 보관된 마스터·조각을 버리고 글자 있는 장면만 다시 Vmake 로 보낸다
    await fs.rm(rel(id, 'vmake-clean.mp4'), { force: true });
    await fs.rm(rel(id, 'vmake-patches'), { recursive: true, force: true });
  }
  const existingVmakeMaster = mosaicMode === 'vmake' ? await ensureVmakeMasterPath(id) : null;

  const vmakeApiKey = (opts?.vmakeApiKey?.trim() || process.env.shotform_vmake_api_key || process.env.VMAKE_API_KEY || '').trim();
  const vmakeSecretAccessKey = (opts?.vmakeSecretAccessKey?.trim() || process.env.shotform_vmake_secret_access_key || process.env.VMAKE_SECRET_ACCESS_KEY || '').trim();
  if (mosaicMode === 'vmake' && !existingVmakeMaster && (!vmakeApiKey || !vmakeSecretAccessKey)) {
    throw new Error('유료 모자이크 지우기를 처음 실행하려면 ShotForm 홈 설정에서 Vmake AI API Key와 Secret Access Key를 입력해 주세요. (또는 「모자이크」를 선택하세요.)');
  }

  const clips = new Map(p.clips.map((c) => [c.id, c]));
  const sources = new Map(p.sources.map((s) => [s.id, s]));
  for (const [i, b] of beats.entries()) {
    if (!b.clipId || !clips.has(b.clipId)) throw new Error(`${i + 1}번 문장에 클립이 없습니다`);
    if (!b.tts || b.tts.textHash !== expectedBeatHash(p, b)) throw new Error(`${i + 1}번 문장의 음성을 다시 생성해야 합니다`);
  }
  const { storyMode, template } = renderTemplateOf(p);
  // Vmake 자막 제거는 1080x1920 풀해상도 마스터로 보관해 템플릿을 바꿔도 화질 손실·재과금 없이 공유한다
  const pieceSize = storyMode && template && mosaicMode !== 'vmake' ? { w: template.video.w, h: template.video.h } : undefined;
  const key = cleanKey(p);
  const work = rel(id, 'clean-work');
  const outDir = rel(id, 'clean');
  await fs.rm(work, { recursive: true, force: true });
  await fs.mkdir(work, { recursive: true });
  // 덮어쓰지 말고 지우고 새로 만든다: 예전 해외판 복제가 하드링크로 원본과 파일을 나눠 쓰고 있을 수 있음
  await fs.rm(outDir, { recursive: true, force: true });
  await fs.mkdir(outDir, { recursive: true });

  // 1) 문장별 음성의 앞뒤·중간 무음을 잘라내고 문장 길이를 정한다
  const durations: number[] = [];
  for (const [i, b] of beats.entries()) {
    const rawTtsPath = rel(id, b.tts!.file);
    const tight = cleanTts(id, i);
    const tightDur = await trimSpeechSilence(rawTtsPath, tight).catch(() => null);
    if (tightDur == null || !(await exists(tight))) {
      await fs.copyFile(rawTtsPath, tight);
      durations.push(b.tts!.duration + PAD);
    } else durations.push(tightDur + PAD);
  }
  const offset = durations.reduce((x, d) => x + d, 0);

  // 원본 영상을 잘게 토막 내거나 슬로모션·정지화면을 걸지 않고, 준비된 원본을 처음부터 1배속 통째로 이어 쓴다
  // 장면이 있는 원본만 (담지 않은 레퍼런스 영상은 쓰지 않음)
  const streamPieces = planContinuousOriginalStreams(p.sources.filter((s) => p.clips.some((c) => c.sourceId === s.id)), p.clips, offset);
  if (!streamPieces.length) throw new Error('렌더링할 원본 영상 파일이 없습니다');

  // 문장마다 음성 길이만큼 움직이는 화면을 1배속으로 채운다. 원본이 짧으면 다음 장면을 일찍 시작하고 검은 화면은 건너뛴다 (편집기 미리보기와 같은 규칙)
  await progress('장면을 음성 길이에 맞추는 중...', 0.02);
  const footage = new Map<string, Footage>();
  for (const src of p.sources) {
    if (!src.file || !p.clips.some((c) => c.sourceId === src.id && (!c.excluded || beats.some((b) => b.clipId === c.id)))) continue;
    const f = await probeFootage(rel(id, src.file), src.contentBox).catch((e) => { console.warn('probeFootage', src.id, e); return null; });
    footage.set(src.id, f ?? { end: src.duration ?? Math.max(...p.clips.filter((c) => c.sourceId === src.id).map((c) => c.end)) });
  }
  const parts = planBeatParts(beats, p.clips, durations, (sid) => footage.get(sid));
  beats.forEach((_, i) => { if (!parts.some((x) => x.beat === i)) throw new Error(`${i + 1}번 문장의 원본 영상 파일이 없습니다`); });
  const partDurations = parts.map(pieceOutputDuration);
  const flipOf = (k: number) => !!clips.get(parts[k]!.clipId)?.flip;
  const lookOf = (k: number, w: number, h: number) => lookFilter(clips.get(parts[k]!.clipId)?.look, w, h);
  /** 이미 9:16 로 만든 영상에서 자를 때: 좌우반전 + 장면 느낌 */
  const cutVf = async (k: number, file: string) => {
    const look = hasLook(clips.get(parts[k]!.clipId)?.look) ? await probeSize(file).then(({ width, height }) => lookOf(k, width, height)) : '';
    const vf = [...(flipOf(k) ? ['hflip'] : []), ...(look ? [look] : [])].join(',');
    return vf ? ['-vf', vf] : [];
  };

  // 장면이 바뀌는 시각 (같은 원본에서 이어지는 곳은 제외) — 전환 효과음·모션용
  const switchTimes = switchTimesOf(parts);

  const stitchedVideoPath = path.join(work, 'video.mp4');

  if (mosaicMode === 'vmake' && existingVmakeMaster) {
    // 이미 자막 지우기를 끝낸 마스터 영상이 있으면 추가 과금·재인코딩 없이 그대로 가져온다
    await progress('보관된 자막 지운 영상을 불러오는 중... (추가 과금 없음)', 0.78);
    const masterDur = await probeDuration(existingVmakeMaster).catch(() => offset);
    if (masterDur + 0.15 >= offset) {
      await fs.copyFile(existingVmakeMaster, stitchedVideoPath);
    } else {
      // 대본이 길어져 보관된 마스터 영상보다 길면 끝부분 정지 없이 자연스럽게 루프해 길이를 맞춘다
      await runFfmpeg([
        '-y', '-stream_loop', '-1', '-i', path.resolve(existingVmakeMaster),
        '-t', offset.toFixed(3), '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '15', '-pix_fmt', 'yuv420p',
        path.resolve(stitchedVideoPath),
      ]);
    }
  } else if (mosaicMode !== 'vmake') {
    // Vmake 는 통째로 보내지 않는다: 아래에서 글자 있는 장면만 모아 한 번에 지운다 (글자 없는 장면은 과금 없음)
    const plan: { piece: SegmentPiece; srcFile: string; out: string }[] = parts.map((piece, idx) => {
      const pieceSrc = sources.get(piece.sourceId);
      if (!pieceSrc?.file) throw new Error('원본 소스 영상 파일이 없습니다');
      return {
        piece,
        srcFile: rel(id, pieceSrc.file),
        out: path.join(work, `stream_${String(idx).padStart(3, '0')}.mp4`),
      };
    });

    const uniqueSrcFiles = [...new Set(plan.map((x) => x.srcFile))];
    const targetFps = await probeTargetFps(uniqueSrcFiles);
    const frames = pieceFrameCounts(plan.map((x) => pieceOutputDuration(x.piece)), targetFps);
    const pieces: string[] = [];
    for (const [k, x] of plan.entries()) {
      const at = (f: number) => ((k + f) / plan.length) * 0.9;
      await progress(`원본 영상 처리 중... (${k + 1}/${plan.length})`, at(0));
      // 간단히 지우기(무료): 쓰는 구간만 잘라 글자 획을 지운 영상으로 바꿔 끼운다
      const erased = mosaicMode === 'sttn'
        ? await fillTextInPiece(x.srcFile, x.piece, p.clips, `${x.out}.erased.mp4`,
          (f) => void progress(`글자를 간단히 지우는 중... (${k + 1}/${plan.length}) ${Math.round(f * 100)}%`, at(f * 0.9)))
        : null;
      const piece = erased ?? x.piece;
      await renderPiece(
        erased ? `${x.out}.erased.mp4` : x.srcFile,
        piece,
        x.out,
        frames[k],
        [],
        pieceSize,
        sources.get(x.piece.sourceId)?.contentBox,
        undefined,
        {
          fps: targetFps,
          timedMasks: mosaicMode === 'v2' ? timedMasksForPiece(p.clips, x.piece) : undefined,
          // 좌우반전: 그 장면을 고른 문장 조각 전체를 뒤집는다 (Vmake 마스터에는 굽지 않고 자를 때 뒤집음)
          flipRanges: flipOf(k)
            ? [[piece.start, piece.end] as [number, number]]
            : [],
          look: lookOf(k, (pieceSize ?? { w: OUT_W }).w, (pieceSize ?? { h: OUT_H }).h) || undefined,
        },
      );
      if (erased) await fs.rm(`${x.out}.erased.mp4`, { force: true });
      pieces.push(x.out);
    }
    await progress('장면을 이어 붙이는 중...', 0.92);
    await concatVideos(pieces, stitchedVideoPath);

  }

  if (mosaicMode === 'vmake') {
    // 글자 지운 마스터(원본들을 차례로 이어 붙인 영상)에서 문장마다 고른 장면 자리를 찾아 잘라 붙인다 (추가 과금 없음)
    await progress('문장마다 고른 장면으로 맞추는 중...', 0.95);
    // 예전 방식으로 통째로 지워 둔 마스터가 있으면 계속 쓴다 (재과금 없음). 새 프로젝트는 마스터 없이 장면별로.
    const master = existingVmakeMaster ? rel(id, 'vmake-clean.mp4') : null;
    const masterDur = master ? await probeDuration(master) : 0;
    const masterPlan = master ? planContinuousOriginalStreams(p.sources.filter((s) => p.clips.some((c) => c.sourceId === s.id)), p.clips, masterDur) : [];
    const fps = await probeTargetFps(master ? [master] : [...new Set(parts.map((bp) => rel(id, sources.get(bp.sourceId)!.file!)))]);
    const frames = pieceFrameCounts(partDurations, fps);
    const cuts: string[] = [];
    let follow = 0; // 마스터에 없는 장면이면 앞 조각에 이어서

    // 마스터에 없고 글자가 박힌 장면만 모아 Vmake 로 한 번에 지운다 (글자 없는 장면은 원본 그대로 → 과금 없음).
    // 장면별로 vmake-patches/piece_<원본>_<시작>_<길이>.mp4 로 보관해 같은 장면은 다시 과금되지 않는다. 키가 없으면 무료 모자이크로 대신.
    // AI 가 글자를 놓친 장면은 아래 「지운 결과 검사」가 잡아 그 문장만 다시 지운다.
    const patchAt = new Map<number, { file: string; at: number }>();
    const missing = parts.map((bp, i) => ({ bp, i })).filter(({ bp, i }) =>
      clips.get(bp.clipId)?.hasBurnedText !== false
      && masterTimeOf(masterPlan, bp.sourceId, bp.start, partDurations[i]!) == null && sources.get(bp.sourceId)?.file);
    if (missing.length) {
      const pdir = rel(id, 'vmake-patches');
      await fs.mkdir(pdir, { recursive: true });
      const saved = await fs.readdir(pdir).catch(() => [] as string[]);
      const todo: { i: number; raw: string; out: string; frames: number }[] = [];
      for (const { bp, i } of missing) {
        const d = partDurations[i]!;
        // 같은 원본·같은 시작점에서 이 문장보다 길게 지워 둔 조각이 있으면 그대로 쓴다 (해외판·다시 만들기 재과금 없음)
        const prefix = `piece_${bp.sourceId}_${bp.start.toFixed(2)}_`;
        const hit = coveringPatch(saved, bp.sourceId, bp.start, d);
        if (hit) { patchAt.set(i, { file: path.join(pdir, hit.f), at: hit.at }); continue; }
        if (!vmakeApiKey || !vmakeSecretAccessKey) continue; // 키가 없으면 아래에서 무료 모자이크로 대신
        if (todo.some((t) => path.basename(t.out).startsWith(prefix))) continue; // 같은 장면을 두 문장이 쓰면 한 번만
        const src = sources.get(bp.sourceId)!;
        const srcDur = src.duration ?? bp.end;
        // 여유는 0.3초만 (보내는 길이만큼 과금). 대본이 그보다 길어지면 그 장면만 다시 지운다
        const len = Math.min(Math.max(d, srcDur - bp.start), d + 0.3);
        const piece = { ...bp, end: Math.min(srcDur, bp.start + len), freezeAfter: Math.max(0, len - (Math.min(srcDur, bp.start + len) - bp.start)) };
        const raw = path.join(work, `patch_src_${i}.mp4`);
        const n = Math.round(len * fps);
        await progress(`글자 있는 장면 모으는 중... (${todo.length + 1})`, 0.95);
        await renderPiece(rel(id, src.file!), piece, raw, n, [], undefined, src.contentBox, undefined, { fps });
        todo.push({ i, raw, out: path.join(pdir, `${prefix}${(n / fps).toFixed(2)}.mp4`), frames: n });
      }
      if (todo.length) {
        await progress(`글자 있는 장면 ${todo.length}개만 유료 지우기로 처리 중... (장면마다 처음 한 번만)`, 0.95);
        const joined = path.join(work, 'patch_joined.mp4');
        const cleaned = path.join(work, 'patch_joined_clean.mp4');
        await runFfmpeg(['-y', ...todo.flatMap((t) => ['-i', path.resolve(t.raw)]),
          '-filter_complex', `${todo.map((t, k) => `[${k}:v]fps=${fps},setsar=1,trim=end_frame=${t.frames},setpts=PTS-STARTPTS[r${k}]`).join(';')};${todo.map((_, k) => `[r${k}]`).join('')}concat=n=${todo.length}:v=1:a=0[v]`,
          '-map', '[v]', '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '15', '-pix_fmt', 'yuv420p', path.resolve(joined)]);
        await withTimeout(
          removeChineseSubtitlesFromLocalFile({ apiKey: vmakeApiKey, secretAccessKey: vmakeSecretAccessKey, sourcePath: joined, outputPath: cleaned }),
          VMAKE_SUBTITLE_REMOVAL_TIMEOUT_MS,
          '자막 지우기 시간이 초과되었습니다(약 12분). 잠시 후 다시 시도하거나 「모자이크」를 선택해 주세요.',
        );
        let acc = 0;
        for (const t of todo) {
          await runFfmpeg(['-y', '-ss', acc.toFixed(3), '-i', path.resolve(cleaned), '-frames:v', String(t.frames), '-an', '-r', String(fps),
            '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '15', '-pix_fmt', 'yuv420p', path.resolve(t.out)]);
          acc += t.frames / fps;
          saved.push(path.basename(t.out));
        }
        await updateProject(id, (x) => { x.vmakeCleanedAt = Date.now(); });
      }
      for (const { bp, i } of missing) {
        if (patchAt.has(i)) continue;
        const hit = coveringPatch(saved, bp.sourceId, bp.start, partDurations[i]!);
        if (hit) patchAt.set(i, { file: path.join(pdir, hit.f), at: hit.at });
      }
    }

    for (const [i, bp] of parts.entries()) {
      const d = partDurations[i]!;
      const patched = patchAt.get(i);
      const found = patched || !master ? null : masterTimeOf(masterPlan, bp.sourceId, bp.start, d);
      if (patched) {
        // 추가로 지운 조각에서 그대로 잘라 쓴다
        const out = path.join(work, `beat_${String(i).padStart(3, '0')}.mp4`);
        await runFfmpeg([
          '-y', '-ss', patched.at.toFixed(3), '-i', path.resolve(patched.file),
          '-frames:v', String(frames[i]), '-an', ...(await cutVf(i, patched.file)), '-r', String(fps),
          '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '15', '-pix_fmt', 'yuv420p', path.resolve(out),
        ]);
        cuts.push(out);
        follow += d;
        continue;
      }
      const out = path.join(work, `beat_${String(i).padStart(3, '0')}.mp4`);
      const flip = flipOf(i);
      const src = sources.get(bp.sourceId);
      if (found == null && src?.file) {
        // 글자 없는 장면이나 키가 없어 못 지운 장면: 원본에서 잘라 쓰고, 글자 자리가 있으면 무료 모자이크로 가린다
        await renderPiece(rel(id, src.file), bp, out, frames[i]!, [], undefined, src.contentBox, undefined, {
          fps, timedMasks: timedMasksForPiece(p.clips, bp), flipRanges: flip ? [[bp.start, bp.end]] : [],
          look: lookOf(i, OUT_W, OUT_H) || undefined,
        });
        cuts.push(out);
        follow += d;
        continue;
      }
      let m = found ?? follow;
      if (m + d > masterDur) m = Math.max(0, masterDur - d);
      follow = m + d;
      const fast = Math.max(0, m - 1.5);
      await runFfmpeg([
        '-y', '-ss', fast.toFixed(3), '-i', path.resolve(master!), '-ss', (m - fast).toFixed(3),
        '-frames:v', String(frames[i]), '-an', ...(await cutVf(i, master!)), '-r', String(fps),
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '15', '-pix_fmt', 'yuv420p', path.resolve(out),
      ]);
      cuts.push(out);
    }

    // 지운 결과 검사 → 글자가 남은 문장만 한 번 더 지우기 (최대 2번). 결과는 해시로 보관해 같은 조각은 다시 과금되지 않는다.
    if (vmakeApiKey && vmakeSecretAccessKey) {
      for (let pass = 1; pass <= 2; pass++) {
        await progress(`지운 결과 검사 중... (${pass}번째 확인)`, 0.96);
        const residual = await residualTextBeats(id, cuts);
        if (!residual.length) break;
        await progress(`글자가 남은 문장 ${residual.length}개를 한 번 더 지우는 중... (${pass}번째)`, 0.965);
        const rkey = crypto.createHash('sha1').update(JSON.stringify(await Promise.all(residual.map(async (i) => [i, (await fs.stat(cuts[i]!)).size])))).digest('hex').slice(0, 16);
        const redo = rel(id, 'vmake-patches', `redo_${rkey}.mp4`);
        if (!(await exists(redo))) {
          const joined = path.join(work, `redo_src_${pass}.mp4`);
          // 조각마다 인코딩이 다를 수 있어 다시 인코딩하며 잇는다
          await runFfmpeg(['-y', ...residual.flatMap((i) => ['-i', path.resolve(cuts[i]!)]),
            '-filter_complex', `${residual.map((i, k) => `[${k}:v]fps=${fps},setsar=1,trim=end_frame=${frames[i]},setpts=PTS-STARTPTS[r${k}]`).join(';')};${residual.map((_, k) => `[r${k}]`).join('')}concat=n=${residual.length}:v=1:a=0[v]`,
            '-map', '[v]', '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '15', '-pix_fmt', 'yuv420p', path.resolve(joined)]);
          await fs.mkdir(path.dirname(redo), { recursive: true });
          await withTimeout(
            removeChineseSubtitlesFromLocalFile({ apiKey: vmakeApiKey, secretAccessKey: vmakeSecretAccessKey, sourcePath: joined, outputPath: redo }),
            VMAKE_SUBTITLE_REMOVAL_TIMEOUT_MS,
            '남은 글자 다시 지우기 시간이 초과되었습니다. 잠시 후 다시 시도해 주세요.',
          );
        }
        let acc = 0;
        for (const i of residual) {
          const o = path.join(work, `beat_${String(i).padStart(3, '0')}_p${pass}.mp4`);
          await runFfmpeg(['-y', '-ss', acc.toFixed(3), '-i', path.resolve(redo), '-frames:v', String(frames[i]), '-an', '-r', String(fps),
            '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '15', '-pix_fmt', 'yuv420p', path.resolve(o)]);
          cuts[i] = o;
          acc += frames[i]! / fps;
        }
      }
    }

    // 마스터 조각과 원본 조각은 인코딩 설정이 다를 수 있어 다시 인코딩하며 잇는다
    // (concat 필터: 조각마다 시각을 0부터 다시 매겨 길이가 정확히 문장 합과 같다)
    const norm = cuts.map((_, k) => `[${k}:v]fps=${fps},scale=1080:1920:force_original_aspect_ratio=decrease:flags=lanczos,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,setsar=1,trim=end_frame=${frames[k]},setpts=PTS-STARTPTS[v${k}]`).join(';');
    await runFfmpeg(['-y', ...cuts.flatMap((f) => ['-i', path.resolve(f)]),
      '-filter_complex', `${norm};${cuts.map((_, k) => `[v${k}]`).join('')}concat=n=${cuts.length}:v=1:a=0[v]`, '-map', '[v]', '-an',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '15', '-pix_fmt', 'yuv420p', path.join(work, 'video_beats.mp4')]);
    await fs.rm(stitchedVideoPath, { force: true });
    await fs.rename(path.join(work, 'video_beats.mp4'), stitchedVideoPath);
  }

  await fs.copyFile(stitchedVideoPath, path.join(outDir, 'video.mp4'));
  await fs.rm(work, { recursive: true, force: true }).catch(() => {});
  const clean = { key, at: Date.now(), durations, switchTimes };
  await updateProject(id, (x) => { x.clean = clean; delete x.cleanFresh; });
  return clean;
}

/**
 * 지운 문장 조각마다 정지 화면 2장(30%·70%)을 AI로 검사해 글자가 남은 문장 번호를 돌려준다.
 * 아주 작은 상자(워터마크 점 등, 화면 높이 2.5% 미만)는 무시한다. 검사 실패 시 빈 배열(그대로 진행).
 */
async function residualTextBeats(id: string, cuts: string[]): Promise<number[]> {
  try {
    const dir = rel(id, 'frames', 'verify');
    await fs.mkdir(dir, { recursive: true });
    const images: { key: string; file: string }[] = [];
    for (const [i, f] of cuts.entries()) {
      const dur = await probeDuration(f).catch(() => 1);
      for (const [s, k] of [['a', 0.3], ['b', 0.7]] as const) {
        const out = path.join(dir, `${i}_${s}.jpg`);
        await extractFrame(f, dur * k, out, 720);
        images.push({ key: `${i}_${s}`, file: out });
      }
    }
    const found = await detectTextBoxes(images);
    const big = (bs?: number[][]) => (bs ?? []).some(([y0, , y1]) => (y1 ?? 0) - (y0 ?? 0) >= 25);
    return cuts.map((_, i) => i).filter((i) => big(found[`${i}_a`]) || big(found[`${i}_b`]));
  } catch (e) {
    console.error('residualTextBeats', e);
    return [];
  }
}

/** 원본(sourceId)의 t초가 이어 붙인 마스터 영상의 몇 초인지 (없으면 null) */
function masterTimeOf(plan: SegmentPiece[], sourceId: string, t: number, len = 0): number | null {
  let acc = 0;
  for (const pc of plan) {
    // 문장 길이 전체가 그 조각 안에 들어 있어야 한다 (넘치면 다음 원본 영상이 섞여 나온다)
    if (pc.sourceId === sourceId && t >= pc.start - 0.05 && t + len <= pc.end + 0.05) return acc + Math.max(0, t - pc.start);
    acc += pieceOutputDuration(pc);
  }
  return null;
}

// ④-1 자막 지우기: 미리보기에서도 글자 지운 영상을 보도록 먼저 만들어 둔다
export function runClean(id: string, opts?: ExtraRenderOptions) {
  return job(id, 'clean', async (progress) => { await buildCleanVideo(id, progress, opts); });
}

// ⑤ 렌더: 자막 지운 영상(없거나 바뀌었으면 먼저 만듦)에 효과음·배경음악·모션·자막을 합친다
export function runRender(id: string, opts?: ExtraRenderOptions) {
  return job(id, 'render', async (progress) => {
    let p = await getProject(id);
    const beats = p.script?.beats ?? [];
    if (!beats.length) throw new Error('대본이 없습니다');
    const mosaicMode = mosaicModeOf(p);
    let cleanInfo = opts?.forceVmake ? null : await freshClean(p);
    if (!cleanInfo) {
      cleanInfo = await buildCleanVideo(id, (m, f) => progress(m, (f ?? 0) * 0.8), opts);
      p = await getProject(id);
    }
    const clips = new Map(p.clips.map((c) => [c.id, c]));
    const { template } = renderTemplateOf(p);
    const work = rel(id, 'render');
    await fs.rm(work, { recursive: true, force: true });
    await fs.mkdir(work, { recursive: true });
    const stitchedVideoPath = path.join(work, 'video.mp4');
    await fs.copyFile(rel(id, 'clean', 'video.mp4'), stitchedVideoPath);

    const durations = cleanInfo.durations;
    const starts: number[] = [];
    const cues: Cue[] = [];
    let offset = 0;
    for (const [i, b] of beats.entries()) {
      starts.push(offset);
      cues.push(...lineTimings(splitLines(b.text), scaleAlignment(b.tts!.alignment, durations[i]! - PAD), offset));
      offset += durations[i]!;
    }
    const tightAudioFiles = beats.map((_, i) => cleanTts(id, i));
    const streamSwitchTimes = cleanInfo.switchTimes;
    const fx = fxSettings(p);
    const notes: string[] = [];
    if (mosaicMode === 'manual' && !cleanInfo.uploadedAt) notes.push('직접 지우기: 지운 영상을 아직 올리지 않아 원본 글자가 그대로 있어요');

    // 핵심 문장 구간에 부드러운 펀치 줌(확대샷) — 끊김 없이 가운데로 시선 유도
    if (fx.motion && fx.motionPreset !== 'badge') {
      const mb = beats.map((b, i) => ({ start: starts[i]!, end: starts[i]! + durations[i]!, text: b.text, role: b.role }));
      const zoomWins = [
        ...punchZoomWindows(mb),
        // 풀 모션: 장면이 바뀌는 순간 짧은 줌 전환
        ...(fx.motionPreset === 'full' ? transitionZoomWindows(motionExtras(mb, fx.seed, cleanInfo.switchTimes), mb) : []),
      ];
      if (zoomWins.length) {
        await progress('핵심 장면 확대 모션을 넣는 중...', 0.82);
        const zoomedPath = path.join(work, 'video_zoom.mp4');
        try {
          const zoomFps = await probeTargetFps([stitchedVideoPath]);
          await applyPunchZooms(stitchedVideoPath, zoomedPath, zoomWins, zoomFps);
          await fs.rename(zoomedPath, stitchedVideoPath);
        } catch (e) {
          notes.push(`확대 모션 없이 진행: ${msg(e)}`);
          await fs.rm(zoomedPath, { force: true }).catch(() => {});
        }
      }
    }

    await concatAudios(tightAudioFiles, durations, path.join(work, 'narration.m4a'));
    // 배경음악(내장 카탈로그 곡 또는 분위기별 Lyria 생성본) + 효과음 + 나레이션 믹스
    let bgm: string | undefined;
    if (fx.bgm) {
      const catalogTrack = fx.bgmTrackId ? mvpAudioCatalogItem(fx.bgmTrackId) : null;
      if (catalogTrack?.src) {
        const publicFile = path.join(process.cwd(), 'public', decodeURIComponent(catalogTrack.src).replace(/^\/+/, ''));
        if (await exists(publicFile)) bgm = publicFile;
      }
      if (!bgm) {
        const f = rel(id, 'bgm', `${fx.mood}.mp3`);
        if (!(await exists(f))) {
          await progress('배경음악을 만드는 중...', 0.84);
          try { await generateBgm(fx.mood, f); } catch (e) { notes.push(`배경음악 없이 만들었습니다: ${msg(e)}`); }
        }
        if (await exists(f)) bgm = f;
      }
    }
    await progress('나레이션·배경음악·효과음을 섞는 중...', 0.87);
    await mixAudio({
      narration: path.join(work, 'narration.m4a'),
      duration: offset,
      bgm,
      bgmVolume: fx.bgmVolume,
      sfx: fx.sfx
        ? planSfx(
            beats.map((b, i) => ({ start: starts[i]!, end: starts[i]! + durations[i]!, role: b.role, text: b.text })),
            streamSwitchTimes,
            fx.sfxPreset,
            fx.seed,
          )
        : [],
      sfxFiles: await ensureSfx(rel(id, 'sfx')),
    }, path.join(work, 'audio.m4a'));
    const show = overlayChoices(p);
    const motionBeats = beats.map((b, i) => ({
      start: starts[i]!,
      end: starts[i]! + durations[i]!,
      text: b.text,
      role: b.role,
    }));
    const motion = fx.motion
      ? {
          beatStarts: starts,
          beats: motionBeats,
          streamSwitchTimes,
          preset: fx.motionPreset,
          lang: p.lang,
          seed: fx.seed,
          noCta: !show.cta,
        }
      : undefined;
    const baseAss = template
      ? buildTemplateAss(template, templateData(p, offset), cues, offset, motion)
      : buildAss(cues, p.script!.headcopy, { font: 'Pretendard', width: 1080, height: 1920, totalDuration: offset, motion });
    // 광고·제휴 / AI 생성 영상 표기 (공정위 지침: 첫 부분에 명확히)
    const pub = p.publish;
    const aiUsed = beats.some((b) => clips.get(b.clipId!)?.aiGenerated);
    const disclosure = disclosureLines({ showBanner: show.banner, showTag: show.tag, affiliate: screenAffiliate(p), text: pub?.bannerText, aiUsed, total: offset, lang: p.lang });
    // 모션그래픽을 꺼도 후반 구매 링크 안내는 버튼대로 넣는다
    if (!motion && show.cta) disclosure.push(...beatCalloutMotionLines(motionBeats, offset, 960, true, template?.video, p.lang));
    const lf = await langFonts(p.lang, work);
    // 리뷰·랭킹: 상품이 바뀔 때마다 순위 배지 + 상품명 카드
    const badges = template && beats.some((b) => b.item) ? badgeLines(badgeStyle(template), itemSpans(beats, starts, durations)) : [];
    const ass = withLangFont(withDisclosure(baseAss, [...badges, ...disclosure]), lf.font);
    if (lf.missing) notes.push('이 언어용 폰트를 찾지 못해 자막 글자가 깨질 수 있습니다 (SYSTEM_FONTS_DIR 설정)');
    await fs.writeFile(path.join(work, 'subs.ass'), ass, 'utf8');
    const FONTS = lf.dir ?? FONTS_DIR;
    if (pub?.pack) await fs.writeFile(rel(id, 'upload.txt'), packText(pub.pack), 'utf8');
    await progress(template ? '템플릿을 합성하는 중...' : '자막을 입히는 중...', 0.92);
    if (template) await composeTemplate(path.join(work, 'video.mp4'), path.join(work, 'audio.m4a'), path.join(work, 'subs.ass'), FONTS, template, rel(id, 'output.mp4'));
    else await mux(path.join(work, 'video.mp4'), path.join(work, 'audio.m4a'), path.join(work, 'subs.ass'), FONTS, rel(id, 'output.mp4'));
    // 썸네일을 영상 맨 앞 첫 프레임(0.01초 → 영상이 담을 수 있는 최소 1프레임)으로 붙이기 (옵션) — 피드 표지용, 보는 사람 눈엔 거의 안 보임
    const thumb = p.thumbnail?.prepend && p.thumbnail.file ? rel(id, p.thumbnail.file) : null;
    if (thumb && (await exists(thumb))) {
      await progress('썸네일을 앞에 붙이는 중...', 0.97);
      const tmp = path.join(work, 'with-thumb.mp4');
      await prependStill(rel(id, 'output.mp4'), thumb, 0.01, tmp);
      await fs.rename(tmp, rel(id, 'output.mp4'));
    }
    await updateProject(id, (x) => {
      if (mosaicMode === 'vmake' && !x.vmakeCleanedAt) x.vmakeCleanedAt = Date.now();
      x.output = { file: 'output.mp4', stale: false, at: Date.now(), ...(notes.length ? { notes } : {}) };
    });
  });
}

// ⑥ 해외판: 복제 → 현지화 번역 → 음성 → 렌더 (자동)
export async function runLocalize(srcId: string, langId: string, opts?: ExtraRenderOptions): Promise<Project> {
  const l = requireLang(langId);
  const src = await getProject(srcId);
  if (!src.script?.beats.length) throw new Error('대본이 있는 프로젝트만 해외판을 만들 수 있습니다');
  if (src.lang && src.lang !== 'ko') throw new Error('해외판에서 다시 해외판을 만들 수 없습니다. 원본(한국어) 프로젝트에서 만드세요');
  const r = await generateJson(LocalizeSchema, localizePrompt(src, l), undefined, [], 0.5);
  const id = newProjectId();
  const next = { ...applyLocalization(src, l, r), id, createdAt: new Date().toISOString(), localizedFrom: src.id };
  await cloneProjectFiles(src.id, id);
  await saveNewProject(next);
  void runTts(id).then(async () => {
    const p = await getProject(id);
    if (p.jobs.tts?.state === 'done') await runRender(id, opts);
  });
  return next;
}

