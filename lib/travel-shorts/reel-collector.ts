// maystudio 8cb9f02 src/lib/server/reel-collector.ts + src/lib/server/stay-map-live.ts 에서 가져옴 (서버 전용)
import fs from "node:fs/promises"
import { readFileSync } from "node:fs"
import path from "node:path"
import { retryFree400 } from "@/lib/tikhub-free-retry"
import { tikhubApiKey } from "@/lib/wings-shopping-v2/tikhub-key"
import {
  computeHot,
  emptyReelStore,
  mediaFromTikhub,
  mergeMedia,
  parseAccounts,
  pruneReels,
  stayMatcher,
  staysFromMapRows,
  tikhubItems,
  type DiscoveredMedia,
  type HotFeed,
  type MapRow,
  type ReelStore,
} from "./reels"
import { loadStayMap } from "./stay-map"

// 수집 기록 폴더: 영상 서버는 코드 폴더를 통째로 바꿔 배포하므로 코드 밖(쇼핑숏폼 v2 데이터 폴더 옆)에 둔다.
// TRAVEL_REELS_DATA_DIR → WINGS_SHOPPING_V2_DATA_DIR 옆 travel-reels → 코드 폴더 data (로컬 개발)
const DATA_DIR =
  process.env.TRAVEL_REELS_DATA_DIR?.trim() ||
  (process.env.WINGS_SHOPPING_V2_DATA_DIR?.trim()
    ? path.join(path.dirname(path.resolve(process.env.WINGS_SHOPPING_V2_DATA_DIR.trim())), "travel-reels")
    : path.join(process.cwd(), "data"))
const STORE_FILE = path.join(DATA_DIR, "travel-reels.json")
const GRAPH = "https://graph.facebook.com"
const MEDIA_FIELDS = "id,caption,permalink,timestamp,media_product_type,like_count,comments_count,view_count"

type Fetch = typeof fetch

export async function loadReelStore(): Promise<ReelStore> {
  try {
    return JSON.parse(await fs.readFile(STORE_FILE, "utf8")) as ReelStore
  } catch {
    return emptyReelStore()
  }
}

async function writeReelStore(store: ReelStore): Promise<void> {
  await fs.mkdir(path.dirname(STORE_FILE), { recursive: true })
  const tmp = `${STORE_FILE}.${process.pid}.tmp`
  await fs.writeFile(tmp, JSON.stringify(store))
  await fs.rename(tmp, STORE_FILE)
}

/** 기본으로 지켜볼 계정: 인스타 경쟁 분석 31계정 (docs/travel-shorts-benchmark-2026-12.md) */
const DEFAULT_ACCOUNTS =
  "checkin__unnie dazzlezzle gogomompick guide.oppa half.worker haru._.home heo.jinny.gogo jia.travel_ jimssa_sujin juyoung.stay moa.zzang nara.ganda nerd__trip nigiyaka77__ ohayo.to_travel oneul.sookso roomfinder.kr ryeongie_trip sookso.dogam stay.at_official stay__list staybro.kr staypick.sumin sukso_unnie travel___4u travel___note travel_zip_zzang trip.papa.trip trip_report_official with.hyuni.trip world.at.noon"

/** 지켜볼 계정: 요청에 준 목록, 없으면 TRAVEL_REELS_ACCOUNTS, 그것도 없으면 경쟁 분석 31계정 */
export function watchedAccounts(text?: string): string[] {
  return parseAccounts(text?.trim() || process.env.TRAVEL_REELS_ACCOUNTS?.trim() || DEFAULT_ACCOUNTS)
}

async function graph<T>(p: string, params: Record<string, string>, fetchImpl: Fetch): Promise<T> {
  const res = await fetchImpl(`${GRAPH}/${p}?${new URLSearchParams(params)}`)
  const body = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: number } } & T
  if (!res.ok || body.error) {
    const code = body.error?.code
    // 190 = token expired/invalid; 4/17/32/613 = rate limits.
    if (code === 190) throw new Error("메타 연결 키가 만료됐거나 잘못됐어요. 새 키를 넣어 주세요.")
    if (code && [4, 17, 32, 613].includes(code)) throw new Error("메타 호출 한도에 걸렸어요. 잠시 뒤 다시 시도해 주세요.")
    throw new Error(body.error?.message || `메타 응답 오류 (${res.status})`)
  }
  return body
}

/** 메타 키로 내 인스타 프로페셔널 계정 id 찾기 (연결된 페이스북 페이지를 통해). 찾은 id 는 TRAVEL_REELS_IG_USER_ID 에 넣는다. */
export async function findIgUser(token: string, fetchImpl: Fetch = fetch): Promise<{ id: string; username: string }> {
  const { data } = await graph<{ data: { instagram_business_account?: { id: string; username?: string } }[] }>(
    "me/accounts",
    { fields: "instagram_business_account{id,username}", access_token: token },
    fetchImpl,
  )
  const ig = data.find((page) => page.instagram_business_account)?.instagram_business_account
  if (!ig) throw new Error("이 키에 연결된 인스타그램 프로페셔널 계정을 찾지 못했어요. 페이스북 페이지에 인스타 계정이 연결돼 있는지 확인해 주세요.")
  return { id: ig.id, username: ig.username ?? "" }
}

/** 메타 Business Discovery: 공개 비즈니스·크리에이터 계정의 최근 25개 게시물 (무료, 시간당 호출 한도 있음) */
async function discoverMeta(account: string, fetchImpl: Fetch): Promise<DiscoveredMedia[]> {
  const { token, igUserId } = metaCreds()!
  const ask = (fields: string) =>
    graph<{ business_discovery?: { media?: { data?: DiscoveredMedia[] } } }>(
      igUserId,
      { fields: `business_discovery.username(${account}){media.limit(25){${fields}}}`, access_token: token },
      fetchImpl,
    )
  // Thumbnails make the list nicer but some accounts' media reject the field; fall back without it.
  const body = await ask(`${MEDIA_FIELDS},thumbnail_url`).catch(() => ask(MEDIA_FIELDS))
  return body.business_discovery?.media?.data ?? []
}

/** TikHub 인스타 릴스 목록 (계정당 1요청, 문서상 0.002 USD/요청). 키는 쇼핑숏폼 v2 와 같은 TikHub 키 */
const discoverTikhub = (account: string, fetchImpl: Fetch) => retryFree400(() => discoverTikhubOnce(account, fetchImpl))

async function discoverTikhubOnce(account: string, fetchImpl: Fetch): Promise<DiscoveredMedia[]> {
  const res = await fetchImpl(`https://api.tikhub.io/api/v1/instagram/v2/fetch_user_reels?${new URLSearchParams({ username: account })}`, {
    headers: { Authorization: `Bearer ${tikhubApiKey()}` },
    signal: AbortSignal.timeout(30_000),
  })
  if (res.status === 402) throw new Error("TikHub 잔액이 부족해요 (한도)")
  if (res.status === 401 || res.status === 403) throw new Error("TikHub 키가 만료됐거나 잘못됐어요")
  if (!res.ok) throw Object.assign(new Error(`TikHub 응답 오류 (${res.status})`), { status: res.status })
  return tikhubItems(await res.json()).map(mediaFromTikhub).filter((m): m is DiscoveredMedia => m !== null)
}

const META_FILE = path.join(DATA_DIR, "travel-reels-meta.json")
type MetaCreds = { token: string; igUserId: string; username?: string; savedAt?: string }

/** 메타 연결: 환경변수 → 화면에서 붙여 넣어 저장한 파일 순 */
function metaCreds(): MetaCreds | null {
  const token = process.env.TRAVEL_REELS_META_TOKEN?.trim()
  const igUserId = process.env.TRAVEL_REELS_IG_USER_ID?.trim()
  if (token && igUserId) return { token, igUserId }
  try {
    const saved = JSON.parse(readFileSync(META_FILE, "utf8")) as MetaCreds
    return saved.token && saved.igUserId ? saved : null
  } catch {
    return null
  }
}

/** 화면에서 붙여 넣은 메타 토큰 확인 → 인스타 계정 찾아 서버에만 저장 (토큰은 다시 내보내지 않음) */
export async function connectMeta(token: string): Promise<{ username: string }> {
  const ig = await findIgUser(token.trim())
  await fs.mkdir(path.dirname(META_FILE), { recursive: true })
  await fs.writeFile(META_FILE, JSON.stringify({ token: token.trim(), igUserId: ig.id, username: ig.username, savedAt: new Date().toISOString() }), { mode: 0o600 })
  return { username: ig.username }
}

export function metaAccount(): { username: string; savedAt?: string } | null {
  const c = metaCreds()
  return c ? { username: c.username ?? "", savedAt: c.savedAt } : null
}

export function reelSource(): "meta" | "tikhub" | "none" {
  if (metaCreds()) return "meta"
  return tikhubApiKey() ? "tikhub" : "none"
}

let running: Promise<ReelStore> | null = null

/** 지켜보는 계정 전부를 한 번 수집. 동시에 불리면 같은 실행을 함께 기다린다. */
export function collectReels(accounts = watchedAccounts(), fetchImpl: Fetch = fetch, now = Date.now()): Promise<ReelStore> {
  running ??= (async () => {
    const store = await loadReelStore()
    try {
      const source = reelSource()
      if (source === "none") throw new Error("메타 연결 키(TRAVEL_REELS_META_TOKEN·TRAVEL_REELS_IG_USER_ID) 또는 TikHub 키가 필요해요.")
      if (!accounts.length) throw new Error("지켜볼 인스타 계정을 넣어 주세요.")
      const discover = source === "meta" ? discoverMeta : discoverTikhub
      const failed: NonNullable<ReelStore["failed"]> = []
      for (const account of accounts) {
        try {
          mergeMedia(store, account, await discover(account, fetchImpl), now)
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          failed.push({ account, error: message })
          if (/만료|한도/.test(message)) break // every next call would fail the same way
        }
      }
      pruneReels(store, now)
      store.runs += 1
      store.lastRun = now
      store.failed = failed
      store.lastError = failed.length === accounts.length ? failed[0]?.error : undefined
    } catch (error) {
      store.lastError = error instanceof Error ? error.message : String(error)
    }
    await writeReelStore(store)
    return store
  })().finally(() => {
    running = null
  })
  return running
}

/** 크론이 매시간 불러도 TRAVEL_REELS_INTERVAL_HOURS(기본 3, 1~24)가 지났을 때만 수집한다. */
export async function collectIfDue(now = Date.now()): Promise<ReelStore | null> {
  if (reelSource() === "none" || !watchedAccounts().length) return null
  const hours = Math.min(24, Math.max(1, Number(process.env.TRAVEL_REELS_INTERVAL_HOURS) || 3))
  const { lastRun = 0 } = await loadReelStore()
  return now - lastRun >= hours * 3_600_000 - 60_000 ? collectReels() : null
}

export async function hotFeed(now = Date.now()): Promise<HotFeed> {
  const stays = await loadStayMap()
  return computeHot(await loadReelStore(), now, stayMatcher(stays.map((s) => s.name)))
}

/*
 * 메이의 숙소여행지도 최신본 (maystudio stay-map-live.ts). 지도는 매일 아침(~8시)·점심 뒤 다시 만들어진다.
 * MAYMAP_STUDIO_KEY 가 있을 때만 묻고 30분 보관, 없거나 실패하면 null → 화면은 묶어 둔 stay-map-data.json 을 그대로 쓴다.
 */
const MAP_URL = process.env.MAYMAP_URL ?? "https://may-map.pages.dev"
const TTL_MS = 30 * 60 * 1000
let mapCache: { at: number; hotels: MapRow[]; hot: HotFeed | null } | null = null

async function getMapPage(): Promise<{ hotels: MapRow[]; hot: HotFeed | null } | null> {
  const key = process.env.MAYMAP_STUDIO_KEY?.trim()
  if (!key) return null
  if (mapCache && Date.now() - mapCache.at < TTL_MS) return mapCache
  try {
    const res = await fetch(`${MAP_URL}/api/studio-map?format=map`, { headers: { "x-studio-key": key }, signal: AbortSignal.timeout(30_000) })
    if (!res.ok) throw new Error(`map ${res.status}`)
    const data = (await res.json()) as { hotels?: MapRow[]; hot?: HotFeed }
    if (!Array.isArray(data.hotels) || data.hotels.length === 0) throw new Error("empty map")
    mapCache = { at: Date.now(), hotels: data.hotels, hot: data.hot ?? null }
    return mapCache
  } catch (error) {
    console.error("[travel-reels] live map unavailable, using the bundled copy", error)
    return mapCache
  }
}

/** 오늘의 숙소 랭킹 (지도 줄을 extract-stay-map.py 와 같은 방식으로 집계). 없으면 null */
export async function liveStays() {
  const page = await getMapPage()
  return page ? staysFromMapRows(page.hotels) : null
}

/** 지도가 만든 "오늘 터진 릴스". 없으면 null */
export async function liveMapHot(): Promise<HotFeed | null> {
  return (await getMapPage())?.hot ?? null
}
