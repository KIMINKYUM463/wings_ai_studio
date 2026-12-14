/** AI 영상이 어색하지 않은지 보는 검사. 통과 못 하면 숏폼에 넣지 않고 따로 둠 (순수 함수) */

export const CLIP_CHECK_FRAMES = 8
export const CLIP_UNCHECKED = "자동 검사를 못 했어요. 직접 보고 정해 주세요."

/** 첫 그림 = 원본 사진, 나머지 = 영상에서 시간 순서로 뽑은 장면 */
export const CLIP_CHECK_PROMPT = `You are a strict quality inspector for hotel marketing videos. Image 1 is the original photo. The video is a vertical shot that travels across this photo (sideways, forward, back or rising), so each frame shows only a part of it. Images 2 to ${CLIP_CHECK_FRAMES + 1} are frames of an AI video made from it, in time order.
Viewers must never notice that it is AI. Compare every frame with the photo and with the frame before it.
First take the last three frames and look at every building, sign, tree and piece of furniture in them. Find each one in Image 1. A real guest would compare the place with this video, so a building with a different facade, windows or balconies, a sign with wrong or garbled letters, or trees and furniture that are not in Image 1 are lies about the hotel.
Fail the clip if you see ANY of these:
- a building, sign, tree or piece of furniture that is not in Image 1 or looks different from it
- a person's face, hands, body, hair or clothes changing, melting, duplicating or looking unnatural; a person appearing or vanishing
- the scene turning into another place, a cut, or a sudden jump in layout, light or colour
- buildings, walls, windows, furniture, pools or signs bending, melting, changing shape or count, appearing or vanishing
- water, steam, fire, plants or fabric moving in a way that is physically impossible
- text, logos, strange particles, heavy blur or flicker
Parts of the photo coming into or leaving view because the camera travels are fine. Steam, foam, flames, waves, wind, flapping fabric and moving clouds may grow stronger than in the photo: that is wanted. Normal camera movement, waves, steam, swaying plants and moving light are fine. If you are not sure, fail it.
Output JSON only: {"seen": "for each main building and sign in the last frames: same as Image 1, or what is different (English, short)", "ok": true or false, "why": "fail 이유를 한국어로 25자 안에. 통과면 빈 문자열"}`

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
