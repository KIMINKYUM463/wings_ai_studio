/**
 * 사진마다 장면 속에서 벌어질 일(김·물·바람·불)과 어울리는 촬영법 (순수 함수).
 * 카메라만 움직이면 사진을 확대한 것과 다를 게 없으므로, 움직일 것이 있는 사진은 living 이 먼저.
 * 옆 이동·뒤로 물러나기는 첫·끝 장면을 원본 가로 사진 안에서 잘라 없는 곳을 지어내지 않게 함
 */

import type { TravelPhoto } from "./types.ts"

export const CLIP_SHOTS = {
  living: "Shot from a locked tripod: the camera does not pan, tilt, turn or travel and the framing never changes, so all attention is on what is happening in the scene.",
  "drone-forward": "Cinematic drone shot: the drone flies forward towards the subject in one smooth, confident glide, near things passing faster than far ones.",
  "drone-rise": "Cinematic drone shot: the drone lifts up and back from close to the ground and reveals the whole place.",
  "slide-right": "Cinematic slider shot: the camera travels sideways to the right at a steady pace, near things passing faster than far ones, and reveals more of the place.",
  "slide-left": "Cinematic slider shot: the camera travels sideways to the left at a steady pace, near things passing faster than far ones, and reveals more of the place.",
  "push-in": "Cinematic gimbal shot: the camera walks forward towards the subject, smooth and steady, with real depth.",
  "pull-back": "Cinematic gimbal shot: the camera moves backwards from the subject, smooth and steady, and reveals the whole place.",
  // 아래 둘은 maystudio photo-prompts MOVES(slow orbit, slow tilt down) 에서 — 사용자가 직접 고를 때만 씀
  orbit: "Cinematic gimbal shot: the camera slowly orbits around the subject in a smooth arc, near things passing faster than far ones, with real depth.",
  "tilt-down": "Cinematic gimbal shot: the camera slowly tilts down from the top of the place to the subject below, smooth and steady.",
} as const
/** 사진 카드의 '촬영' 고르기 (사용자용 이름) */
export const SHOT_LABELS: Record<ClipShot, string> = {
  living: "고정 (장면만 움직임)",
  "drone-forward": "드론샷 · 앞으로 날기",
  "drone-rise": "드론샷 · 위로 떠오르기",
  "push-in": "확대샷 · 다가가기",
  "pull-back": "멀어지기 · 전체 보여주기",
  "slide-right": "옆으로 · 오른쪽",
  "slide-left": "옆으로 · 왼쪽",
  orbit: "주위 돌기",
  "tilt-down": "위에서 아래로 훑기",
}
export type ClipShot = keyof typeof CLIP_SHOTS

/** 장면 속 움직임의 세기. 안 고르면 normal */
export const CLIP_POWERS = [
  { id: "calm", label: "잔잔하게" },
  { id: "normal", label: "기본" },
  { id: "strong", label: "크게" },
] as const
export type ClipPower = (typeof CLIP_POWERS)[number]["id"]
export const readClipPower = (v: unknown): ClipPower => CLIP_POWERS.find((p) => p.id === v)?.id ?? "normal"

/** 장면을 쓰는 AI 에게: 바람과 말투 */
const POWER_RULE: Record<ClipPower, string> = {
  calm: "Strength: a calm, almost windless day. Water, steam and fire move at their normal real-life strength and are clearly visible; leaves only stir a little. Use plain, calm verbs. Never write strong, gust, billow, whip, race, thrash, blast or huge.",
  normal: "Strength: an ordinary day with a light breeze. Water, steam and fire are lively; leaves and thin branches sway. Never write storm, gust, whip or thrash.",
  strong: "Strength: big and obvious outdoors. Water, steam and fire are powerful and a fresh breeze moves trees and grass, but it is never a storm. Use strong, concrete verbs for these.",
}
/** focus = 벌어지는 일의 가로 위치(0~1). 화면 밖의 일을 쓰면 AI 가 카메라를 돌려 건물과 간판을 지어냄 (12-14 모닥불) */
export type ClipPlan = { shot: ClipShot; life: string; focus?: number; keep?: string }

/** 끝 장면까지 사진으로 묶는 촬영. 묶으면 김·물이 사진 상태로 되돌아가야 해서 살아 있는 장면에는 쓰지 않음 */
/** @param room 가만히 있는 방이면 다가가기·고정도 묶음: 끝까지 사진 그대로라 커튼이 날리지 않고 카메라도 확실히 움직임 */
export const isAnchored = (shot: ClipShot, room = false) => (room && (shot === "push-in" || shot === "living")) || shot === "drone-forward" || shot === "slide-left" || shot === "slide-right" || shot === "pull-back" || shot === "drone-rise" || shot === "tilt-down"

const BY_ROLE: Record<TravelPhoto["role"], ClipShot> = {
  water: "living",
  hero: "drone-forward",
  around: "living",
  room: "push-in",
  unique: "pull-back",
  food: "slide-left",
}
export const fallbackPlan = (photo: Pick<TravelPhoto, "role">): ClipPlan => ({ shot: BY_ROLE[photo.role] ?? "push-in", life: "" })

/** 1) 사진 전체를 보고: 무엇이 어디 있는지 → 세로 화면으로 담을 자리와 촬영법 */
export const CLIP_SHOT_PROMPT = (note: string, fixedX?: number) => `You direct hotel reels. This one photo (${note || "a hotel"}) becomes a 5 second vertical video. A video that only zooms or pans over a still photo is worthless: the viewer must SEE something happening that a photo cannot show.
Study the photo carefully from left to right before you decide. In "seen" list everything that matters with its horizontal position (0 = left edge, 1 = right edge): water, steam, fire, plants, fabric, hanging lights, sky, buildings, signs, furniture.
The video shows only a vertical 9:16 slice, about one third of a wide photo.
"focus": ${fixedX === undefined ? "the horizontal centre of the slice, so that the thing that can move most strongly (fire, hot water, jets, waves, trees) is completely inside it" : `always ${fixedX.toFixed(2)}, the user chose it`}.
"shot":
- living: the camera stays still and the scene does everything. Choose this whenever water, steam, fire or plants fill a good part of the slice. Curtains and bedding do not count: they stay still.
- drone-forward: only wide views taken from above or far away, outdoors.
- drone-rise: outdoor places without much movement of their own.
- slide-left / slide-right / push-in / pull-back: only for places where almost nothing can move (a guest room, a restaurant, a lobby, a bar). Then the camera has to do the work.
Output JSON only: {"seen":"...","focus":0.5,"shot":"living"}`

/** 2) 실제로 보낼 첫 장면만 보고: 그 안에서 벌어질 일과 변하면 안 되는 것 */
/** @param fix 앞서 만든 영상을 보고 사용자가 고쳐 달라고 한 것(영어) */
export const CLIP_SCENE_PROMPT = (note: string, shot: ClipShot, power: ClipPower = "normal", fix = "") => `This is the exact first frame of a 5 second hotel video (${note || "a hotel"}). Camera: ${shot}. Look at this frame very carefully. Only what you can see inside it exists.
"life": what happens here, as two or three short English sentences (30 to 55 words). Pick the one thing that really moves most at this kind of place, say where it is in the frame and how it moves from beginning to end. Then add one or two smaller things.
${POWER_RULE[power]}
- hot spring or bath: white steam keeps rising from the hot water and drifts across the surface, ripples spread and reflections break apart
- jacuzzi: jets bubble, white foam wells up, water laps at the edge
- pool or sea: waves roll in and lap at the edge, sunlight glitters on the water
- garden, trees, outdoor view: a breeze moves the leaves and grass, thin branches sway, clouds drift, cloud shadows slide over the ground
- fire pit, grill, oven: flames flicker and lick, a few sparks rise, smoke curls up
- food: steam curls up, sauce bubbles, meat sizzles
- room: write only about the daylight on the floor, walls and bed, and about what can be seen outside the window. The room keeps the same brightness all the time. Indoor plants and everything else in the room stay still
- bar or night terrace: candle flames flicker, reflections of the lights shimmer, leaves stir
Only use things whose source is visible in this frame (steam needs hot water or hot food, flames need a fire place, a breeze needs outdoor plants). If something is not in this frame, do not mention it at all. Never mention curtains, drapes, canopies or other fabric in "life" or "keep", not even to say that they stay still. Lamps, frames, bottles and furniture never move. Never add people, animals, rain, snow or new objects.${fix ? `
The user watched an earlier version of this video and asked for this: "${fix}". It outranks everything above: leave out whatever they complained about.` : ""}
"keep": one English sentence (max 40 words) describing the solid things in this frame that must stay exactly as they are: the shape, colour and windows of each building, signs, pillars, furniture and where they stand.
Output JSON only: {"life":"...","keep":"..."}`

/** 가끔 목록에 싸서 돌려줌 */
const one = (raw: unknown) => ((Array.isArray(raw) ? raw[0] : raw) ?? {}) as Record<string, unknown>
const text = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 480) : "")

/** 모르는 촬영법이면 역할로 고른 기본 촬영 */
export function parseClipShot(raw: unknown, role: TravelPhoto["role"]): ClipPlan {
  const { shot, focus } = one(raw)
  const at = typeof focus === "number" && focus >= 0 && focus <= 1 ? { focus } : {}
  return { ...at, shot: typeof shot === "string" && Object.hasOwn(CLIP_SHOTS, shot) ? (shot as ClipShot) : fallbackPlan({ role }).shot, life: "" }
}

export function parseClipScene(raw: unknown): Pick<ClipPlan, "life" | "keep"> {
  const { life, keep } = one(raw)
  return { life: text(life), keep: text(keep) }
}

export type Crop = { x: number; y: number; w: number; h: number }

/** 다가가거나 물러날 때 가까운 쪽 크기. 더 좁히면 확대돼 흐려짐 */
const CLOSE = 0.72
/** AI 에 보내는 첫 장면 높이 (720×1280) */
export const CLIP_FRAME_H = 1280
/** 자른 자리를 이보다 더 늘리지 않음 (작은 쿠팡 사진을 크게 늘리면 AI 영상까지 흐려진다) */
const MAX_ENLARGE = 1.8

/** 9:16 로 자르면 2배 넘게 늘려야 하는 작은 사진: 자르지 않고 사진 전체를 가운데 선명하게 둔다 */
export function isSmallForClip(W: number, H: number): boolean {
  return Math.min(H, W / (9 / 16)) * 2 < CLIP_FRAME_H
}

/** 촬영의 [첫 장면, 끝 장면]. 둘 다 원본 안의 9:16 */
export function shotCrops(shot: ClipShot, W: number, H: number, focusX = 0.5): [Crop, Crop] {
  const ratio = 9 / 16
  const fullH = Math.min(H, W / ratio)
  const at = (scale: number, cx: number, cy: number): Crop => {
    const h = fullH * scale
    const w = h * ratio
    const inside = (v: number, max: number) => Math.min(Math.max(0, max), Math.max(0, v))
    return { x: inside(cx - w / 2, W - w), y: inside(cy - h / 2, H - h), w, h }
  }
  const cx = focusX * W
  // 작은 사진은 덜 좁혀서 MAX_ENLARGE 배 넘게 늘어나지 않게
  const least = Math.min(1, CLIP_FRAME_H / (MAX_ENLARGE * fullH))
  // 단, 다가가는 움직임이 티가 나도록 0.79 보다 넓히지는 않음
  const close = Math.min(0.79, Math.max(CLOSE, least))
  const wide = at(1, cx, H / 2)
  if (shot === "living" || shot === "orbit") return [wide, wide]
  if (shot === "tilt-down") return [at(close, cx, 0), at(close, cx, H)]
  if (shot === "slide-left" || shot === "slide-right") {
    // 세로 사진처럼 옆 여유가 없으면 조금 좁혀서라도 옆으로 움직임
    const scale = W - wide.w >= wide.w * 0.4 ? 1 : Math.min(0.9, Math.max(0.78, least))
    const one = at(scale, cx, H / 2)
    const travel = Math.min(W - one.w, one.w * 0.55)
    const left = Math.min(W - one.w - travel, Math.max(0, cx - one.w / 2 - travel / 2))
    const pair: [Crop, Crop] = [{ ...one, x: left }, { ...one, x: left + travel }]
    return shot === "slide-right" ? pair : [pair[1], pair[0]]
  }
  if (shot === "drone-rise") return [at(close, cx, H), wide]
  const near = at(close, cx, H * 0.55)
  return shot === "pull-back" ? [near, wide] : [wide, near]
}
