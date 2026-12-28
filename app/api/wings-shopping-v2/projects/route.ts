import { NextResponse } from 'next/server';
import path from 'node:path';
import { createProject, dataDir, listProjects, updateProject } from '@/lib/wings-shopping-v2/store';
import { hasLiveJob, runAnalyze } from '@/lib/wings-shopping-v2/pipeline';
import { schedulePurge } from '@/lib/wings-shopping-v2/retention';
import { readStartUrl } from '@/lib/wings-shopping-v2/search/links';
import { err } from '@/lib/wings-shopping-v2/api';
import { isStoryMode } from '@/lib/wings-shopping-v2/types';
import { currentOwnerId, MULTI_USER } from '@/lib/wings-shopping-v2/request-ctx';

export const runtime = 'nodejs';

export async function GET() {
  const list = await listProjects();
  // 7일 보관은 여러 명이 같이 쓰는 영상 서버에서만. 내 PC 에서 혼자 쓸 때는 지우지 않는다
  if (MULTI_USER) schedulePurge({ projectsRoot: path.join(dataDir(), 'projects'), isBusy: hasLiveJob })?.catch((e) => console.error('[v2 retention]', e));
  // cover: 목록 카드에 보일 장면 그림 (첫 사용 장면), stage: 어디까지 만들었는지
  // coverUrl(윙스팜AI Lite 목록용): 만든 썸네일 → 영상 맨 앞 장면 → 첫 장면 → 찾은 영상 썸네일 순
  const media = (id: string, rel: string) => `/api/wings-shopping-v2/media/${id}/${rel}`;
  return NextResponse.json(list.map((p) => {
    const cover = (p.clips.find((c) => !c.excluded) ?? p.clips[0])?.id;
    const first = p.script?.beats.find((b) => b.clipId)?.clipId ?? cover;
    const coverUrl = p.thumbnail?.file ? `${media(p.id, p.thumbnail.file)}?v=${p.thumbnail.at ?? 0}`
      : first ? media(p.id, `frames/${first}.jpg`)
      : p.searchResults?.find((r) => r.thumbnail)?.thumbnail;
    return {
      id: p.id, name: p.name, createdAt: p.createdAt, hasOutput: !!p.output, mode: p.mode ?? 'remix', lang: p.lang, cover, coverUrl,
      stage: p.output ? 'done' : p.script?.beats.length ? 'script' : p.clips.length ? 'clips' : p.analysis ? 'analysis' : 'new',
    };
  }));
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { url?: string; mode?: string; item?: string };
  const url = typeof body.url === 'string' ? await readStartUrl(body.url.slice(0, 5000)) : null;
  // item: 참고 영상 없이 품목명으로 시작 (윙스팜AI Lite)
  const item = body.item?.trim().slice(0, 40);
  if (!item && !url) return err('영상 URL 또는 품목명을 입력하세요');
  // Lite 는 농수산물 전용: 링크로 아무 영상이나 시작하지 못하게 품목명만 받는다 (품목은 analyzeItem 이 농수산물인지 확인)
  if (!item && (await currentOwnerId())?.startsWith('lite-')) return err('Lite 에서는 농수산물 품목명으로만 시작할 수 있어요');
  const p = item
    ? await updateProject((await createProject('', 'remix')).id, (x) => { x.item = item; x.name = item; })
    : await createProject(url!, isStoryMode(body.mode) ? body.mode : 'remix');
  void runAnalyze(p.id);
  return NextResponse.json(p, { status: 201 });
}
