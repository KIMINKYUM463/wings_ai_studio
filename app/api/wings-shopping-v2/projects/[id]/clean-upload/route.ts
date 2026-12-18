import { NextResponse } from 'next/server';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { nanoid } from 'nanoid';
import { getProject } from '@/lib/wings-shopping-v2/store';
import { replaceCleanVideo, restoreCleanVideo } from '@/lib/wings-shopping-v2/clean-upload';
import { withLiveJobs } from '@/lib/wings-shopping-v2/pipeline';
import { err, type Ctx } from '@/lib/wings-shopping-v2/api';

export const runtime = 'nodejs';
export const maxDuration = 300;

const MAX_BYTES = 500 * 1024 * 1024;

/** 직접 지우기: Vmake 사이트 등에서 글자를 지운 영상을 올려 자막 지우기 전 영상과 바꿔 끼운다 */
export async function POST(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) return err('파일이 없어요');
  if (file.size > MAX_BYTES) return err('500MB 이하 파일만 올릴 수 있어요');
  if (!/^video\//.test(file.type) && !/\.(mp4|mov|webm|mkv)$/i.test(file.name)) return err('영상 파일만 올릴 수 있어요');
  const tmp = path.join(os.tmpdir(), `wings-clean-upload-${nanoid(8)}${path.extname(file.name) || '.mp4'}`);
  try {
    await getProject(id);
    await fs.writeFile(tmp, Buffer.from(await file.arrayBuffer()));
    await replaceCleanVideo(id, tmp);
    return NextResponse.json(withLiveJobs(await getProject(id)));
  } catch (e) {
    return err(e instanceof Error ? e.message : String(e));
  } finally {
    await fs.rm(tmp, { force: true }).catch(() => {});
  }
}

/** 올린 영상을 버리고 자막 지우기 전 영상으로 되돌리기 */
export async function DELETE(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  try {
    await restoreCleanVideo(id);
    return NextResponse.json(withLiveJobs(await getProject(id)));
  } catch (e) {
    return err(e instanceof Error ? e.message : String(e));
  }
}
