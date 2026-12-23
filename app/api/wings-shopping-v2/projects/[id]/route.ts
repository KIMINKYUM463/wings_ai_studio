import { NextResponse } from 'next/server';
import { nanoid } from 'nanoid';
import path from 'node:path';
import { deleteProject, getProject, projectDir, updateProject } from '@/lib/wings-shopping-v2/store';
import { touchProject } from '@/lib/wings-shopping-v2/retention';
import { extractFrame } from '@/lib/wings-shopping-v2/media/ffmpeg';
import { ensureVmakeMasterPath, markStale, runAnalyze, withLiveJobs } from '@/lib/wings-shopping-v2/pipeline';
import { err, type Ctx } from '@/lib/wings-shopping-v2/api';
import { wrapLine } from '@/lib/wings-shopping-v2/ai/schemas';
import type { Beat, Clip, FxSettings, PlatformCopy, PlatformCopyEntry, PublishSettings, ReviewInfo, SsulSettings, TravelInfo } from '@/lib/wings-shopping-v2/types';
import { isMosaicMode, isStoryMode, MAX_PICKS, type MosaicMode } from '@/lib/wings-shopping-v2/types';
import { splitClip, trimClip } from '@/lib/wings-shopping-v2/clip-edit';
import { autoLooks, isLookColor, type ClipLook } from '@/lib/wings-shopping-v2/clip-look';
import { AFFILIATES, affiliateOf } from '@/lib/wings-shopping-v2/publish/disclosure';
import { getLang } from '@/lib/wings-shopping-v2/i18n/languages';
import { fxSettings, mergeFx } from '@/lib/wings-shopping-v2/audio/settings';
import { modeDefaults } from '@/lib/wings-shopping-v2/ssul/settings';
import { SSUL_FONTS } from '@/lib/wings-shopping-v2/templates/fonts';
import { COVER_VARIANTS } from '@/lib/wings-shopping-v2/templates/cover-variants';
import { getRemixTemplate, getTemplate } from '@/lib/wings-shopping-v2/templates/catalog';

export const runtime = 'nodejs';

export async function GET(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  try {
    let p = await getProject(id);
    await touchProject(projectDir(id)); // 열어 보기만 해도 보관 기간이 다시 7일로
    if (!p.vmakeCleanedAt) {
      const master = await ensureVmakeMasterPath(id);
      if (master) {
        p = await updateProject(id, (x) => {
          if (!x.vmakeCleanedAt) x.vmakeCleanedAt = Date.now();
        });
      }
    }
    return NextResponse.json(withLiveJobs(p));
  } catch {
    return err('프로젝트를 찾을 수 없습니다', 404);
  }
}

type Patch = {
  selected?: string[];
  headcopy?: [string, string];
  beats?: { id?: string; text: string; clipId: string | null; role?: string; item?: string }[];
  voice?: { voiceId: string; speed: number };
  clipExcluded?: { clipId: string; excluded: boolean };
  clipFlip?: { clipId: string; flip: boolean };
  /** 장면 느낌(색감·확대) 바꾸기. look 이 null 이면 원본으로 */
  clipLook?: { clipId: string; look: ClipLook | null };
  /** 중복 방지 한 번에: 'auto' 면 쓰는 장면마다 다르게, 'none' 이면 모두 원본으로 */
  clipLooksAll?: 'auto' | 'none';
  /** 분할 컷 직접 자르기 (원본 기준 초) */
  clipTrim?: { clipId: string; start: number; end: number };
  /** 분할 컷을 at 초에서 둘로 나누기 */
  clipSplit?: { clipId: string; at: number };
  /** 타임라인 구간 조정: 문장이 고른 장면 시작에서 몇 초 뒤부터 쓸지 */
  beatOffset?: { beatId: string; offset: number };
  retryAnalyze?: boolean;
  mosaic?: boolean;
  mosaicMode?: MosaicMode;
  remixTemplateId?: string;
  scriptTemplateId?: string;
  customVoice?: { voiceId: string; style: string; speed: number };
  targetSeconds?: number;
  comment?: string;
  fx?: Partial<FxSettings>;
  publish?: Partial<Omit<PublishSettings, 'pack'>>;
  ssul?: Partial<SsulSettings>;
  travelInfo?: Partial<TravelInfo>;
  reviewInfo?: Partial<ReviewInfo>;
  platformCopy?: Partial<Record<'youtube' | 'instagram' | 'tiktok', Partial<PlatformCopyEntry>>>;
  searchQueries?: Partial<Record<'youtube' | 'tiktok' | 'instagram' | 'douyin' | 'xiaohongshu' | 'picks', unknown>>;
};

export async function PATCH(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as Patch;
  let p;
  let bad: string | null = null;
  try {
    p = await updateProject(id, (x) => {
      if (Array.isArray(body.selected)) x.selected = [...new Set(body.selected.filter((u) => typeof u === 'string'))];
      if (typeof body.mosaic === 'boolean') {
        x.mosaic = body.mosaic;
        x.mosaicMode = body.mosaic ? 'v2' : 'vmake';
      }
      if (isMosaicMode(body.mosaicMode)) {
        x.mosaicMode = body.mosaicMode;
        x.mosaic = body.mosaicMode === 'v2';
        if (x.output) x.output.stale = true;
      }
      if (typeof body.remixTemplateId === 'string' && body.remixTemplateId.trim()) {
        x.remixTemplateId = getRemixTemplate(body.remixTemplateId.trim()).id;
        if (x.output) x.output.stale = true;
      }
      if (typeof body.scriptTemplateId === 'string' && body.scriptTemplateId.trim()) {
        x.scriptTemplateId = body.scriptTemplateId.trim();
      }
      if (body.customVoice && typeof body.customVoice === 'object') {
        const speed = Math.min(1.5, Math.max(0.7, Number(body.customVoice.speed) || 1.1));
        const voiceId = typeof body.customVoice.voiceId === 'string' ? body.customVoice.voiceId.trim() : '';
        const style = typeof body.customVoice.style === 'string' ? body.customVoice.style : '';
        x.customVoice = { voiceId, style, speed };
        if (voiceId) x.voice = { voiceId, speed };
      }
      if (body.publish && typeof body.publish === 'object') {
        const n = body.publish;
        const cur = x.publish ?? { affiliate: affiliateOf(x) };
        x.publish = {
          ...cur,
          ...(typeof n.affiliate === 'string' && AFFILIATES.some((a) => a.id === n.affiliate) ? { affiliate: n.affiliate } : {}),
          ...(typeof n.link === 'string' ? { link: n.link.trim().slice(0, 300) } : {}),
          ...(typeof n.bannerText === 'string' ? { bannerText: n.bannerText.slice(0, 40) } : {}),
          // 배너를 따로 정한 적이 없으면, [광고] 표시만 바꿔도 배너는 지금 상태로 둔다
          ...(typeof n.onScreen === 'boolean' ? { onScreen: n.onScreen, showBanner: cur.showBanner ?? cur.onScreen !== false } : {}),
          ...(typeof n.showBanner === 'boolean' ? { showBanner: n.showBanner } : {}),
          ...(typeof n.showCta === 'boolean' ? { showCta: n.showCta } : {}),
        };
        if (x.output) x.output.stale = true;
      }
      if (body.fx && typeof body.fx === 'object') {
        x.fx = mergeFx(fxSettings(x), body.fx);
        if (x.output) x.output.stale = true;
      }
      if (body.travelInfo && x.mode === 'travel') {
        const cur = x.travelInfo ?? { productType: '' };
        const n = body.travelInfo;
        const clip = (v: unknown, max = 60) => (typeof v === 'string' ? v.slice(0, max) : undefined);
        x.travelInfo = { ...cur, ...Object.fromEntries(Object.entries({
          productType: clip(n.productType, 20), productName: clip(n.productName), location: clip(n.location, 40),
          price: clip(n.price, 40), period: clip(n.period, 40), howToBuy: clip(n.howToBuy, 60),
          firsthand: typeof n.firsthand === 'boolean' ? n.firsthand : undefined,
        }).filter(([, v]) => v !== undefined)) } as TravelInfo;
        if (x.output) x.output.stale = true;
      }
      if (body.reviewInfo && x.mode === 'review') {
        const n = body.reviewInfo;
        x.reviewInfo = {
          items: typeof n.items === 'string' ? n.items.slice(0, 1500) : x.reviewInfo?.items ?? '',
          basis: typeof n.basis === 'string' ? n.basis.trim().slice(0, 100) || undefined : x.reviewInfo?.basis,
          firsthand: typeof n.firsthand === 'boolean' ? n.firsthand : x.reviewInfo?.firsthand,
        };
        if (x.output) x.output.stale = true;
      }
      if (body.ssul && isStoryMode(x.mode)) {
        const cur = x.ssul ?? (({ voice: _v, ...rest }) => rest)(modeDefaults(x.mode));
        const n = body.ssul;
        x.ssul = {
          ...cur,
          ...(typeof n.structureId === 'string' ? { structureId: n.structureId } : {}),
          ...(typeof n.angleId === 'string' ? { angleId: n.angleId } : {}),
          ...(typeof n.toneId === 'string' ? { toneId: n.toneId } : {}),
          ...(typeof n.ctaType === 'string' ? { ctaType: n.ctaType } : {}),
          ...(typeof n.ctaKeyword === 'string' ? { ctaKeyword: n.ctaKeyword.trim().slice(0, 20) } : {}),
          ...(typeof n.templateId === 'string' ? { templateId: getTemplate(n.templateId).id } : {}),
          ...(typeof n.channelName === 'string' ? { channelName: n.channelName.slice(0, 20) } : {}),
          ...(typeof n.introPoster === 'boolean' ? { introPoster: n.introPoster } : {}),
          ...(n.videoFit === 'default' || n.videoFit === 'square' || n.videoFit === 'fill' ? { videoFit: n.videoFit } : {}),
          ...(typeof n.coverVariant === 'string' && COVER_VARIANTS.some((v) => v.id === n.coverVariant) ? { coverVariant: n.coverVariant } : {}),
          ...(typeof n.coverBottomFill === 'boolean' ? { coverBottomFill: n.coverBottomFill } : {}),
          ...(typeof n.coverZoom === 'boolean' ? { coverZoom: n.coverZoom } : {}),
          ...(typeof n.font === 'string' && SSUL_FONTS.some((f) => f.id === n.font) ? { font: n.font } : {}),
          ...(typeof n.titleScale === 'number' && Number.isFinite(n.titleScale) ? { titleScale: Math.min(2, Math.max(0.6, n.titleScale)) } : {}),
          ...(typeof n.channelScale === 'number' && Number.isFinite(n.channelScale) ? { channelScale: Math.min(2, Math.max(0.6, n.channelScale)) } : {}),
          ...(typeof n.captionScale === 'number' && Number.isFinite(n.captionScale) ? { captionScale: Math.min(2, Math.max(0.6, n.captionScale)) } : {}),
          // 0 = 레퍼런스와 같게
          ...(typeof n.targetSeconds === 'number' && Number.isFinite(n.targetSeconds) ? { targetSeconds: n.targetSeconds > 0 ? Math.min(60, Math.max(15, Math.round(n.targetSeconds))) : undefined } : {}),
        };
        if (x.output) x.output.stale = true;
      }
      // 같은 상품 영상 검색어 고치기 (플랫폼마다 최대 8개, 40자)
      if (body.searchQueries && typeof body.searchQueries === 'object' && x.analysis) {
        const clean = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((s): s is string => typeof s === 'string').map((s) => s.trim().slice(0, 40)).filter(Boolean))].slice(0, 8) : undefined);
        const cur = x.analysis.searchQueries;
        for (const k of ['youtube', 'tiktok', 'instagram', 'douyin', 'xiaohongshu'] as const) {
          const next = clean(body.searchQueries[k]);
          if (next) cur[k] = next;
        }
        // 고른 검색어 (줄마다 최대 2개). 빈 목록이면 고르기 해제 → 앞의 2개
        const picks = body.searchQueries.picks;
        if (picks && typeof picks === 'object') {
          const p = picks as Record<string, unknown>;
          cur.picks = { ...cur.picks };
          for (const row of ['global', 'china'] as const) {
            const v = clean(p[row]);
            if (v) cur.picks[row] = v.slice(0, MAX_PICKS);
          }
        }
      }
      if (typeof body.targetSeconds === 'number' && Number.isFinite(body.targetSeconds) && x.analysis) {
        const sec = Math.min(50, Math.max(20, Math.round(body.targetSeconds)));
        x.analysis.duration = sec;
        x.analysis.estimatedDurationSec = sec;
      }
      if (x.script && typeof body.comment === 'string') x.script.comment = body.comment.slice(0, 60);
      if (body.voice) x.voice = { voiceId: body.voice.voiceId, speed: Math.min(1.5, Math.max(0.7, Number(body.voice.speed) || 1)) };
      if (body.clipFlip && typeof body.clipFlip.flip === 'boolean') {
        const c = x.clips.find((y) => y.id === body.clipFlip!.clipId);
        if (c) { c.flip = body.clipFlip.flip; if (x.output) x.output.stale = true; }
      }
      if (body.clipLook) {
        const c = x.clips.find((y) => y.id === body.clipLook!.clipId);
        const l = body.clipLook.look;
        const zoom = Number(l?.zoom ?? 1);
        if (!c) bad = '장면을 찾을 수 없어요';
        else if (l && ((l.color !== undefined && !isLookColor(l.color)) || !Number.isFinite(zoom) || zoom < 1 || zoom > 1.5)) bad = '장면 느낌 값이 올바르지 않아요';
        else {
          if (l && ((l.color && l.color !== 'none') || zoom > 1.001)) c.look = { color: l.color ?? 'none', zoom };
          else delete c.look;
          if (x.output) x.output.stale = true;
        }
      }
      if (body.clipLooksAll === 'auto' || body.clipLooksAll === 'none') {
        const looks = autoLooks(x.clips.filter((c) => !c.excluded).map((c) => c.id));
        for (const c of x.clips) {
          if (body.clipLooksAll === 'auto' && looks[c.id]) c.look = looks[c.id];
          else delete c.look;
        }
        if (x.output) x.output.stale = true;
      }
      if (body.clipTrim || body.clipSplit) {
        const e = body.clipTrim ?? body.clipSplit!;
        const c = x.clips.find((y) => y.id === e.clipId);
        const srcDur = x.sources.find((s) => s.id === c?.sourceId)?.duration ?? 0;
        const next: Clip[] | string = body.clipTrim
          ? trimClip(x.clips, body.clipTrim.clipId, Number(body.clipTrim.start), Number(body.clipTrim.end), srcDur)
          : splitClip(x.clips, body.clipSplit!.clipId, Number(body.clipSplit!.at), `${e.clipId}_${nanoid(4).replace(/[^A-Za-z0-9]/g, 'x')}`);
        if (typeof next === 'string') bad = next;
        else {
          x.clips = next;
          // 장면 길이가 바뀌면 그 장면을 쓰는 문장의 구간 조정은 처음부터
          for (const b of x.script?.beats ?? []) if (b.clipId === e.clipId) delete b.clipOffset;
        }
      }
      if (body.beatOffset && x.script) {
        const b = x.script.beats.find((y) => y.id === body.beatOffset!.beatId);
        const off = Math.round(Math.max(0, Number(body.beatOffset.offset) || 0) * 1000) / 1000;
        if (b) { if (off > 0) b.clipOffset = off; else delete b.clipOffset; }
      }
      if (body.clipExcluded) {
        const c = x.clips.find((y) => y.id === body.clipExcluded!.clipId);
        if (c) { c.excluded = body.clipExcluded.excluded; c.autoOut = undefined; }
      }
      if (x.script && body.headcopy) x.script.headcopy = [body.headcopy[0] ?? '', body.headcopy[1] ?? ''];
      if (body.beats) {
        const old = new Map((x.script?.beats ?? []).map((b) => [b.id, b]));
        const beats: Beat[] = body.beats.map((b) => {
          const text = String(b.text ?? '').split('\n').flatMap((l) => wrapLine(l, getLang(x.lang)?.maxLine)).join('\n');
          const prev = b.id ? old.get(b.id) : undefined;
          // 같은 장면이면 구간 조정을 그대로 둔다 (장면을 바꾸면 처음부터)
          const clipOffset = prev?.clipOffset && prev.clipId === b.clipId ? prev.clipOffset : undefined;
          return { id: prev?.id ?? nanoid(8), text, clipId: b.clipId, tts: prev?.tts, role: b.role ?? prev?.role, ...((b.item ?? prev?.item) ? { item: (b.item ?? prev?.item)!.slice(0, 40) } : {}), ...(clipOffset ? { clipOffset } : {}) };
        });
        x.script = { ...(x.script ?? { headcopy: ['', ''] as [string, string] }), beats };
      }
      if (body.platformCopy && typeof body.platformCopy === 'object') {
        const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined);
        const next: PlatformCopy = { ...(x.platformCopy ?? {}), at: Date.now() };
        for (const k of ['youtube', 'instagram', 'tiktok'] as const) {
          const n = body.platformCopy[k];
          if (!n || typeof n !== 'object') continue;
          const cur = next[k] ?? { description: '', tags: '', comment: '' };
          next[k] = {
            ...(k === 'youtube' ? { title: str(n.title, 100) ?? cur.title ?? '' } : {}),
            description: str(n.description, 5000) ?? cur.description,
            tags: str(n.tags, 1000) ?? cur.tags,
            comment: str(n.comment, 500) ?? cur.comment,
          };
        }
        x.platformCopy = next;
      }
      // 업로드 문구만 바꿀 때는 완성본을 '다시 만들기 필요'로 만들지 않는다
      if (!body.platformCopy || Object.keys(body).length > 1) markStale(x);
    });
  } catch (e) {
    // 없는 프로젝트만 404, 나머지(잘못된 값)는 400 으로 알린다
    const missing = (e as NodeJS.ErrnoException)?.code === 'ENOENT' || /찾을 수 없|잘못된 프로젝트/.test(String(e));
    return missing ? err('프로젝트를 찾을 수 없습니다', 404) : err('저장하지 못했어요. 입력한 값을 확인해 주세요');
  }
  if (bad) return err(bad);
  // 자르거나 나눈 장면의 대표 화면(카드 썸네일)을 다시 뽑는다
  const edited = body.clipTrim?.clipId ?? body.clipSplit?.clipId;
  if (edited) {
    for (const c of p.clips.filter((x) => x.id === edited || x.id.startsWith(`${edited}_`))) {
      const file = p.sources.find((s) => s.id === c.sourceId)?.file;
      if (file) await extractFrame(path.join(projectDir(id), file), (c.start + c.end) / 2, path.join(projectDir(id), 'frames', `${c.id}.jpg`)).catch(() => {});
    }
  }
  if (body.retryAnalyze) void runAnalyze(id);
  return NextResponse.json(withLiveJobs(p));
}

/** 프로젝트 지우기 (영상·장면·음성 파일까지 모두) */
export async function DELETE(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  try {
    await deleteProject(id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return err(e instanceof Error ? e.message : String(e), 404);
  }
}
