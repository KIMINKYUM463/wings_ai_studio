import { NextResponse } from 'next/server';
import fs from 'node:fs/promises';
import path from 'node:path';
import { nanoid } from 'nanoid';
import { getProject, projectDir, updateProject } from '@/lib/wings-shopping-v2/store';
import { runFfmpeg } from '@/lib/wings-shopping-v2/media/ffmpeg';
import { sameVideo } from '@/lib/wings-shopping-v2/search/search';
import { youtubeId } from '@/lib/wings-shopping-v2/pc-youtube';
import { err, type Ctx } from '@/lib/wings-shopping-v2/api';

export const runtime = 'nodejs';

const MAX_BYTES = 500 * 1024 * 1024;

/** 영상 파일 업로드. sourceId가 있으면 그 소스(다운로드 실패분)를 대체하고, 없으면 새 소스로 추가한다.
 *  url(담은 유튜브 영상)이 있으면 수강생 PC 가 받아 온 파일이라 그 영상의 소스에 넣고, 따로 온 소리(audio)는 합친다. */
export async function POST(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  const sourceId = (form?.get('sourceId') as string | null) || null;
  if (!(file instanceof File)) return err('파일이 없습니다');
  const audio = form?.get('audio');
  const url = (form?.get('url') as string | null) || null;
  if (file.size + (audio instanceof File ? audio.size : 0) > MAX_BYTES) return err('500MB 이하 파일만 올릴 수 있습니다');
  if (!/^video\//.test(file.type) && !/\.(mp4|mov|webm|mkv)$/i.test(file.name)) return err('영상 파일만 올릴 수 있습니다');

  let known: string | undefined;
  if (url) {
    const p = await getProject(id);
    if (!youtubeId(url) || !p.selected.some((u) => sameVideo(u, url))) return err('담은 유튜브 영상이 아닙니다');
    known = p.sources.find((s) => s.url && sameVideo(s.url, url))?.id;
  }

  const sid = known ?? (sourceId && /^[A-Za-z0-9_-]+$/.test(sourceId) ? sourceId : `up${nanoid(6).replace(/[^A-Za-z0-9]/g, 'x')}`);
  const rel = `sources/${sid}.mp4`;
  const abs = path.join(projectDir(id), rel);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  if (audio instanceof File) {
    const tmp = path.join(path.dirname(abs), `${sid}-${nanoid(6)}`);
    try {
      await fs.writeFile(`${tmp}.v.mp4`, Buffer.from(await file.arrayBuffer()));
      await fs.writeFile(`${tmp}.a.m4a`, Buffer.from(await audio.arrayBuffer()));
      await runFfmpeg(['-y', '-i', `${tmp}.v.mp4`, '-i', `${tmp}.a.m4a`, '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy', '-movflags', '+faststart', `${tmp}.mp4`]);
      await fs.rename(`${tmp}.mp4`, abs);
    } catch (e) {
      console.error('[v2 upload] 영상·소리 합치기', e);
      return err('영상과 소리를 합치지 못했어요', 500);
    } finally {
      for (const ext of ['.v.mp4', '.a.m4a', '.mp4']) await fs.rm(tmp + ext, { force: true }).catch(() => {});
    }
  } else {
    await fs.writeFile(abs, Buffer.from(await file.arrayBuffer()));
  }

  const p = await updateProject(id, (x) => {
    const s = x.sources.find((y) => y.id === sid);
    if (s) Object.assign(s, { file: rel, status: 'pending', error: undefined, duration: undefined });
    else if (url) x.sources.push({ id: sid, url, platform: 'youtube', title: x.searchResults?.find((r) => r.url === url)?.title, file: rel, status: 'pending' });
    else x.sources.push({ id: sid, platform: 'upload', title: file.name, file: rel, status: 'pending' });
    x.clips = x.clips.filter((c) => c.sourceId !== sid);
  });
  return NextResponse.json(p);
}
