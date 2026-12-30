/** 사진을 움직이는 방식과 값. 값은 Replicate 공개 요금(초당 달러, 2026-12-28 확인) — 바뀌면 여기만 고침 */

export type ClipQuality = "save" | "draft" | "standard" | "high"
export type ClipWay = "free" | ClipQuality

const WON_PER_USD = 1450
/** AI 영상 한 장의 가장 짧은 길이. 장면이 더 길면 그만큼 늘어남 */
export const CLIP_BASE_SEC = 5

/** Replicate 에 보낼 모델과 설정 */
export const CLIP_MODELS: Record<ClipQuality, { model: string; resolution: "720p" | "1080p"; draft: boolean; usdPerSec: number }> = {
  save: { model: "prunaai/p-video", resolution: "720p", draft: true, usdPerSec: 0.005 },
  draft: { model: "prunaai/p-video-2", resolution: "720p", draft: true, usdPerSec: 0.015 },
  standard: { model: "prunaai/p-video-2", resolution: "720p", draft: false, usdPerSec: 0.025 },
  high: { model: "prunaai/p-video-2", resolution: "1080p", draft: false, usdPerSec: 0.05 },
}

export const CLIP_WAYS: Array<{ id: ClipWay; name: string; good: string }> = [
  { id: "free", name: "무료 효과", good: "추가 요금 없이 바로 쓸 수 있어요" },
  { id: "save", name: "절약", good: "AI 영상을 가장 저렴하게 만들 수 있어요" },
  { id: "draft", name: "알뜰", good: "최신 AI를 저렴하게 이용할 수 있어요" },
  { id: "standard", name: "표준", good: "퀄리티가 좋고 움직임이 자연스러워요" },
  { id: "high", name: "고화질", good: "화면이 가장 또렷하고 선명해요" },
]

/** 5초짜리 여러 장의 값(원). 10원 아래는 반올림 */
export const clipWon = (way: ClipWay, count = 1): number =>
  way === "free" ? 0 : Math.round((CLIP_MODELS[way].usdPerSec * CLIP_BASE_SEC * count * WON_PER_USD) / 10) * 10

/** 고른 방식. 예전 프로젝트는 표준, 1080p 를 켜 뒀으면 고화질 */
export const clipWayOf = (p: { clipWay?: ClipWay; clip1080?: boolean }): ClipWay => p.clipWay ?? (p.clip1080 ? "high" : "standard")
