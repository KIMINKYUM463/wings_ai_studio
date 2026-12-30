// maystudio 8cb9f02 src/lib/server/shot-match.ts 에서 가져옴
// 대본을 쓴 뒤, 사진 "이름"이 아니라 사진을 "보고" 줄마다 맞는 사진을 다시 고르게 하는 프롬프트 + 그 답을 적용하는 순수 함수.
// 원본은 장면마다 컷 여러 장(assetId + extraAssetIds), 우리는 장면 1개 = 사진 1장(TravelScene.photoId).

import { photoLabel } from "../caption-marks.ts"
import type { TravelPhoto, TravelScene } from "../types.ts"

/** 원문 그대로. lines = `- id "<id>" (cuts N): 대본 줄`, names = `0=라벨, 1=라벨…`, cover = 고정 첫 사진 번호(-1 = AI가 고름) */
export const SHOT_MATCH_PROMPT = (lines: string, names: string, cover: number) => `You edit a short Korean travel reel. The photos are labelled "index N" (N = photo number).
Their listing names, which may be vague brand words, are: ${names}
Below are the script lines in order, each with how many photo cuts it needs ("cuts").
For every line pick exactly that many photo numbers whose CONTENT matches what the line says
(e.g. a line about an outdoor bath gets bath photos, a line about the room gets room photos, a line about
the exterior or location gets exterior/view photos). Trust what you see over the names.
${cover >= 0 ? `The first line's first photo is fixed: photo ${cover} (it is also the cover). Start that line's list with ${cover}.` : `The first line's first photo is the reel's cover: pick the photo that best SHOWS what the first line sells (e.g. "don't book two rooms" → the room/beds photo).`}
Never pick a photo where the stay's name, logo or sign text is readable, unless there is no other photo.
Use each photo at most once overall when there are enough photos; never the same photo twice in a row.
Different photos of the SAME spot (the same bath, pool, room or building from another angle or another time of day)
count as the same picture: never put two of them in one line or in lines next to each other — the viewer sees a repeat.
Prefer a different place for each cut (e.g. outdoor bath → indoor spa → room → breakfast).
Lines:
${lines}
Output JSON only: {"scenes":{"<id>":[photo numbers in order]}}`

/**
 * 우리 규칙 (원문 뒤에 붙임): 맞는 사진이 없는 문장은 배정된 사진 얘기로 고쳐 씀.
 * 대본은 숙소 정보(피트니스·조식 등)로 쓰여서 사진에 없는 시설을 말할 때가 있음 → 고르기만으로는 못 맞춤
 */
export const SHOT_LINE_RULES = `
Every photo is used exactly once when the number of lines equals the number of photos, so plan the whole reel before you answer:
1. "photos": write what each photo really shows in a few Korean words (야외 수영장 / 실내 온탕 / 로비 / 객실 창가 ...).
2. Give photos first to the lines that name a concrete place or thing (수영장, 사우나, 객실, 바다, 카페, 조식 ...). General lines (hook, price, "푹 쉬기 좋아요") take the photos that are left.
3. Then read every line against its own photo. If the line names a place, facility or thing that its photo does not show, the viewer feels the mistake: rewrite that line in "fixes" so it talks about what that photo shows. Example: line "피트니스까지 챙기면" on a lobby photo → "넓은 로비부터 시원해서".
4. The reel runs from day to night. Except for the first line, give photos marked (노을) or (밤) to the later lines and daytime photos to the earlier ones, as long as each photo still fits its line.
5. Popular hotel reels never show two similar shots in a row. When several photos fit equally well, put a clearly different one next: outside then inside, a wide view then a close one, water then room then food.
Rewriting rules: natural spoken Korean in the same 해요체 tone, about the same length (never more than 5 characters longer), no line breaks. One sentence often runs over two or three lines, so all lines read in order must still be correct, flowing Korean; rewrite a neighbouring line too when the grammar needs it. Say only what is visible in the photo, invent nothing, no place names, no brand names. Do not repeat a word that another line already sells. Keep the hook idea of the first line and the closing call of the last line. Leave every line that already fits, or names nothing specific, out of "fixes".
Output JSON only: {"photos":{"0":"..."},"scenes":{"<id>":[photo number]},"fixes":{"<id>":"rewritten line"}}`

/** AI JSON → 고친 문장 (장면 번호 → 글). 빈 글·모르는 번호·너무 긴 글은 버리고 원래 문장을 씀 */
export function parseLineFixes(raw: unknown, lines: string[]): Record<string, string> {
  const fixes = (raw as { fixes?: unknown } | null)?.fixes
  if (!fixes || typeof fixes !== "object" || Array.isArray(fixes)) return {}
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(fixes as Record<string, unknown>)) {
    const before = lines[Number(k) - 1]
    const after = typeof v === "string" ? v.replace(/\s+/g, " ").trim() : ""
    if (before && after && after.length <= before.length + 12) out[k] = after
  }
  return out
}

/** 원본 Scene 중 applyPicks 가 쓰는 부분 */
export type PickScene = { id: string; assetId: string; extraAssetIds: string[] }

/**
 * 원본 applyPicks 그대로: Applies the AI's picks: keeps each scene's cut count, drops unknown numbers, avoids back-to-back repeats,
 * and fills any gap from the scene's previous photos. Pure, so it is tested without the AI.
 */
export function applyPicks<S extends PickScene>(scenes: S[], picks: Record<string, number[]>, photoIds: string[], freeCover = false): S[] {
  return scenes.map((scene, index) => {
    const want = 1 + scene.extraAssetIds.length
    // The opening photo is the cover; it never moves.
    const chosen: string[] = index === 0 && scene.assetId && !freeCover ? [scene.assetId] : []
    for (const n of picks[scene.id] ?? []) {
      const id = photoIds[n]
      if (id && chosen[chosen.length - 1] !== id && chosen.length < want) chosen.push(id)
    }
    for (const id of [scene.assetId, ...scene.extraAssetIds]) {
      if (chosen.length >= want) break
      if (id && chosen[chosen.length - 1] !== id && !chosen.includes(id)) chosen.push(id)
    }
    if (!chosen.length) return scene
    const [assetId, ...extraAssetIds] = chosen
    return { ...scene, assetId: assetId!, extraAssetIds }
  })
}

/** 우리 장면의 id = 1부터 장면 번호 (원본은 scene.id) */
const sceneKey = (i: number) => String(i + 1)

/** 프롬프트 재료. 사진 번호 = photos 배열 위치(0부터). 우리 장면은 늘 1컷 */
export function shotMatchInputs(scenes: Pick<TravelScene, "line">[], photos: Pick<TravelPhoto, "id" | "note" | "role" | "time">[]) {
  return {
    lines: scenes.map((s, i) => `- id "${sceneKey(i)}" (cuts 1): ${s.line.replace(/\s+/g, " ")}`).join("\n"),
    names: photos.map((p, i) => `${i}=${photoLabel(p) || p.role || "?"}`).join(", "),
    photoIds: photos.map((p) => p.id),
  }
}

/**
 * 우리 장면(1장면 1사진)에 AI 답 적용. applyPicks 위에, 장면이 1컷이라 원본에 없던 장면 사이 규칙을 더함:
 * 앞 장면과 같은 사진 금지, 이미 쓴 사진은 되도록 안 씀(후보: AI 고른 것 → 원래 사진 → 안 쓴 사진 순).
 * motion 은 그대로 둔다 — 사진이 바뀌면 호출 쪽에서 motionsForPhotos 로 다시 매긴다.
 */
export function applyTravelPicks(
  scenes: TravelScene[],
  picks: Record<string, number[]>,
  photoIds: string[],
  freeCover = false
): TravelScene[] {
  const picked = applyPicks(
    scenes.map((s, i) => ({ id: sceneKey(i), assetId: s.photoId, extraAssetIds: [] })),
    picks,
    photoIds,
    freeCover
  )
  const used = new Set<string>()
  return scenes.map((scene, i) => {
    const prev = i > 0 ? [...used].pop() : undefined
    const candidates = [picked[i]!.assetId, scene.photoId, ...photoIds]
    const id = candidates.find((c) => c && !used.has(c)) ?? candidates.find((c) => c && c !== prev) ?? scene.photoId
    used.add(id)
    return id === scene.photoId ? scene : { ...scene, photoId: id }
  })
}

/** AI JSON → picks (원본 zod: scenes 는 { id: 0 이상 정수[] }). 틀린 형식은 빈 객체 */
export function parseShotPicks(raw: unknown): Record<string, number[]> {
  const scenes = (raw as { scenes?: unknown } | null)?.scenes
  if (!scenes || typeof scenes !== "object" || Array.isArray(scenes)) return {}
  const out: Record<string, number[]> = {}
  for (const [k, v] of Object.entries(scenes as Record<string, unknown>)) {
    if (Array.isArray(v)) out[k] = v.filter((n): n is number => Number.isInteger(n) && (n as number) >= 0)
  }
  return out
}
