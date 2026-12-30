// 사방의 틱톡: 이 PC 의 크롬으로 누구나 볼 수 있는 주제 페이지를 읽는다 (무료, 서버 전용).
// 보안문자가 뜨면 넘기지 않고 멈춘다.
import os from "node:os"
import path from "node:path"
import type { BrowserContext, Page } from "playwright"
import { SabangError, shared, type SabangVideo } from "./types.ts"

const PROFILE = path.join(os.homedir(), ".wings", "sabang-chrome")
const IDLE_CLOSE_MS = 3 * 60_000
const KEEP_URL_MS = 20 * 60_000
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

type Found = { urls: string[]; cookie: string }
const state = shared("tiktok", () => ({
  opening: undefined as Promise<BrowserContext> | undefined,
  queue: Promise.resolve() as Promise<unknown>,
  busy: 0,
  idle: undefined as ReturnType<typeof setTimeout> | undefined,
  urls: new Map<string, { at: number; found: Promise<Found> }>(),
}))

/** 크롬 창을 띄울 수 있는 곳(내 PC)에서만 켠다. SABANG_TIKTOK=1/0 으로 바꿀 수 있다 */
export function tiktokOn(): boolean {
  const set = process.env.SABANG_TIKTOK?.trim()
  if (set) return set !== "0"
  return !process.env.VERCEL && process.env.WINGS_V2_MULTI_USER !== "1" && (process.platform === "win32" || process.platform === "darwin")
}

async function openBrowser(): Promise<BrowserContext> {
  state.opening ??= (async () => {
    try {
      const { chromium } = await import("playwright")
      const ctx = await chromium.launchPersistentContext(PROFILE, { channel: "chrome", headless: false, viewport: null })
      ctx.on("close", () => { state.opening = undefined })
      return ctx
    } catch (e) {
      state.opening = undefined
      console.error("[sabang]", e instanceof Error ? e.message : e)
      throw new SabangError("틱톡: 크롬 창을 열지 못했습니다. 크롬이 설치돼 있는지 확인하세요")
    }
  })()
  return state.opening
}

export async function closeTiktokBrowser(): Promise<void> {
  clearTimeout(state.idle)
  await (await state.opening?.catch(() => undefined))?.close().catch(() => {})
}

/** 한 번에 화면 하나만 열고, 한동안 안 쓰면 크롬 창을 닫는다 */
function withPage<T>(job: (page: Page) => Promise<T>): Promise<T> {
  clearTimeout(state.idle)
  state.busy++
  const run = state.queue.then(async () => {
    const page = await (await openBrowser()).newPage()
    try {
      return await job(page)
    } finally {
      await page.close().catch(() => {})
    }
  }).finally(() => {
    if (--state.busy === 0) {
      state.idle = setTimeout(() => void closeTiktokBrowser(), IDLE_CLOSE_MS)
      state.idle.unref?.()
    }
  })
  state.queue = run.catch(() => {})
  return run
}

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null
const str = (v: unknown) => (typeof v === "string" && v ? v : undefined)

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    // 응답 하나에 JSON 이 여러 줄로 오는 경우
    return text.split("\n").flatMap((line) => { try { return [JSON.parse(line)] } catch { return [] } })
  }
}

/** 응답 모양이 자주 바뀌어 위치를 고정하지 않고 훑는다 */
export function extractTiktok(res: unknown): SabangVideo[] {
  const out = new Map<string, SabangVideo>()
  const seen = new Set<unknown>()
  const walk = (o: unknown): void => {
    if (!isObj(o) || seen.has(o)) return
    seen.add(o)
    const author = isObj(o.author) ? o.author : {}
    const user = str(author.uniqueId) ?? str(o.author)
    if (typeof o.id === "string" && /^\d{8,}$/.test(o.id) && isObj(o.video) && user && !o.imagePost) {
      out.set(o.id, {
        id: o.id,
        url: `https://www.tiktok.com/@${user}/video/${o.id}`,
        title: str(o.desc) ?? "TikTok 영상",
        author: str(author.nickname) ?? user,
        thumbnail: str(o.video.cover) ?? str(o.video.originCover),
        duration: Number(o.video.duration) || undefined,
        directUrls: [],
      })
      return
    }
    Object.values(o).forEach(walk)
  }
  walk(res)
  return [...out.values()]
}

/** 주제 페이지는 정해진 말만 있다. 없으면 뜻이 가까운 순서로 바꿔 본다 (상품 이름은 보통 맨 뒤) */
export function tiktokTopics(keyword: string): string[] {
  const words = keyword.trim().split(/\s+/)
  const full = words.join(" ")
  const plural = /[a-z]$/i.test(full) ? (/s$/i.test(full) ? full.slice(0, -1) : `${full}s`) : ""
  const shorter = words.length > 2 ? [words.slice(1).join(" "), words.slice(0, -1).join(" ")] : []
  return [...new Set([full, plural, ...shorter, words.at(-1)!].filter(Boolean))]
}

const CAPTCHA = "틱톡: 보안 확인을 요구해 멈췄습니다. 잠시 뒤 다시 시도하세요"
const blocked = () => /Drag the slider/.test(document.body?.innerText ?? "") || /\/login/.test(location.pathname)

const readTopic = (topic: string, deadline: number) => withPage(async (page) => {
  const found = new Map<string, SabangVideo>()
  page.on("response", async (res) => {
    if (!/\/api\/seo\/kap\/video_list/.test(res.url())) return
    for (const v of extractTiktok(parseJson(await res.text().catch(() => "")))) found.set(v.id, v)
  })
  const slug = topic.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "")
  await page.goto(`https://www.tiktok.com/discover/${encodeURIComponent(slug)}`, { waitUntil: "domcontentloaded", timeout: 20_000 })
  const until = Math.min(deadline, Date.now() + 15_000)
  let wall = false, quiet = 0, before = 0
  while (Date.now() < until) {
    await sleep(1000)
    // 없는 주제는 검색과 상관없는 추천 화면으로 넘어간다. 그 영상은 결과가 아니다
    if (!/^\/discover\/./.test(new URL(page.url()).pathname)) return []
    if (found.size) {
      quiet = found.size === before ? quiet + 1 : 0
      before = found.size
      if (quiet >= 3 || found.size >= 30) break
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)).catch(() => {})
      continue
    }
    wall = await page.evaluate(blocked).catch(() => wall)
  }
  if (!found.size && wall) throw new SabangError(CAPTCHA)
  return [...found.values()]
})

export async function searchTiktok(keyword: string): Promise<SabangVideo[]> {
  const deadline = Date.now() + 40_000
  for (const topic of tiktokTopics(keyword)) {
    if (Date.now() > deadline) break
    const videos = await readTopic(topic, deadline)
    if (videos.length) return videos
  }
  return []
}

const findUrls = (id: string) => withPage<Found>(async (page) => {
  await page.goto(`https://www.tiktok.com/@user/video/${id}`, { waitUntil: "domcontentloaded", timeout: 20_000 })
  for (let i = 0; i < 12; i++) {
    const video = await page.evaluate((want) => {
      const text = document.getElementById("__UNIVERSAL_DATA_FOR_REHYDRATION__")?.textContent
      const item = text ? JSON.parse(text).__DEFAULT_SCOPE__?.["webapp.video-detail"]?.itemInfo?.itemStruct : null
      return item?.id === want ? { play: item.video?.playAddr, more: item.video?.PlayAddrStruct?.UrlList } : null
    }, id).catch(() => null)
    if (video?.play) {
      const urls = [...new Set<string>([video.play, ...(Array.isArray(video.more) ? video.more : [])])]
      const cookies = await page.context().cookies(urls)
      return { urls, cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") }
    }
    if (await page.evaluate(blocked).catch(() => false)) throw new SabangError(CAPTCHA)
    await sleep(1000)
  }
  return { urls: [], cookie: "" }
})

/** 브라우저는 영상 하나를 여러 번 나눠 받는다. 그때마다 화면을 열지 않도록 잠시 기억한다 */
function tiktokUrls(id: string): Promise<Found> {
  const hit = state.urls.get(id)
  if (hit && Date.now() - hit.at < KEEP_URL_MS) return hit.found
  const found = findUrls(id)
  state.urls.set(id, { at: Date.now(), found })
  if (state.urls.size > 300) state.urls.delete(state.urls.keys().next().value!)
  const drop = () => { if (state.urls.get(id)?.found === found) state.urls.delete(id) }
  found.then((r) => { if (!r.urls.length) drop() }, drop)
  return found
}

const TIKTOK_MEDIA = /(^|\.)(tiktok\.com|tiktokcdn\.com|tiktokcdn-us\.com|tiktokcdn-eu\.com|tiktokv\.com|tiktokv\.us)$/

async function openMedia(first: string, cookie: string, range?: string, signal?: AbortSignal): Promise<Response | null> {
  let url = first
  for (let hop = 0; hop < 5; hop++) {
    const u = new URL(url)
    if (u.protocol !== "https:" || u.port || !TIKTOK_MEDIA.test(u.hostname)) return null // 다른 곳으로 넘기는 주소는 따라가지 않는다
    const headers: Record<string, string> = { referer: "https://www.tiktok.com/", "user-agent": "Mozilla/5.0", ...(range ? { range } : {}) }
    if (/(^|\.)tiktok\.com$/.test(u.hostname)) headers.cookie = cookie // 쿠키는 그것을 준 틱톡에만
    const res = await fetch(url, { headers, redirect: "manual", signal, cache: "no-store" })
    const next = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null
    if (next) {
      await res.body?.cancel()
      url = new URL(next, url).href
      continue
    }
    if (res.ok && /^(video\/|application\/octet-stream)/.test(res.headers.get("content-type") ?? "")) return res
    await res.body?.cancel()
    return null
  }
  return null
}

/** 틱톡 영상 열기. 기억해 둔 주소가 만료됐으면 한 번 새로 찾는다 */
export async function openTiktok(id: string, range?: string, signal?: AbortSignal): Promise<Response> {
  if (!tiktokOn()) throw new Error("이 서버에서는 틱톡 영상을 바로 열 수 없습니다")
  for (let round = 0; round < 2; round++) {
    const { urls, cookie } = await tiktokUrls(id)
    for (const url of urls.slice(0, 4)) {
      const res = await openMedia(url, cookie, range, signal).catch((e) => { if (signal?.aborted) throw e; return null })
      if (res) return res
    }
    state.urls.delete(id)
  }
  throw new Error("틱톡 영상을 받지 못했습니다. 원본이 삭제됐을 수 있습니다")
}
