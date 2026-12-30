// 사방의 더우인·샤오홍슈: EveryInfra 에 묻는다 (유료, 서버 전용). EVERYINFRA_API_KEY 가 있을 때만 켜진다.
import { SabangError, type SabangVideo } from "./types.ts"

export type CnPlatform = "douyin" | "xiaohongshu"
const LABEL = { douyin: "더우인", xiaohongshu: "샤오홍슈" }
const key = () => process.env.EVERYINFRA_API_KEY?.trim() ?? ""
export const everyinfraOn = (): boolean => Boolean(key())

type Row = Record<string, unknown>

async function ask(platform: CnPlatform, action: "search" | "video", params: Record<string, string>): Promise<unknown> {
  const res = await fetch("https://api.everyinfra.com/api/v1/social", {
    method: "POST",
    headers: { authorization: `Bearer ${key()}`, "content-type": "application/json" },
    body: JSON.stringify({ platform, action, params }),
    signal: AbortSignal.timeout(45_000),
    cache: "no-store",
  })
  const body = (await res.json().catch(() => null)) as { results?: unknown; error?: { message?: string } } | null
  if (res.ok) return body?.results
  console.error("[sabang everyinfra]", res.status, body?.error?.message)
  throw new SabangError(
    `${LABEL[platform]}: ` +
      (res.status === 401 ? "EveryInfra 키가 맞지 않습니다"
        : res.status === 402 ? "EveryInfra 잔액이 없습니다. 충전이 필요합니다"
          : `EveryInfra 가 답하지 못했습니다 (${res.status}). 잠시 뒤 다시 시도하세요`)
  )
}

const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined)
const link = (v: unknown) => (typeof v === "string" && /^https?:\/\//.test(v) ? v.replace(/^http:/, "https:") : undefined)
const links = (list: unknown[]) => [...new Set(list.map(link).filter((u): u is string => Boolean(u)))]

/** H.265 는 브라우저·편집에서 검게 나와 뺀다 */
const videoUrls = (r: Row) =>
  links([r.video_url, ...(Array.isArray(r.video_bitrates) ? (r.video_bitrates as Row[]) : []).filter((b) => !b?.is_h265).map((b) => b?.url)])

export async function searchCn(platform: CnPlatform, keyword: string): Promise<SabangVideo[]> {
  const rows = await ask(platform, "search", { keyword })
  return (Array.isArray(rows) ? (rows as Row[]) : []).flatMap((r) => {
    const id = String(r?.id ?? "")
    const isDouyin = platform === "douyin"
    if (isDouyin ? !/^\d+$/.test(id) || r.media_type !== "video" : !/^[0-9a-f]{16,}$/i.test(id) || !(r.is_video || r.video_url) || !link(r.url)) return []
    return [{
      id,
      url: isDouyin ? `https://www.douyin.com/video/${id}` : link(r.url)!,
      title: text(r.title) ?? text(r.text) ?? "",
      author: text(r.author_name),
      thumbnail: link(r.cover_image_url) ?? link(r.image_url),
      duration: Math.round(Number(r.duration_seconds ?? r.duration_sec) || 0) || undefined,
      directUrls: videoUrls(r),
    }]
  })
}

export async function resolveCn(platform: CnPlatform, url: string): Promise<string[]> {
  const r = await ask(platform, "video", { url })
  return typeof r === "object" && r ? videoUrls(r as Row) : []
}
