/** 장면별 효과음 표 — 미리보기·브라우저 녹화·서버 렌더가 같은 표를 씀 */

import { STORY_SHOPPING_SFX_CATALOG } from "../story-shopping-sfx-catalog.ts"
import { SFX_LEVELS } from "./sfx-levels.ts"

/** gain: 크기 배율, from·dur: 파일에서 쓸 구간(초) */
export type SfxCue = { src: string; at: number; gain: number; from: number; dur: number }

export const NO_SFX = "none"
/** 긴 효과음(배경음·효과음 모음)은 여기까지만 */
const MAX_SFX_SEC = 4
/** 이보다 짧은 장면 다음에는 자동 「휙」을 또 넣지 않음 (연달아 울려 정신없음) */
const MIN_WHOOSH_GAP_SEC = 1.4

const SRC = new Map(STORY_SHOPPING_SFX_CATALOG.map((s) => [s.id, s.src]))
export const isLibrarySfx = (id: unknown): id is string => typeof id === "string" && SRC.has(id)

/** 파일에서 쓸 구간 */
export function librarySfxClip(id: string): Omit<SfxCue, "at"> | null {
  const src = SRC.get(id)
  if (!src) return null
  const [start, end, gain] = SFX_LEVELS[id] ?? [0, MAX_SFX_SEC, 0.5]
  return { src, gain, from: start, dur: Math.min(MAX_SFX_SEC, Math.max(0.05, end - start)) }
}

/** 고른 효과음이 없으면 첫 장면 쿵, 장면이 바뀌기 0.2초 전 휙, 마지막 장면 딩 (maystudio motion.tsx 와 같은 배치·크기) */
export function travelSfxPlan(timeline: { scenes: Array<[number, number]> }, scenes: Array<{ sfx?: string }>): Array<SfxCue & { scene: number }> {
  const last = timeline.scenes.length - 1
  let lastWhoosh = 0
  const cues = timeline.scenes.map(([start], i): SfxCue[] => {
    const pick = scenes[i]?.sfx
    if (pick === NO_SFX) return []
    const own = pick ? librarySfxClip(pick) : null
    if (own) return [{ ...own, at: start }]
    if (i === 0) return [{ src: "/sfx/travel/sfx-impact.mp3", at: 0, gain: 0.55, from: 0, dur: MAX_SFX_SEC }]
    if (i === last) return [{ src: "/sfx/travel/sfx-ding.mp3", at: start, gain: 0.4, from: 0, dur: MAX_SFX_SEC }]
    if (start - lastWhoosh < MIN_WHOOSH_GAP_SEC) return []
    lastWhoosh = start
    return [{ src: "/sfx/travel/sfx-whoosh.mp3", at: Math.max(0, start - 0.2), gain: 0.35, from: 0, dur: MAX_SFX_SEC }]
  })
  return cues.flatMap((list, scene) => list.map((c) => ({ ...c, scene })))
}
