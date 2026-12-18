import path from 'node:path';
import { NextResponse } from 'next/server';
import { err, type Ctx } from '@/lib/wings-shopping-v2/api';
import { detectScenes } from '@/lib/wings-shopping-v2/media/ffmpeg';
import { getProject, projectDir, updateProject } from '@/lib/wings-shopping-v2/store';

export const runtime = 'nodejs';
export const maxDuration = 120;

/** 예전 프로젝트용: 화면 바뀜 시각(source.cuts)이 없는 원본만 다시 재서 저장한다 (장면 안 숨은 컷 표시) */
export async function POST(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const p = await getProject(id).catch(() => null);
  if (!p) return err('프로젝트를 찾을 수 없습니다', 404);
  const found = new Map<string, number[]>();
  for (const s of p.sources) {
    if (s.cuts || !s.file || s.status !== 'ready') continue;
    const cuts = await detectScenes(path.join(projectDir(id), s.file)).catch(() => null);
    if (cuts) found.set(s.id, cuts);
  }
  if (!found.size) return NextResponse.json(p);
  return NextResponse.json(await updateProject(id, (x) => {
    for (const s of x.sources) if (found.has(s.id)) s.cuts = found.get(s.id);
  }));
}
