/** AI 영상이 어색하지 않은지 보는 검사. 통과 못 하면 숏폼에 넣지 않고 따로 둠 (순수 함수) */

export const CLIP_CHECK_FRAMES = 8
export const CLIP_UNCHECKED = "자동 검사를 못 했어요. 직접 보고 정해 주세요."

/** 첫 그림 = 원본 사진, 나머지 = 영상에서 시간 순서로 뽑은 장면 */
export const CLIP_CHECK_PROMPT = `You are a strict quality inspector for hotel marketing videos. Image 1 is the original photo. The video is a vertical shot that travels across this photo (sideways, forward, back or rising), so each frame shows only a part of it. Images 2 to ${CLIP_CHECK_FRAMES + 1} are frames of an AI video made from it, in time order.
Viewers must never notice that it is AI. Compare every frame with the photo and with the frame before it.
First take the last three frames and look at every building, sign, tree and piece of furniture in them. Find each one in Image 1. A real guest would compare the place with this video, so a building with a different facade, windows or balconies, a sign with wrong or garbled letters, or trees and furniture that are not in Image 1 are lies about the hotel.
Fail the clip if you see ANY of these:
- a building, sign, tree or piece of furniture that is not in Image 1 or looks different from it
- anything that enters, sweeps through or covers part of the picture and is not there in Image 1, even in a single frame
- a person's face, hands, body, hair or clothes changing, melting, duplicating or looking unnatural; a person appearing or vanishing
- the scene turning into another place, a cut, or a sudden jump in layout, light or colour
- buildings, walls, windows, furniture, pools or signs bending, melting, changing shape or count, appearing or vanishing
- water, steam, fire, plants or fabric moving in a way that is physically impossible
- text, logos, strange particles, heavy blur or flicker
Parts of the photo coming into or leaving view because the camera travels are fine. Water, waves, foam, steam, flames, leaves, clouds and light may move and grow stronger where Image 1 already has them. Cloth, canopies, curtains, flags and every other solid thing may only move a little in place: fail the clip if one gets clearly bigger, spreads, or covers something it did not cover in Image 1. Little or no movement is never a reason to fail. If you are not sure, fail it.
Output JSON only: {"seen": "for each main building and sign in the last frames: same as Image 1, or what is different (English, short)", "ok": true or false, "why": "fail 이유를 한국어로 25자 안에. 통과면 빈 문자열"}`

/**
 * 두 번째 검사: 위 검사와 따로, 다른 AI 가 '원본에 없는 것'만 찾아 적음 (교차 검증).
 * 위 검사만으로는 야경을 가로지르는 주황색 천을 통과시킨 일이 있음 (12-30)
 */
export const CLIP_NEW_THINGS_PROMPT = `Image 1 is a real photo of a hotel. Images 2 to ${CLIP_CHECK_FRAMES + 1} are frames, in time order, of a video made from a vertical part of that photo.
Look at the frames one by one. In each frame find every large shape, object and patch of colour, and look for the same thing at the matching place in Image 1.
"added": list each thing that is visible in a frame but not in Image 1, or that covers a clearly larger area than in Image 1 (cloth, objects, people, animals, buildings, plants, text, smoke without a source, coloured shapes). Name the frame number.
Do not list: parts of Image 1 that are cut off or seen closer because the camera moves; ripples, waves, foam, splashes, steam, flames, light, reflections, shadows, leaves or clouds that belong to water, fire, lamps, plants or sky already in Image 1; softer or sharper detail.
Output JSON only: {"added":[{"frame":2,"what":"English, short","ko":"한국어 15자 안"}]}. If nothing was added, answer {"added":[]}.`

/** 원본에 없는 것이 하나도 없다고 분명히 답할 때만 통과 */
export function parseNewThings(raw: unknown): { ok: boolean; why: string } {
  const added = (raw as { added?: unknown } | null)?.added
  if (!Array.isArray(added)) return { ok: false, why: CLIP_UNCHECKED }
  if (!added.length) return { ok: true, why: "" }
  const ko = (added[0] as { ko?: unknown } | null)?.ko
  return { ok: false, why: typeof ko === "string" && ko.trim() ? `원본에 없는 것: ${ko.trim().slice(0, 40)}` : "원본에 없는 것이 보여요." }
}

/** 두 검사를 모두 통과해야 통과. 이유는 실제로 찾아낸 쪽을 먼저 */
export function crossCheck(checks: Array<{ ok: boolean; why: string }>): { ok: boolean; why: string } {
  const bad = checks.filter((c) => !c.ok)
  return bad.find((c) => c.why !== CLIP_UNCHECKED) ?? bad[0] ?? { ok: checks.length > 0, why: checks.length ? "" : CLIP_UNCHECKED }
}

/** ok 가 분명히 true 일 때만 통과 */
export function parseClipCheck(raw: unknown): { ok: boolean; why: string } {
  const o = (raw ?? {}) as { ok?: unknown; why?: unknown }
  if (typeof o.ok !== "boolean") return { ok: false, why: CLIP_UNCHECKED }
  const why = typeof o.why === "string" ? o.why.trim().slice(0, 60) : ""
  return o.ok ? { ok: true, why: "" } : { ok: false, why: why || "어색한 곳이 보여요." }
}

/** 이웃한 장면끼리의 차이(0~255)에서 한 곳만 튀면 장면이 갑자기 바뀐 것 */
export function hasSuddenChange(diffs: number[]): boolean {
  if (diffs.length < 3) return false
  const usual = [...diffs].sort((a, b) => a - b)[Math.floor(diffs.length / 2)]!
  return Math.max(...diffs) > Math.max(22, usual * 3)
}
