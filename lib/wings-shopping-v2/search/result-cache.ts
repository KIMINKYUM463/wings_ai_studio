import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import type { SearchResult } from '../types';

/**
 * 검색어별 결과 보관함. 같은 플랫폼·같은 검색어를 다시 찾으면 유료 API(TikHub 등)를 부르지 않고 이걸 돌려준다.
 * 그래서 「다시 찾기」는 실패했던 검색어만 다시 요청한다 (성공한 것은 보관함에서 나옴).
 * 6시간만 보관: 더우인·샤오홍슈 영상·표지 주소는 서명이 붙어 있어 오래 두면 만료된다.
 * 빈 결과와 실패는 보관하지 않는다.
 */
const TTL_MS = 6 * 60 * 60 * 1000;
const MEMORY_MAX = 500;

const CACHE_DIR = process.env.WINGS_SHOPPING_V2_DATA_DIR?.trim()
  ? path.join(path.dirname(path.resolve(process.env.WINGS_SHOPPING_V2_DATA_DIR.trim())), 'search-cache')
  : path.join(process.cwd(), 'data', 'search-cache');

type Entry = { at: number; results: SearchResult[] };
const memory = new Map<string, Entry>();

const cacheKey = (scope: string, query: string) =>
  createHash('sha1').update(`${scope}\n${query.trim().toLowerCase()}`).digest('hex');

const fresh = (e: Entry | undefined | null): e is Entry => !!e && Date.now() - e.at < TTL_MS;

async function read(k: string): Promise<SearchResult[] | null> {
  const m = memory.get(k);
  if (fresh(m)) return m.results;
  try {
    const e = JSON.parse(await fs.readFile(path.join(CACHE_DIR, `${k}.json`), 'utf8')) as Entry;
    if (fresh(e) && Array.isArray(e.results)) {
      memory.set(k, e);
      return e.results;
    }
  } catch {
    /* 없음 */
  }
  return null;
}

async function write(k: string, results: SearchResult[]): Promise<void> {
  const e: Entry = { at: Date.now(), results };
  if (memory.size >= MEMORY_MAX) memory.delete(memory.keys().next().value as string);
  memory.set(k, e);
  try {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    await fs.writeFile(path.join(CACHE_DIR, `${k}.json`), JSON.stringify(e));
  } catch {
    /* 디스크에 못 써도 메모리 보관은 된다 (Vercel 등 읽기 전용) */
  }
}

/** scope(예: 'tikhub:douyin')·검색어로 보관된 결과가 있으면 그걸, 없으면 run() 을 불러 결과를 보관한다. */
export async function cachedSearch(
  scope: string,
  query: string,
  run: () => Promise<SearchResult[]>,
): Promise<SearchResult[]> {
  const k = cacheKey(scope, query);
  const hit = await read(k);
  if (hit) return hit;
  const results = await run();
  if (results.length) await write(k, results);
  return results;
}
