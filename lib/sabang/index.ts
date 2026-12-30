/**
 * 사방: 윙스 안에서 틱톡·더우인·샤오홍슈를 찾아 TikHub 와 같은 모양으로 답한다 (서버 전용).
 * 따로 켤 것이 없다. 틱톡은 내 PC 에서, 더우인·샤오홍슈는 EVERYINFRA_API_KEY 가 있을 때 저절로 쓰인다.
 * 사방이 못 하면 저장된 TikHub 키로 넘어간다.
 */
import { everyinfraOn, resolveCn, searchCn, type CnPlatform } from "./everyinfra.ts"
import { sabangVideoUrl } from "./host.ts"
import { searchTiktok, tiktokOn } from "./tiktok.ts"
import { SabangError, shared, type SabangVideo } from "./types.ts"

const TIKHUB = "https://api.tikhub.io"
/** TikHub 키 없이 사방만 쓸 때 키 자리에 넣는 표시. TikHub 로는 보내지 않는다 */
export const SABANG_ONLY = "sabang-only"
export const sabangOn = (): boolean => tiktokOn() || everyinfraOn()

const HOURS_6 = 6 * 60 * 60_000
const searches = shared("searches", () => new Map<string, { at: number; videos: Promise<SabangVideo[]> }>())
const known = shared("known", () => new Map<string, SabangVideo>())

/** 같은 검색어를 6시간 안에 다시 찾으면 요금도 크롬 창도 다시 쓰지 않는다. 실패와 빈 결과는 남기지 않는다 */
function searchOnce(platform: string, keyword: string, run: () => Promise<SabangVideo[]>): Promise<SabangVideo[]> {
  const k = `${platform}:${keyword}`
  const hit = searches.get(k)
  if (hit && Date.now() - hit.at < HOURS_6) return hit.videos
  const videos = run()
  searches.set(k, { at: Date.now(), videos })
  if (searches.size > 500) searches.delete(searches.keys().next().value!)
  const drop = () => { if (searches.get(k)?.videos === videos) searches.delete(k) }
  videos.then((v) => { if (!v.length) drop() }, drop)
  return videos
}

const REFERER = { douyin: "https://www.douyin.com/", xiaohongshu: "https://www.xiaohongshu.com/" }
/** 기억해 둔 주소가 아직 열리는지 앞부분만 받아 본다 (요금 없음) */
async function alive(platform: CnPlatform, url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { headers: { referer: REFERER[platform], range: "bytes=0-1", "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(8_000), cache: "no-store" })
    await res.body?.cancel()
    return res.ok
  } catch {
    return false
  }
}

const aweme = (v: SabangVideo) => ({
  aweme_id: v.id,
  desc: v.title,
  author: { nickname: v.author, unique_id: /tiktok\.com\/@([^/]+)/.exec(v.url)?.[1] },
  video: {
    duration: v.duration && v.duration * 1000,
    ...(v.thumbnail && { cover: { url_list: [v.thumbnail] } }),
    ...(v.directUrls.length && { play_addr: { url_list: v.directUrls } }),
  },
})
const note = (v: SabangVideo) => ({
  id: v.id,
  type: "video",
  title: v.title,
  xsec_token: new URL(v.url).searchParams.get("xsec_token") ?? undefined,
  user: { nickname: v.author },
  images_list: v.thumbnail ? [{ url: v.thumbnail }] : [],
  ...(v.directUrls.length && { video: { duration: v.duration, h264: v.directUrls.map((master_url) => ({ master_url })) } }),
})
const shape = (platform: string, v: SabangVideo) => (platform === "xiaohongshu" ? { note: note(v) } : { aweme_info: aweme(v) })

const isSearch = (name: string) => /search/.test(name)
const isDetail = (name: string) => /^(fetch_one_video|get_video_note_detail|get_note_detail|fetch_note_detail)$/.test(name)

/** 사방이 맡는 요청이면 답을, 아니면 null (→ TikHub) */
export async function sabangAnswer(pathAndQuery: string, body?: unknown): Promise<unknown | null> {
  const url = new URL(pathAndQuery, TIKHUB)
  const platform = /^\/api\/v1\/(douyin|tiktok|xiaohongshu)\//.exec(url.pathname)?.[1] as CnPlatform | "tiktok" | undefined
  const name = url.pathname.split("/").at(-1)!
  if (!platform || !(platform === "tiktok" ? tiktokOn() : everyinfraOn())) return null
  const p = { ...Object.fromEntries(url.searchParams), ...(body as Record<string, unknown> | undefined) } as Record<string, unknown>

  if (isSearch(name)) {
    const keyword = String(p.keyword ?? "").trim().slice(0, 100)
    // 한 번에 전부 주므로 다음 쪽은 없다
    if (!keyword || Number(p.offset ?? p.cursor ?? 0) > 0 || Number(p.page ?? 1) > 1) return { code: 200, data: { data: [] } }
    let videos = await searchOnce(platform, keyword, () => (platform === "tiktok" ? searchTiktok(keyword) : searchCn(platform, keyword)))
    if (platform === "tiktok") {
      if (!videos.length) throw new SabangError(`틱톡: '${keyword}' 주제가 없습니다. 더 짧고 흔한 말로 바꿔 보세요`)
      videos = videos.map((v) => ({ ...v, directUrls: [sabangVideoUrl(v.id)] }))
    }
    for (const v of videos) {
      known.set(v.id, v)
      if (known.size > 2000) known.delete(known.keys().next().value!)
    }
    return { code: 200, data: { data: videos.map((v) => shape(platform, v)) } }
  }

  if (isDetail(name)) {
    const id = String(p.aweme_id ?? p.note_id ?? "")
    if (!/^[0-9a-f]{8,}$/i.test(id)) return null
    const before = known.get(id)
    const page = before?.url
      ?? (platform === "tiktok" ? `https://www.tiktok.com/@user/video/${id}`
        : platform === "douyin" ? `https://www.douyin.com/video/${id}`
          : `https://www.xiaohongshu.com/explore/${id}${p.xsec_token ? `?xsec_token=${encodeURIComponent(String(p.xsec_token))}` : ""}`)
    let directUrls: string[]
    if (platform === "tiktok") directUrls = [sabangVideoUrl(id)]
    else if (before?.directUrls[0] && (await alive(platform, before.directUrls[0]))) directUrls = before.directUrls
    else directUrls = await resolveCn(platform, page)
    if (!directUrls.length) throw new SabangError("영상 주소를 찾지 못했습니다")
    const v: SabangVideo = { title: "", ...before, id, url: page, directUrls }
    known.set(id, v)
    return { code: 200, data: platform === "xiaohongshu" ? note(v) : { aweme_detail: aweme(v) } }
  }
  return null
}

const fail = (message: string) => Response.json({ message }, { status: 428 })

/** 모든 TikHub 모양 요청의 입구: 사방 먼저, 안 되면 TikHub */
export async function searchApiFetch(
  pathAndQuery: string,
  key: string | undefined,
  body?: unknown,
  deps: { answer?: typeof sabangAnswer; fetchImpl?: typeof fetch } = {}
): Promise<Response> {
  const tikhubKey = key && key !== SABANG_ONLY ? key : ""
  try {
    const answer = await (deps.answer ?? sabangAnswer)(pathAndQuery, body)
    if (answer) return Response.json(answer)
  } catch (e) {
    const message = e instanceof SabangError ? e.message : "사방 검색에 실패했습니다. 잠시 뒤 다시 시도하세요"
    console.warn("[sabang]", e instanceof Error ? e.message : e, tikhubKey ? "→ TikHub" : "")
    if (!tikhubKey) return fail(message)
  }
  if (!tikhubKey) return fail("이 플랫폼을 찾으려면 설정에 TikHub 키를 저장해 주세요")
  return (deps.fetchImpl ?? fetch)(`${TIKHUB}${pathAndQuery}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${tikhubKey}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(45_000),
    cache: "no-store",
  })
}

/** 428 = 까닭을 문장으로 적은 실패. 그 문장을 그대로 꺼낸다 */
export const sabangReason = (status: number, detail: string): string | undefined =>
  status === 428 ? /"message":"([^"]+)"/.exec(detail)?.[1] : undefined
