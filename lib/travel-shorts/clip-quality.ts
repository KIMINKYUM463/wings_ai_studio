/** 사진을 움직이는 방식과 값. 값은 Replicate 공개 요금(초당 달러, 2026-12-30 확인) — 바뀌면 여기만 고침 */

export type ClipQuality = "save" | "save-hd" | "draft" | "standard" | "high"
export type ClipWay = "free" | ClipQuality

export const WON_PER_USD = 1450
/** AI 영상 한 장의 길이(초). 초마다 결제되므로 장면 길이만큼만 만듦 */
const CLIP_MIN_SEC = 3
const CLIP_MAX_SEC = 10
/** 대본이 없어 장면 길이를 모를 때. 장면보다 짧으면 끝에서 멈춰 보이므로 넉넉하게 */
export const CLIP_UNKNOWN_SEC = 5

/** @param voiced 목소리까지 만들어 길이가 정해졌는지. 아니면 말이 조금 길어질 것에 대비해 여유를 둠 */
export const clipSecondsFor = (sceneSec: number, voiced = true): number =>
  Math.min(CLIP_MAX_SEC, Math.max(CLIP_MIN_SEC, Math.ceil(sceneSec + (voiced ? -0.05 : 0.5))))

/** Replicate 에 보낼 모델과 설정 */
export const CLIP_MODELS: Record<ClipQuality, { model: string; resolution: "720p" | "1080p"; draft: boolean; usdPerSec: number }> = {
  save: { model: "prunaai/p-video", resolution: "720p", draft: true, usdPerSec: 0.005 },
  "save-hd": { model: "prunaai/p-video", resolution: "1080p", draft: true, usdPerSec: 0.01 },
  draft: { model: "prunaai/p-video-2", resolution: "720p", draft: true, usdPerSec: 0.015 },
  standard: { model: "prunaai/p-video-2", resolution: "720p", draft: false, usdPerSec: 0.025 },
  high: { model: "prunaai/p-video-2", resolution: "1080p", draft: false, usdPerSec: 0.05 },
}

export const CLIP_WAYS: Array<{ id: ClipWay; name: string; good: string }> = [
  { id: "free", name: "무료 효과", good: "추가 요금 없이 바로 쓸 수 있어요" },
  { id: "save", name: "절약", good: "AI 영상을 가장 저렴하게 만들 수 있어요" },
  { id: "save-hd", name: "선명 절약", good: "절약보다 화면이 또렷해요" },
  { id: "draft", name: "알뜰", good: "최신 AI를 저렴하게 이용할 수 있어요" },
  { id: "standard", name: "표준", good: "퀄리티가 좋고 움직임이 자연스러워요" },
  { id: "high", name: "고화질", good: "화면이 가장 또렷하고 선명해요" },
]

/** 모두 합쳐 몇 초짜리 영상의 값(원). 10원 아래는 반올림 */
export const clipWon = (way: ClipWay, seconds: number): number =>
  way === "free" ? 0 : Math.round((CLIP_MODELS[way].usdPerSec * seconds * WON_PER_USD) / 10) * 10

/** 고른 방식. 안 골랐으면 가장 싼 AI 영상 (비싼 방식은 직접 고를 때만) */
export const clipWayOf = (p: { clipWay?: ClipWay }): ClipWay => p.clipWay ?? "save"
