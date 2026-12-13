/** 완성 단계의 간단 편집 — 장면 순서·빼기·넣기·길이 (순수 함수) */

import { lineJoiner } from "./langs.ts"
import { TRAVEL_NO_VOICE, travelScriptKey, type TravelAudio, type TravelProject, type TravelScene, type TravelScriptVariant } from "./types.ts"

type Variant = TravelScriptVariant

export function moveScene(v: Variant, index: number, dir: -1 | 1): Variant {
  const to = index + dir
  if (index < 0 || to < 0 || index >= v.scenes.length || to >= v.scenes.length) return v
  const scenes = [...v.scenes]
  ;[scenes[index], scenes[to]] = [scenes[to]!, scenes[index]!]
  return { ...v, scenes }
}

/** 마지막 한 장면은 못 뺌 */
export const removeScene = (v: Variant, index: number): Variant =>
  v.scenes.length < 2 ? v : { ...v, scenes: v.scenes.filter((_, i) => i !== index) }

export const addScene = (v: Variant, photoId: string): Variant =>
  v.scenes.some((s) => s.photoId === photoId) ? v : { ...v, scenes: [...v.scenes, { photoId, line: "", motion: "push-in" }] }

export const patchScene = (v: Variant, index: number, patch: Partial<TravelScene>): Variant => ({
  ...v,
  scenes: v.scenes.map((s, i) => (i === index ? { ...s, ...patch } : s)),
})

/**
 * 사진 단계에서 사진이 바뀐 뒤 장면 맞추기: 뺀 사진의 장면은 빼고 새 사진은 맨 뒤에.
 * 장면 순서는 그대로 — 사진 순서를 따라 옮기면 여러 장면에 걸친 문장이 뒤섞임
 */
export function alignScenesToPhotos(v: Variant, before: Array<{ id: string }>, after: Array<{ id: string }>): Variant {
  const had = new Set(before.map((p) => p.id))
  const has = new Set(after.map((p) => p.id))
  const added = after.filter((p) => !had.has(p.id)).map((p): TravelScene => ({ photoId: p.id, line: "", motion: "push-in" }))
  return { ...v, scenes: [...v.scenes.filter((s) => has.has(s.photoId)), ...added] }
}

/** 사진 두 장의 자리를 바꿈 — 문장 순서는 그대로, 그림만 서로 바뀜 */
export const swapScenePhotos = (v: Variant, a: string, b: string): Variant => ({
  ...v,
  scenes: v.scenes.map((s) => (s.photoId === a ? { ...s, photoId: b } : s.photoId === b ? { ...s, photoId: a } : s)),
})

/** 되돌리기 — 순서·길이·움직임만 예전으로, 그 사이 고친 자막은 지금 것을 지킴 */
export const restoreScenes = (now: Variant, before: Variant): Variant => ({
  ...before,
  headline: now.headline,
  scenes: before.scenes.map((s) => ({ ...s, line: now.scenes.find((c) => c.photoId === s.photoId)?.line ?? s.line })),
})

/** 장면 순서대로 사진을 정렬 (안 쓰는 사진은 뒤로) — 사진 단계로 돌아가도 순서가 이어지게 */
export function sortPhotosByScenes<T extends { id: string }>(photos: T[], scenes: TravelScene[]): T[] {
  const at = new Map(scenes.map((s, i) => [s.photoId, i]))
  return [...photos].sort((a, b) => (at.get(a.id) ?? 1e9) - (at.get(b.id) ?? 1e9))
}

/** 사진 한 장을 평균 이만큼은 보여 줌 — 더 짧으면 정신없이 넘어가고 카메라 움직임도 안 보임 */
const CALM_SCENE_SEC = 2.2
/** 이보다 짧은 장면은 평균과 상관없이 합침 */
const TINY_SCENE_SEC = 1.3

/**
 * 사진이 빨리 넘어가는 영상에서 짧은 이웃 장면을 합침: 말은 그대로 이어지고 사진만 더 오래 보여 준 쪽이 남음.
 * 같은 문장끼리 먼저 합치고, 길이를 직접 고른 장면은 건드리지 않음
 */
export function calmScenes(v: Variant, audio: TravelAudio): { variant: Variant; audio: TravelAudio } {
  if (audio.sceneTimes.length !== v.scenes.length) return { variant: v, audio }
  const items = v.scenes.map((scene, i) => ({ scene, start: audio.sceneTimes[i]![0], end: audio.sceneTimes[i]![1] }))
  const len = (i: number) => items[i]!.end - items[i]!.start
  const goal = Math.max(1, Math.floor(audio.durationSec / CALM_SCENE_SEC))
  /** i 와 다음 장면을 합쳤을 때 길이. 문장이 끝난 자리면 다른 이야기라 뒤로 미룸 */
  const cost = (i: number) =>
    items[i]!.scene.sec || items[i + 1]!.scene.sec ? Infinity : len(i) + len(i + 1) + (/[.?!…~。！？]\s*$/.test(items[i]!.scene.line) ? 1.5 : 0)
  for (;;) {
    const pairs = items.slice(1).map((_, i) => i).filter((i) => cost(i) < Infinity && (items.length > goal || Math.min(len(i), len(i + 1)) < TINY_SCENE_SEC))
    if (!pairs.length) break
    const at = pairs.reduce((x, y) => (cost(y) < cost(x) ? y : x))
    const [a, b] = [items[at]!, items[at + 1]!]
    const lines = [a.scene.line.trim(), b.scene.line.trim()].filter(Boolean)
    // 첫 사진은 시선을 잡으려고 고른 컷이라 항상 남김
    const keep = at === 0 || len(at) >= len(at + 1) ? a.scene : b.scene
    const badge = keep.badge ?? a.scene.badge ?? b.scene.badge
    items.splice(at, 2, { scene: { ...keep, ...(badge ? { badge } : {}), line: lines.join(lineJoiner(lines.join(""))) }, start: a.start, end: b.end })
  }
  const variant = { ...v, scenes: items.map((x) => x.scene) }
  return { variant, audio: { ...audio, sceneTimes: items.map((x) => [x.start, x.end]), scriptKey: travelScriptKey(variant) } }
}

/** 새로 만든 목소리를 프로젝트에 넣으면서 짧은 장면을 합침 (그 사이 대본이 바뀌었으면 소리만 넣음) */
export function withCalmAudio(p: TravelProject, audio: TravelAudio): TravelProject {
  const at = p.variants[p.selectedVariant] ? p.selectedVariant : 0
  const now = p.variants[at]
  if (!now || p.voice.voiceId === TRAVEL_NO_VOICE || audio.scriptKey !== travelScriptKey(now)) return { ...p, audio }
  const calm = calmScenes(now, audio)
  return { ...p, audio: calm.audio, variants: p.variants.map((v, i) => (i === at ? calm.variant : v)), photos: sortPhotosByScenes(p.photos, calm.variant.scenes) }
}
