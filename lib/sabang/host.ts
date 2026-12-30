/**
 * 사방이 찾은 틱톡 영상의 주소. 재생 주소가 크롬 창의 쿠키에 묶여 있어 밖에서는 열리지 않으므로,
 * 실제로 없는 이 주소를 넘기고 /api/proxy-video 가 서버에서 대신 연다. (브라우저·서버 공용)
 */
const HOST = "tiktok.sabang.internal"

export const isSabangHost = (hostname: string): boolean => hostname === HOST
export const sabangVideoUrl = (id: string): string => `https://${HOST}/${id}.mp4`

export function sabangVideoId(url: string): string | null {
  try {
    const u = new URL(url)
    return isSabangHost(u.hostname) ? (/^\/(\d+)\.mp4$/.exec(u.pathname)?.[1] ?? null) : null
  } catch {
    return null
  }
}
