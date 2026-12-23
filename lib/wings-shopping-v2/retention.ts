import fs from 'node:fs/promises';
import path from 'node:path';
import { v2ExpiresAt } from './retention-policy.ts';

/**
 * 오래 쓰지 않은 프로젝트 정리.
 * "쓴 시각"은 프로젝트 폴더 안에서 가장 최근에 바뀐 파일의 시각이고, 프로젝트를 열기만 해도 새로 찍힌다(touchProject).
 * 읽을 수 없거나 모르는 폴더는 건드리지 않는다.
 */
export type PurgeResult = { checked: number; deleted: string[]; bytes: number; failed: string[] };

type Meta = { id: string; dir: string; root: string; usedAt: number };

const PROJECT_FILE = 'project.json';

async function readMeta(root: string, id: string): Promise<Meta | null> {
  if (!/^[A-Za-z0-9_-]+$/.test(id)) return null;
  const dir = path.join(root, id);
  const file = path.join(dir, PROJECT_FILE);
  try {
    if (!(await fs.lstat(dir)).isDirectory()) return null;
    const p = JSON.parse(await fs.readFile(file, 'utf8')) as { id?: string; localizedFrom?: string };
    if (p.id !== id) return null;
    return { id, dir, root: p.localizedFrom ?? id, usedAt: (await fs.stat(file)).mtimeMs };
  } catch {
    return null;
  }
}

/** 폴더 안 모든 파일 중 가장 최근 시각과 크기 */
async function scan(dir: string): Promise<{ usedAt: number; bytes: number }> {
  let usedAt = 0;
  let bytes = 0;
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) {
      const s = await scan(f);
      usedAt = Math.max(usedAt, s.usedAt);
      bytes += s.bytes;
    } else {
      const s = await fs.lstat(f);
      usedAt = Math.max(usedAt, s.mtimeMs);
      bytes += s.size;
    }
  }
  return { usedAt, bytes };
}

export type PurgeOptions = {
  /** 프로젝트들이 들어 있는 폴더 */
  projectsRoot: string;
  /** 지금 작업(분석·음성·렌더 등)이 돌고 있으면 true → 건너뜀 */
  isBusy: (id: string) => boolean;
  now?: number;
  /** 한 번에 지우는 최대 개수: 서버가 영상을 만드는 동안 느려지지 않게 나눠 지운다 */
  limit?: number;
  /** true 면 지우지 않고 대상만 센다 */
  dryRun?: boolean;
};

export async function purgeExpiredProjects(o: PurgeOptions): Promise<PurgeResult> {
  const now = o.now ?? Date.now();
  const result: PurgeResult = { checked: 0, deleted: [], bytes: 0, failed: [] };
  const expired = (usedAt: number) => v2ExpiresAt(usedAt) <= now;

  // 원본과 해외판은 한 묶음: 하나라도 최근에 썼으면 모두 남긴다 (해외판의 「한국어로 돌리기」가 깨지지 않게)
  const groups = new Map<string, Meta[]>();
  for (const id of await fs.readdir(o.projectsRoot).catch(() => [] as string[])) {
    const m = await readMeta(o.projectsRoot, id);
    if (!m) continue;
    result.checked++;
    groups.set(m.root, [...(groups.get(m.root) ?? []), m]);
  }

  for (const group of groups.values()) {
    if (result.deleted.length >= (o.limit ?? Infinity)) break;
    if (!group.every((m) => expired(m.usedAt) && !o.isBusy(m.id))) continue;
    try {
      const scans = await Promise.all(group.map((m) => scan(m.dir)));
      if (!scans.every((s) => expired(s.usedAt))) continue;
      // 확인하는 사이에 열었을 수 있으니 지우기 직전에 묶음 전체를 한 번 더 본다
      const again = await Promise.all(group.map((m) => readMeta(o.projectsRoot, m.id)));
      if (!again.every((m) => m && expired(m.usedAt) && !o.isBusy(m.id))) continue;
      for (const [i, m] of group.entries()) {
        if (!o.dryRun) await fs.rm(m.dir, { recursive: true, force: true });
        result.deleted.push(m.id);
        result.bytes += scans[i]!.bytes;
      }
    } catch {
      result.failed.push(...group.map((m) => m.id));
    }
  }
  return result;
}

/** 프로젝트를 열었다는 표시. 1시간에 한 번만 찍고, 실패해도 여는 데는 지장 없다 */
export async function touchProject(dir: string, now = Date.now()): Promise<void> {
  const file = path.join(dir, PROJECT_FILE);
  try {
    if (now - (await fs.stat(file)).mtimeMs < 60 * 60 * 1000) return;
    await fs.utimes(file, new Date(now), new Date(now));
  } catch {
    /* 방금 지워졌거나 읽기 전용 */
  }
}

const PURGE_EVERY_MS = 60 * 60 * 1000;
const g = globalThis as unknown as { __wingsV2Purge?: { at: number; running: boolean } };

/** 목록을 볼 때마다 불리지만 실제 정리는 1시간에 한 번, 뒤에서 조용히 한다 */
export function schedulePurge(o: PurgeOptions, now = Date.now()): Promise<PurgeResult> | null {
  const state = (g.__wingsV2Purge ??= { at: 0, running: false });
  if (state.running || now - state.at < PURGE_EVERY_MS) return null;
  state.at = now;
  state.running = true;
  return purgeExpiredProjects({ limit: 100, ...o })
    .then((r) => {
      if (r.deleted.length || r.failed.length) {
        console.log(`[v2 retention] ${r.deleted.length}개 정리, ${(r.bytes / 1e9).toFixed(2)}GB 확보, 실패 ${r.failed.length}개`);
      }
      return r;
    })
    .finally(() => { state.running = false; });
}
