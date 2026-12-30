/** 완성 단계의 간단 편집 — 장면 순서·빼기·넣기·길이 (순수 함수) */

import { endsSentence } from "./caption-sync.ts"
import { lineJoiner } from "./langs.ts"
import { TRAVEL_NO_VOICE, travelScriptKey, type TravelAudio, type TravelPhoto, type TravelProject, type TravelScene, type TravelScriptVariant } from "./types.ts"

type Variant = TravelScriptVariant

/** 새 장면의 카메라. 전부 확대로 넣으면 같은 효과가 이어져 지루함 */
const NEW_MOTIONS: TravelScene["motion"][] = ["push-in", "pan-left", "pull-out", "pan-right", "rise"]
const nextMotion = (scenes: TravelScene[]) => NEW_MOTIONS[(NEW_MOTIONS.indexOf(scenes[scenes.length - 1]?.motion ?? "rise") + 1) % NEW_MOTIONS.length]!

/** 고른 사진의 장면에 무료 카메라 효과를 넣음. 사용자가 고른 효과(wanted)가 있으면 그대로, 없으면 앞뒤와 겹치지 않게 */
export function freeMotions(v: Variant, photoIds: Set<string>, wanted?: Map<string, TravelScene["motion"] | undefined>): Variant {
  const scenes = v.scenes.map((s) => ({ ...s, motion: (photoIds.has(s.photoId) && wanted?.get(s.photoId)) || s.motion }))
  scenes.forEach((s, i) => {
    if (!photoIds.has(s.photoId) || wanted?.get(s.photoId)) return
    const near = [scenes[i - 1]?.motion, scenes[i + 1]?.motion]
    const from = (NEW_MOTIONS.indexOf(near[0] ?? "rise") + 1) % NEW_MOTIONS.length
    const motion = NEW_MOTIONS.map((_, k) => NEW_MOTIONS[(from + k) % NEW_MOTIONS.length]!).find((m) => !near.includes(m))!
    scenes[i] = { ...s, motion }
  })
  return { ...v, scenes }
}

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
  v.scenes.some((s) => s.photoId === photoId) ? v : { ...v, scenes: [...v.scenes, { photoId, line: "", motion: nextMotion(v.scenes) }] }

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
  const scenes = v.scenes.filter((s) => has.has(s.photoId))
  for (const p of after) if (!had.has(p.id)) scenes.push({ photoId: p.id, line: "", motion: nextMotion(scenes) })
  return { ...v, scenes }
}

/** 사진 한 장을 다른 자리로 옮김 (사이의 사진은 한 칸씩 밀림) */
export function movePhotoTo<T>(photos: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= photos.length || to >= photos.length) return photos
  const out = [...photos]
  out.splice(to, 0, ...out.splice(from, 1))
  return out
}

/**
 * 옮긴 사진의 장면을 문장·길이·효과음까지 통째로 새 이웃 옆으로 옮김.
 * @param after 옮긴 뒤의 사진 순서. @param later 뒤쪽으로 옮겼는지
 */
export function movePhotoScene(v: Variant, after: Array<{ id: string }>, id: string, later: boolean): Variant {
  const moved = v.scenes.filter((s) => s.photoId === id)
  if (!moved.length) return v
  const rest = v.scenes.filter((s) => s.photoId !== id)
  const at = after.findIndex((p) => p.id === id)
  const spots = (later ? after.slice(0, at).reverse() : after.slice(at + 1)).map((p) =>
    later ? rest.map((s) => s.photoId).lastIndexOf(p.id) : rest.findIndex((s) => s.photoId === p.id)
  )
  const spot = spots.find((i) => i >= 0)
  const scenes = [...rest]
  scenes.splice(spot === undefined ? (later ? 0 : rest.length) : later ? spot + 1 : spot, 0, ...moved)
  // 새로 이웃이 된 장면끼리 카메라 효과가 같으면 하나를 바꿈
  const wasNext = new Set(v.scenes.slice(1).map((s, i) => `${v.scenes[i]!.photoId}>${s.photoId}`))
  return scenes.slice(1).reduce((now: Variant, s, i) => {
    const before = now.scenes[i]!
    return before.motion === s.motion && !wasNext.has(`${before.photoId}>${s.photoId}`) ? freeMotions(now, new Set([s.photoId])) : now
  }, { ...v, scenes })
}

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
const CALM_SCENE_SEC = 2.8
/** 이보다 짧은 장면은 평균과 상관없이 합침 */
const TINY_SCENE_SEC = 1.3
/** 영상으로 만든 사진은 움직임이 보이게 이만큼은 보여 줌 */
const CLIP_SCENE_SEC = 3

export const clipIds = (photos: TravelPhoto[]) => new Set(photos.filter((p) => p.video).map((p) => p.id))

/**
 * 사진이 빨리 넘어가는 영상에서 짧은 이웃 장면을 합침: 말은 그대로 이어지고 사진만 더 오래 보여 준 쪽이 남음.
 * 같은 문장끼리 먼저 합치고, 길이를 직접 고른 장면은 건드리지 않음. 영상으로 만든 사진은 합칠 때 늘 남김
 */
export function calmScenes(v: Variant, audio: TravelAudio, clips: Set<string> = new Set()): { variant: Variant; audio: TravelAudio } {
  if (audio.sceneTimes.length !== v.scenes.length) return { variant: v, audio }
  const items = v.scenes.map((scene, i) => ({ scene, start: audio.sceneTimes[i]![0], end: audio.sceneTimes[i]![1], cues: audio.cues?.[i] ?? [] }))
  const len = (i: number) => items[i]!.end - items[i]!.start
  const goal = Math.max(1, Math.floor(audio.durationSec / CALM_SCENE_SEC))
  /** i 와 다음 장면을 합쳤을 때 길이. 문장이 끝난 자리면 다른 이야기라 뒤로 미룸 */
  const isClip = (i: number) => clips.has(items[i]!.scene.photoId)
  const tooShort = (i: number) => len(i) < (isClip(i) ? CLIP_SCENE_SEC : TINY_SCENE_SEC)
  const cost = (i: number) =>
    items[i]!.scene.sec || items[i + 1]!.scene.sec || (isClip(i + 1) && (i === 0 || isClip(i))) ? Infinity : len(i) + len(i + 1) + (endsSentence(items[i]!.scene.line) ? 1.5 : 0)
  for (;;) {
    const pairs = items.slice(1).map((_, i) => i).filter((i) => cost(i) < Infinity && (items.length > goal || tooShort(i) || tooShort(i + 1)))
    if (!pairs.length) break
    const at = pairs.reduce((x, y) => (cost(y) < cost(x) ? y : x))
    const [a, b] = [items[at]!, items[at + 1]!]
    const lines = [a.scene.line.trim(), b.scene.line.trim()].filter(Boolean)
    // 첫 사진은 시선을 잡으려고 고른 컷이라 항상 남김
    const keep = at === 0 || isClip(at) || (!isClip(at + 1) && len(at) >= len(at + 1)) ? a.scene : b.scene
    const badge = keep.badge ?? a.scene.badge ?? b.scene.badge
    items.splice(at, 2, { scene: { ...keep, ...(badge ? { badge } : {}), line: lines.join(/[가-힣]$/.test(lines[0] ?? "") && endsSentence(lines[0]!) ? "\n" : lineJoiner(lines.join(""))) }, start: a.start, end: b.end, cues: [...a.cues, ...b.cues.map((c) => ({ ...c, at: c.at + b.start - a.start }))] })
  }
  const variant = { ...v, scenes: items.map((x) => x.scene) }
  return { variant, audio: { ...audio, sceneTimes: items.map((x) => [x.start, x.end]), ...(audio.cues ? { cues: items.map((x) => x.cues) } : {}), scriptKey: travelScriptKey(variant) } }
}

/**
 * 목소리를 만들기 전에 짧은 장면을 미리 합침 (말하는 속도 어림). 장면 하나 = 목소리 하나라야 사진과 자막이 정확히 맞음
 */
export function calmScript(v: Variant, photos: TravelPhoto[] = []): Variant {
  let t = 0
  const sceneTimes = v.scenes.map((s): [number, number] => {
    const from = t
    t += s.sec ?? Math.max(0.6, s.line.replace(/\s/g, "").length / 6.8)
    return [from, t]
  })
  return calmScenes(v, { blob: new Blob(), durationSec: t, sceneTimes, scriptKey: "" }, clipIds(photos)).variant
}

/** 새로 만든 목소리를 프로젝트에 넣으면서 짧은 장면을 합침 (그 사이 대본이 바뀌었으면 소리만 넣음) */
export function withCalmAudio(p: TravelProject, audio: TravelAudio): TravelProject {
  const at = p.variants[p.selectedVariant] ? p.selectedVariant : 0
  const now = p.variants[at]
  if (!now || p.voice.voiceId === TRAVEL_NO_VOICE || audio.scriptKey !== travelScriptKey(now)) return { ...p, audio }
  const calm = calmScenes(now, audio, clipIds(p.photos))
  return { ...p, audio: calm.audio, variants: p.variants.map((v, i) => (i === at ? calm.variant : v)), photos: sortPhotosByScenes(p.photos, calm.variant.scenes) }
}

/** 사진 하나만 고침. 안 쓴 사진으로 빠졌어도 찾음 */
export function patchTravelPhoto(project: TravelProject, photoId: string, patch: Partial<TravelPhoto>): TravelProject {
  const fix = (p: TravelPhoto) => (p.id === photoId ? { ...p, ...patch } : p)
  return { ...project, photos: project.photos.map(fix), sparePhotos: project.sparePhotos?.map(fix) }
}

/** 시간이 걸린 작업이 돌려준 사진에, 그동안 만들어진 영상을 그대로 남김 */
export function keepClips(next: TravelPhoto[], now: TravelPhoto[]): TravelPhoto[] {
  return next.map((p) => {
    const cur = now.find((x) => x.id === p.id)
    if (!cur) return p
    // 그동안 새로 그린 그림으로 바꿨으면 옛 사진으로 잡은 자리 대신 지금 것을 씀
    const swapped =
      cur.blob === p.blob
        ? { sharp: cur.sharp ?? p.sharp }
        : { blob: cur.blob, focusX: cur.focusX, focusY: cur.focusY, focusByUser: cur.focusByUser, sharp: cur.sharp, depth: cur.depth, water: cur.water }
    return { ...p, ...swapped, video: cur.video, heldVideo: cur.heldVideo, clipVersion: cur.clipVersion, review: cur.review, clipNote: cur.clipNote, redrawId: cur.redrawId, original: cur.original, heldRedraw: cur.heldRedraw, redrawNote: cur.redrawNote, keepOriginal: cur.keepOriginal }
  })
}

/** AI 가 만든 영상인지. 직접 올린 영상은 되돌릴 사진이 없음 */
export const isAiClip = (p: TravelPhoto) => Boolean(p.video && p.clipVersion)
