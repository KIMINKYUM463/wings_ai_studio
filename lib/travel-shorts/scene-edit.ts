/** 완성 단계의 간단 편집 — 장면 순서·빼기·넣기·길이 (순수 함수) */

import type { TravelScene, TravelScriptVariant } from "@/lib/travel-shorts/types"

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
