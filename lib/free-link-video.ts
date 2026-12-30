import { fetchUpstreamVideo } from "./video-upstream-fetch.ts"
import { normalizeLink } from "./wings-shopping-v2/search/links.ts"

/**
 * 더우인·샤오홍슈 영상 링크 → 제목·표지·영상 주소를 공개된 휴대폰용 페이지에서 무료로 읽는다 (서버 전용).
 * 한 서버에서 너무 많이 열면 샤오홍슈가 막으므로 같은 링크는 기억해 두고, 안 되면 null → 부른 쪽이 TikHub 로 넘어간다.
 */
export type FreeLinkVideo = { title?: string; author?: string; cover?: string; urls: string[]; referer: string }

/** 무료로 못 열었고 TikHub 키도 없을 때. 지워진 영상 때문에 키를 사지 않도록 그 말을 먼저 한다 */
export const FREE_LINK_FAILED = "이 영상을 열지 못했어요. 지워졌거나 사진만 있는 게시물일 수 있으니 다른 영상으로 해 보세요. 잘 열리는 영상인데도 계속 안 되면 잠시 뒤 다시 해 보세요."

type Obj = Record<string, unknown>
const PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined)
const link = (v: unknown) => (typeof v === "string" && /^https?:\/\//.test(v) ? v.replace(/^http:/, "https:") : undefined)
const links = (list: unknown[]) => [...new Set(list.map(link).filter((u): u is string => Boolean(u)))]
const at = (o: unknown, ...path: (string | number)[]): unknown => path.reduce<unknown>((v, k) => (v as Obj | null | undefined)?.[k], o)
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

/** <script>window.이름 = {...}</script> 의 내용 */
function pageState(html: string, name: string): unknown {
  const from = html.indexOf(`window.${name}`)
  const body = from < 0 ? "" : html.slice(html.indexOf("=", from) + 1, html.indexOf("</script>", from))
  try {
    return JSON.parse(body.trim().replace(/;$/, "").replace(/:\s*undefined(?=\s*[,}])/g, ":null"))
  } catch {
    return null
  }
}

/** H.265 는 브라우저·편집에서 검게 나와 H.264 만 쓴다. 사진만 있는 게시물은 null */
export function readXhsPage(html: string): FreeLinkVideo | null {
  const note = at(pageState(html, "__INITIAL_STATE__"), "noteData", "data", "noteData")
  const h264 = list(at(note, "video", "media", "stream", "h264"))
  const urls = links([...h264.map((s) => at(s, "masterUrl")), ...h264.flatMap((s) => list(at(s, "backupUrls")))])
  if (!urls.length) return null
  return {
    title: text(at(note, "title")) ?? text(String(at(note, "desc") ?? "").replace(/\[话题\]#/g, "")),
    author: text(at(note, "user", "nickName")),
    cover: link(at(note, "imageList", 0, "url")),
    urls,
    referer: "https://www.xiaohongshu.com/",
  }
}

export function readDouyinPage(html: string): FreeLinkVideo | null {
  const pages = Object.values((at(pageState(html, "_ROUTER_DATA"), "loaderData") as Obj | undefined) ?? {})
  const item = pages.map((p) => at(p, "videoInfoRes", "item_list", 0)).find(Boolean)
  // playwm = 워터마크가 찍힌 주소. 사진 게시물은 소리 파일 주소가 들어 있어 뺀다
  const urls = list(at(item, "images")).length ? [] : links(list(at(item, "video", "play_addr", "url_list"))).map((u) => u.replace("/playwm/", "/play/"))
  if (!urls.length) return null
  return {
    title: text(at(item, "desc")),
    author: text(at(item, "author", "nickname")),
    cover: link(at(item, "video", "cover", "url_list", 0)),
    urls,
    referer: "https://www.douyin.com/",
  }
}

/** 오래된 더우인 영상은 첫 접속이 늦거나 끊길 때가 있어 한 번 더 열어 본다 */
async function opens(url: string, tries = 2): Promise<boolean> {
  try {
    const res = await fetchUpstreamVideo(url, { range: "bytes=0-1", signal: AbortSignal.timeout(12_000) })
    await res.body?.cancel()
    return !/^(text|application\/json)/.test(res.headers.get("content-type") ?? "")
  } catch {
    return tries > 1 ? opens(url, tries - 1) : false
  }
}

async function read(url: string): Promise<FreeLinkVideo | null> {
  const good = normalizeLink(url)
  const douyinId = good?.platform === "douyin" ? /\/video\/(\d+)$/.exec(good.url)?.[1] : undefined
  if (!good || (good.platform !== "xiaohongshu" && !douyinId)) return null
  try {
    const res = await fetch(douyinId ? `https://www.iesdouyin.com/share/video/${douyinId}/` : good.url, {
      headers: { "user-agent": PHONE, "accept-language": "zh-CN,zh;q=0.9" },
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    })
    const v = res.ok ? (douyinId ? readDouyinPage : readXhsPage)(await res.text()) : null
    if (v && (await opens(v.urls[0]!))) return v
    console.warn("[free link]", good.platform, v ? "영상 주소가 열리지 않음" : `페이지에 영상 없음 (${res.status})`)
  } catch (e) {
    console.warn("[free link]", good.platform, e instanceof Error ? e.message : e)
  }
  return null
}

const seen = new Map<string, { at: number; result: Promise<FreeLinkVideo | null> }>()

export async function freeLinkVideo(url: string): Promise<FreeLinkVideo | null> {
  const key = normalizeLink(url)?.url ?? url
  const old = seen.get(key)
  if (old && Date.now() - old.at < ((await old.result) ? 10 * 60_000 : 10_000)) return old.result
  if (seen.size > 300) seen.clear()
  const result = read(url)
  seen.set(key, { at: Date.now(), result })
  return result
}
