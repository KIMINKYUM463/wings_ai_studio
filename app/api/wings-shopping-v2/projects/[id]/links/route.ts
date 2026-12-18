import { NextResponse } from 'next/server';
import { getProject, projectDir, updateProject } from '@/lib/wings-shopping-v2/store';
import { err, type Ctx } from '@/lib/wings-shopping-v2/api';
import { readLinks } from '@/lib/wings-shopping-v2/search/links';
import { linkToResult } from '@/lib/wings-shopping-v2/search/link-results';
import { sameVideo } from '@/lib/wings-shopping-v2/search/search';
import type { SearchResult } from '@/lib/wings-shopping-v2/types';

export const runtime = 'nodejs';
export const maxDuration = 120;

/**
 * 링크로 영상 추가: 붙여 넣은 글에서 링크를 골라(짧은 링크는 따라가서) 검색 결과 카드로 넣고 「담은 영상」에도 담는다.
 * 이미 있는 영상이면 정보를 다시 받지 않고(요금 없음) 담기만 한다.
 */
export async function POST(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as { text?: unknown };
  const text = typeof body.text === 'string' ? body.text.slice(0, 5000) : '';
  if (!text.trim()) return err('링크를 붙여 넣어 주세요');
  let p;
  try {
    p = await getProject(id);
  } catch {
    return err('프로젝트를 찾을 수 없습니다', 404);
  }

  const { good, failed } = await readLinks(text);
  const existing = p.searchResults ?? [];
  const known = good.filter((g) => existing.some((r) => sameVideo(r.url, g.url)));
  const fresh = good.filter((g) => !known.includes(g));
  const made = await Promise.all(fresh.map((g) => linkToResult(projectDir(id), g)));

  const next = await updateProject(id, (x) => {
    const results = x.searchResults ?? [];
    const add: SearchResult[] = made.map((m) => m.result).filter((r) => !results.some((y) => sameVideo(y.url, r.url)));
    x.searchResults = [...add, ...results];
    const urls = good.map((g) => x.searchResults!.find((r) => sameVideo(r.url, g.url))?.url ?? g.url);
    x.selected = [...new Set([...x.selected, ...urls])];
  });

  return NextResponse.json({
    project: next,
    added: made.length,
    already: known.length,
    noInfo: made.filter((m) => !m.infoOk).length,
    failed,
  });
}
