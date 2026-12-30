import { sabangVideoId } from "@/lib/sabang/host"
import { openTiktok } from "@/lib/sabang/tiktok"
import { fetchUpstreamVideo, unwrapProxyVideoUrl } from "@/lib/video-upstream-fetch"

/** 영상 원본 열기 (서버 전용). 사방이 찾은 틱톡은 이 PC 의 크롬으로, 나머지는 CDN 에서 바로 */
export function openVideo(url: string, init?: { range?: string; signal?: AbortSignal }): Promise<Response> {
  const id = sabangVideoId(unwrapProxyVideoUrl(url))
  return id ? openTiktok(id, init?.range, init?.signal) : fetchUpstreamVideo(url, init)
}
