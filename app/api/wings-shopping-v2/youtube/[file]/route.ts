import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { download } from '@/lib/wings-shopping-v2/media/ytdlp';
import { currentOwnerId } from '@/lib/wings-shopping-v2/request-ctx';
import { dataDir } from '@/lib/wings-shopping-v2/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * 숏폼 메뉴용 유튜브 영상. 유튜브 주소는 찾은 컴퓨터에서만 열려서, 영상 파일까지 여기(배포판은 클라우드 PC)서 받아 내준다.
 * 수강생 컴퓨터에는 아무것도 설치하지 않는다.
 * POST /youtube/<영상 id> → 받아 두고 { file } · GET /youtube/<무작위 이름>.mp4 → 파일
 */
const KEEP_MS = 24 * 60 * 60_000;
const dir = () => path.join(dataDir(), 'youtube');
// 모듈이 다시 불려도 받아 둔 영상을 기억하도록 globalThis 에 둔다
const g = globalThis as unknown as { __wingsYoutubeFiles?: Map<string, Promise<string>> };
const ready = (g.__wingsYoutubeFiles ??= new Map());

async function removeOld(): Promise<void> {
  for (const name of await fs.readdir(dir()).catch(() => [])) {
    const file = path.join(dir(), name);
    const stat = await fs.stat(file).catch(() => null);
    if (stat && Date.now() - stat.mtimeMs > KEEP_MS) await fs.rm(file, { force: true }).catch(() => {});
  }
}

const exists = (name: string) => fs.access(path.join(dir(), name)).then(() => true, () => false);

export async function POST(_req: Request, ctx: { params: Promise<{ file: string }> }) {
  const { file: id } = await ctx.params;
  if (!/^[\w-]{11}$/.test(id)) return NextResponse.json({ error: '유튜브 영상 주소가 아니에요' }, { status: 400 });
  try {
    await currentOwnerId();
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : '로그인이 필요합니다.' }, { status: 401 });
  }
  await removeOld();
  try {
    const had = await ready.get(id);
    if (had && (await exists(had))) return NextResponse.json({ file: had });
    if (had) ready.delete(id);
    let job = ready.get(id);
    if (!job) {
      const name = `${randomBytes(16).toString('hex')}.mp4`;
      job = download(`https://www.youtube.com/watch?v=${id}`, path.join(dir(), name)).then(() => name);
      ready.set(id, job);
      job.catch(() => ready.delete(id));
    }
    return NextResponse.json({ file: await job });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : '유튜브 영상을 받지 못했어요' }, { status: 502 });
  }
}

/** 이름이 무작위라 주소를 받은 사람만 연다. 렌더 서버도 열어야 해서 로그인은 묻지 않는다 */
export async function GET(req: Request, ctx: { params: Promise<{ file: string }> }) {
  const { file: name } = await ctx.params;
  if (!/^[0-9a-f]{32}\.mp4$/.test(name)) return new Response('not found', { status: 404 });
  const buf = await fs.readFile(path.join(dir(), name)).catch(() => null);
  if (!buf) return new Response('not found', { status: 404 });
  const headers = { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=3600' };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') ?? '');
  if (!range || (!range[1] && !range[2])) return new Response(new Uint8Array(buf), { headers: { ...headers, 'content-length': String(buf.length) } });
  const start = range[1] ? Number(range[1]) : Math.max(0, buf.length - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(Number(range[2]), buf.length - 1) : buf.length - 1;
  if (start > end) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${buf.length}` } });
  const part = buf.subarray(start, end + 1);
  return new Response(new Uint8Array(part), {
    status: 206,
    headers: { ...headers, 'content-range': `bytes ${start}-${end}/${buf.length}`, 'content-length': String(part.length) },
  });
}
