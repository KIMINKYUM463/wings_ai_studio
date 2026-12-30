/** 피쉬 오디오(fish.audio) 목소리 찾기·읽기. 이 파일은 node:test 에서 바로 불러오므로 @/ import 를 쓰지 않는다. */

export const FISH_VOICE_PREFIX = "fish-"
export const FISH_KEY_STORAGE = "shotform_fish_api_key"
/** 무료 모델. 이 값을 빼거나 틀리게 보내면 피쉬 오디오가 유료(s3-pro)로 처리한다 */
export const FISH_FREE_MODEL = "s3-pro-free"
/** 무료 모델은 이 속도만 받음. 다른 값을 보내면 어떤 목소리든 400 으로 거절함 */
export const FISH_FREE_SPEED = 1
export const FISH_PAGE_SIZE = 24

export type FishVoice = { id: string; title: string; description: string; tags: string[]; licensed: boolean; sampleUrl: string }
export type FishQuery = { search?: string; korean?: boolean; gender?: "male" | "female" | ""; licensed?: boolean; page?: number }

export function fishListUrl({ search = "", korean = true, gender = "", licensed = false, page = 1 }: FishQuery): string {
  const q = new URLSearchParams({ page_size: String(FISH_PAGE_SIZE), page_number: String(page), sort_by: "task_count" })
  if (search.trim()) q.set("title", search.trim())
  if (korean) {
    q.set("language", "ko")
    // 이름까지 한국어인 것만: 언어만 걸면 다국어로 표시된 외국 목소리가 위를 차지함
    q.set("title_language", "ko")
  }
  if (gender) q.set("tag", gender)
  if (licensed) q.set("licensed", "true")
  return `https://api.fish.audio/model?${q}`
}

/** 목록 응답에서 바로 읽을 수 있는 목소리만 (학습 중·삭제 요청된 것은 뺌) */
export function parseFishVoices(raw: unknown): { voices: FishVoice[]; hasMore: boolean } {
  const o = (raw ?? {}) as { items?: unknown; has_more?: boolean }
  const items = Array.isArray(o.items) ? (o.items as Array<Record<string, unknown>>) : []
  const voices = items
    .filter((v) => v && typeof v._id === "string" && v.type === "tts" && v.state === "trained" && !v.dmca_taken_down)
    .map((v) => {
      const sample = Array.isArray(v.samples) ? (v.samples[0] as { audio?: unknown } | undefined)?.audio : ""
      return {
        id: v._id as string,
        title: String(v.title ?? "").trim() || "이름 없는 목소리",
        description: String(v.description ?? "").trim(),
        tags: Array.isArray(v.tags) ? v.tags.map(String) : [],
        licensed: v.licensed === true,
        sampleUrl: typeof sample === "string" && sample.startsWith("https://") ? sample : "",
      }
    })
  return { voices, hasMore: o.has_more === true }
}

/** 피쉬 오디오 응답 코드 → 사용자가 할 일. @param detail 피쉬 오디오가 적어 준 이유 */
export function fishErrorMessage(status: number, detail = ""): string {
  if (status === 401) return "피쉬 오디오 API 키가 맞지 않아요. fish.audio 에서 키를 다시 복사해 넣어 주세요."
  if (status === 402) return "피쉬 오디오가 잔액 부족으로 거절했어요. fish.audio 결제 화면에서 계정 상태를 확인해 주세요."
  if (status === 404 || /reference not found/i.test(detail)) return "이 목소리는 지금 쓸 수 없어요. 다른 목소리를 골라 주세요."
  if (status === 400) return `피쉬 오디오가 요청을 거절했어요.${detail ? ` (${detail.slice(0, 120)})` : ""}`
  if (status === 429) return "피쉬 오디오 무료 사용 한도에 걸렸어요. 잠시 뒤 다시 눌러 주세요."
  return `피쉬 오디오 음성을 만들지 못했어요 (${status}). 잠시 뒤 다시 눌러 주세요.`
}
