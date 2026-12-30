/** 브라우저 localStorage의 TikHub 키 (없으면 서버 TIKHUB_API_KEY 사용) */
export const TIKHUB_KEY_STORAGE = "shotform_tikhub_api_key"

export function shotformTikhubKey(): string | undefined {
  if (typeof window === "undefined") return undefined
  return localStorage.getItem(TIKHUB_KEY_STORAGE)?.trim() || undefined
}

/** 설정에 저장한 YouTube Data API 키 (무료 검색용) */
export function shotformYoutubeKey(): string | undefined {
  if (typeof window === "undefined") return undefined
  return localStorage.getItem("shotform_youtube_data_api_key")?.trim() || undefined
}
