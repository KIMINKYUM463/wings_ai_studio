// maystudio 8cb9f02 src/app/api/reels/{hot,collect,connect}/route.ts + src/app/api/stay-map/route.ts 를 한 길로 합침
import { NextResponse } from "next/server"
import {
  collectIfDue,
  collectReels,
  findIgUser,
  hotFeed,
  liveMapHot,
  liveStays,
  loadReelStore,
  reelSource,
  watchedAccounts, connectMeta, metaAccount } from "@/lib/travel-shorts/reel-collector"
import type { ReelStore } from "@/lib/travel-shorts/reels"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 300

const status = (store: ReelStore) => ({
  source: reelSource(),
  meta: metaAccount(),
  reels: Object.keys(store.reels).length,
  runs: store.runs,
  lastRun: store.lastRun ?? null,
  lastError: store.lastError ?? null,
  failed: store.failed ?? [],
})

/** 수집은 유료 호출(TikHub)이라 크론 비밀값 또는 개발 모드에서만 (app/api/cron 과 같은 규칙) */
function isAuthorized(request: Request): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim()
  if (cronSecret && request.headers.get("authorization") === `Bearer ${cronSecret}`) return true
  if (request.headers.get("x-vercel-cron") === "1") return true
  return !cronSecret && process.env.NODE_ENV !== "production"
}

/**
 * GET ?view=hot (기본)  오늘 터진 릴스: 우리가 모은 것 → 없으면 숙소지도의 것 → 없으면 items 빈 배열
 * GET ?view=stays       오늘의 숙소 랭킹 (MAYMAP_STUDIO_KEY 있을 때만, 없으면 stays:null → 묶어 둔 사본 사용)
 * GET ?view=status      수집 상태
 * GET ?view=cron        크론용: 간격이 지났으면 수집
 */
export async function GET(request: Request) {
  const view = new URL(request.url).searchParams.get("view") ?? "hot"
  if (view === "stays") return NextResponse.json({ stays: await liveStays() })
  if (view === "status") return NextResponse.json(status(await loadReelStore()))
  if (view === "cron") {
    if (!isAuthorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    const store = await collectIfDue()
    return NextResponse.json(store ? status(store) : { skipped: true })
  }
  const own = await hotFeed()
  if (own.items.length) return NextResponse.json({ ...own, from: "collector" })
  const map = await liveMapHot()
  return NextResponse.json(map?.items?.length ? { ...map, from: "map" } : { ...own, from: "none" })
}

/**
 * POST { action: "collect", accounts?: "@a\n@b" }  지금 수집
 * POST { action: "connect" }  TRAVEL_REELS_META_TOKEN 으로 인스타 계정 id 찾기 (TRAVEL_REELS_IG_USER_ID 에 넣을 값)
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { action?: string; accounts?: string; token?: string }
  // 화면에서 붙여 넣은 메타 토큰: 메타에 확인돼야만 저장됨 (가짜 토큰은 저장 안 됨)
  if (body.action === "connect" && typeof body.token === "string" && body.token.trim()) {
    try {
      return NextResponse.json(await connectMeta(body.token))
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 400 })
    }
  }
  if (!isAuthorized(request)) {
    // 화면의 「새로 모으기」: 유료 호출이라 간격(기본 3시간)이 지났을 때만 수집 → 누가 눌러도 비용 상한이 정해짐
    if (body.action !== "collect") return NextResponse.json({ error: "권한이 없어요." }, { status: 401 })
    const store = await collectIfDue()
    return NextResponse.json(store ? status(store) : { ...status(await loadReelStore()), skipped: true })
  }
  try {
    if (body.action === "connect") {
      const token = process.env.TRAVEL_REELS_META_TOKEN?.trim()
      if (!token) return NextResponse.json({ error: "TRAVEL_REELS_META_TOKEN 을 먼저 넣어 주세요." }, { status: 400 })
      return NextResponse.json(await findIgUser(token))
    }
    if (body.action === "collect") {
      const accounts = watchedAccounts(typeof body.accounts === "string" ? body.accounts : undefined)
      return NextResponse.json(status(await collectReels(accounts)))
    }
    return NextResponse.json({ error: "알 수 없는 요청이에요." }, { status: 400 })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 })
  }
}
