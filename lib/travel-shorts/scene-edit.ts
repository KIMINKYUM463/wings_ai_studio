/** 완성 단계의 간단 편집 — 장면 순서·빼기·넣기·길이 (순수 함수) */

import { lineJoiner } from "./langs.ts"
import { TRAVEL_NO_VOICE, travelScriptKey, type TravelAudio, type TravelPhoto, type TravelProject, type TravelScene, type TravelScriptVariant } from "./types.ts"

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
    items[i]!.scene.sec || items[i + 1]!.scene.sec || (isClip(i + 1) && (i === 0 || isClip(i))) ? Infinity : len(i) + len(i + 1) + (/[.?!…~。！？]\s*$/.test(items[i]!.scene.line) ? 1.5 : 0)
  for (;;) {
    const pairs = items.slice(1).map((_, i) => i).filter((i) => cost(i) < Infinity && (items.length > goal || tooShort(i) || tooShort(i + 1)))
    if (!pairs.length) break
    const at = pairs.reduce((x, y) => (cost(y) < cost(x) ? y : x))
    const [a, b] = [items[at]!, items[at + 1]!]
    const lines = [a.scene.line.trim(), b.scene.line.trim()].filter(Boolean)
    // 첫 사진은 시선을 잡으려고 고른 컷이라 항상 남김
    const keep = at === 0 || isClip(at) || (!isClip(at + 1) && len(at) >= len(at + 1)) ? a.scene : b.scene
    const badge = keep.badge ?? a.scene.badge ?? b.scene.badge
    items.splice(at, 2, { scene: { ...keep, ...(badge ? { badge } : {}), line: lines.join(lineJoiner(lines.join(""))) }, start: a.start, end: b.end, cues: [...a.cues, ...b.cues.map((c) => ({ ...c, at: c.at + b.start - a.start }))] })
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
        ? {}
        : { blob: cur.blob, focusX: cur.focusX, focusY: cur.focusY, focusByUser: cur.focusByUser, depth: cur.depth, water: cur.water }
    return { ...p, ...swapped, video: cur.video, clipVersion: cur.clipVersion, review: cur.review, clipNote: cur.clipNote, ownClip: cur.ownClip, redrawId: cur.redrawId, original: cur.original }
  })
}

/**
 * 이 자리의 화면만 사용자 영상으로 바꿈. id 가 그대로라 순서·대본·음성은 안 바뀜.
 * 원래 사진은 blob 에 남겨 되돌릴 수 있고, 처음부터 영상이던 자리는 남길 사진이 없어 첫 화면(poster)도 바꿈
 */
export function ownClipPatch(photo: TravelPhoto, video: Blob, poster: Blob, clipNote?: string): Partial<TravelPhoto> {
  const hasPhoto = !photo.video || isAiClip(photo) || photo.ownClip
  return {
    video,
    clipVersion: undefined,
    review: undefined,
    clipNote,
    ...(hasPhoto ? { ownClip: true } : { blob: poster, note: undefined, depth: undefined, water: undefined }),
  }
}

/** 영상을 빼고 원래 사진으로 */
export const PHOTO_ONLY: Partial<TravelPhoto> = { video: undefined, clipVersion: undefined, review: undefined, clipNote: undefined, ownClip: undefined }

/** AI 가 만든 영상인지. 처음부터 영상으로 올린 것은 되돌릴 사진이 없음 */
export const isAiClip = (p: TravelPhoto) => Boolean(p.video && p.clipVersion)
