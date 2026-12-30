/** xhscdn·douyin 등 CDN 영상 upstream fetch (proxy-video와 동일 로직) */

import { isSabangHost } from "./sabang/host.ts"

const ALLOWED_HOST_SUFFIXES = [
  ".douyinvod.com",
  ".ixigua.com",
  ".snssdk.com",
  ".bytecdn.cn",
  ".zjcdn.com",
  ".douyinstatic.com",
  ".amemv.com",
  ".douyin.com",
  ".byteoversea.com",
  ".xhscdn.com",
  ".xhscdn.net",
  ".rednotecdn.com", // 샤오홍슈 새 CDN
  ".douyinpic.com",
  ".googlevideo.com",
  ".tiktokcdn.com",
  ".tiktokcdn-us.com",
  ".tiktokv.com",
  ".tiktokv.eu",
  ".muscdn.com",
]

export function isAllowedVideoHost(hostname: string): boolean {
  return ALLOWED_HOST_SUFFIXES.some((s) => hostname.endsWith(s)) || isSabangHost(hostname)
}

const OWN_HOSTS = ["wingsaistudio.com", "www.wingsaistudio.com", process.env.VERCEL_URL]

/** 윙스 서버가 받아 둔 유튜브 영상 (/api/wings-shopping-v2/youtube) */
function isOwnYoutubeFile(u: URL): boolean {
  if (!/^\/api\/wings-shopping-v2\/youtube\/[0-9a-f]{32}\.mp4$/.test(u.pathname)) return false
  return u.protocol === "https:" ? OWN_HOSTS.includes(u.host) : !process.env.VERCEL && u.hostname === "localhost"
}

/** 프록시로 열어도 되는 주소인지. 안 되면 까닭을 돌려준다 */
export function videoTargetError(target: URL): string | null {
  if (isOwnYoutubeFile(target)) return null
  if (target.protocol !== "https:") return "https URL만 허용합니다."
  return isAllowedVideoHost(target.hostname) ? null : `허용되지 않은 영상 호스트: ${target.hostname}`
}

export function upstreamReferer(hostname: string): string {
  if (hostname.endsWith(".xhscdn.com") || hostname.endsWith(".xhscdn.net") || hostname.endsWith(".rednotecdn.com")) {
    return "https://www.xiaohongshu.com/"
  }
  if (hostname.includes("googlevideo.com")) {
    return "https://www.youtube.com/"
  }
  if (hostname.includes("tiktokcdn") || hostname.includes("tiktokv") || hostname.includes("muscdn")) {
    return "https://www.tiktok.com/"
  }
  if (hostname.includes("douyin") || hostname.includes("ixigua") || hostname.includes("amemv")) {
    return "https://www.douyin.com/"
  }
  return "https://www.douyin.com/"
}

/** `/api/proxy-video?url=` 또는 직접 CDN URL → upstream https URL */
export function unwrapProxyVideoUrl(url: string): string {
  const u = url.trim()
  if (u.startsWith("/api/proxy-video?")) {
    const q = new URL(u, "http://local").searchParams.get("url")
    if (q) return q
  }
  return u
}

export async function fetchUpstreamVideo(
  url: string,
  init?: { range?: string; signal?: AbortSignal }
): Promise<Response> {
  const raw = unwrapProxyVideoUrl(url)
  let target: URL
  try {
    target = new URL(raw)
  } catch {
    throw new Error("잘못된 영상 URL입니다.")
  }
  const denied = videoTargetError(target)
  if (denied) throw new Error(denied)

  const hostname = target.hostname
  const referer = upstreamReferer(hostname)
  const baseHeaders: Record<string, string> = {
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
    Referer: referer,
    Accept: "*/*",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8,ko;q=0.7",
  }
  if (hostname.endsWith(".xhscdn.com") || hostname.endsWith(".xhscdn.net") || hostname.endsWith(".rednotecdn.com")) {
    baseHeaders.Origin = "https://www.xiaohongshu.com"
  }
  if (hostname.includes("googlevideo.com")) {
    baseHeaders.Origin = "https://www.youtube.com"
  }
  if (hostname.includes("tiktokcdn") || hostname.includes("tiktokv") || hostname.includes("muscdn")) {
    baseHeaders.Origin = "https://www.tiktok.com"
  }
  if (init?.range) baseHeaders.Range = init.range

  const timeoutMs = init?.range ? 45_000 : process.env.VERCEL ? 90_000 : 300_000
  const signal = init?.signal ?? AbortSignal.timeout(timeoutMs)

  const attempts: Record<string, string>[] = [baseHeaders]
  if (hostname.includes("douyin") || hostname.includes("amemv")) {
    attempts.push({
      ...baseHeaders,
      Referer: "https://www.douyin.com/",
      Origin: "https://www.douyin.com",
    })
  }

  let lastStatus = 0
  for (const headers of attempts) {
    const res = await fetch(target.toString(), { headers, cache: "no-store", signal })
    if (res.ok || res.status === 206) return res
    lastStatus = res.status
    if (res.status !== 403 && res.status !== 401) break
  }

  throw new Error(`영상 upstream fetch 실패 (${lastStatus || 0})`)
}
