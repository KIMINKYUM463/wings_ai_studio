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
/** focus = 벌어지는 일의 가로 위치(0~1). 화면 밖의 일을 쓰면 AI 가 카메라를 돌려 건물과 간판을 지어냄 (12-14 모닥불) */
export type ClipPlan = { shot: ClipShot; life: string; focus?: number; keep?: string }

/** 끝 장면까지 사진으로 묶음. 카메라가 움직이는데 안 묶으면 옆으로 돌아 없는 건물을 지어냄 (12-22 시험) */
export const isAnchored = (shot: ClipShot) => shot !== "living"

/** 새로 그린 그림에 쓸 촬영 후보 (앞이 먼저) */
const LIVELY: Record<TravelPhoto["role"], ClipShot[]> = {
  hero: ["drone-rise", "slide-right", "push-in", "pull-back"],
  water: ["slide-right", "push-in", "drone-rise", "pull-back"],
  around: ["push-in", "slide-left", "drone-rise", "pull-back"],
  room: ["pull-back", "slide-right", "push-in", "slide-left"],
  unique: ["pull-back", "slide-left", "push-in", "drone-rise"],
  food: ["slide-left", "push-in", "pull-back", "slide-right"],
}
/** 새로 그린 그림마다 촬영을 고름. 덜 쓴 것을 먼저, 바로 앞 사진과는 다르게 */
export function livelyShots(photos: Pick<TravelPhoto, "id" | "role" | "userShot">[]): Map<string, ClipShot> {
  const used = new Map<ClipShot, number>()
  const out = new Map<string, ClipShot>()
  let before: ClipShot | undefined
  for (const { id, role, userShot } of photos) {
    const list = LIVELY[role] ?? LIVELY.hero
    const shot = userShot ?? list.filter((s) => s !== before).sort((a, b) => (used.get(a) ?? 0) - (used.get(b) ?? 0))[0]!
    used.set(shot, (used.get(shot) ?? 0) + 1)
    out.set(id, shot)
    before = shot
  }
  return out
}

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
"focus": ${fixedX === undefined ? "the horizontal centre of the slice, so that the thing that can move most strongly (fire, hot water, jets, waves, fabric, trees) is completely inside it" : `always ${fixedX.toFixed(2)}, the user chose it`}.
"shot":
- living: the camera stays still and the scene does everything. Choose this whenever water, steam, fire, plants or fabric fill a good part of the slice.
- drone-forward: only wide views taken from above or far away, outdoors.
- drone-rise: outdoor places without much movement of their own.
- slide-left / slide-right / push-in / pull-back: only for places where almost nothing can move (a restaurant, a lobby, a bar). Then the camera has to do the work.
Output JSON only: {"seen":"...","focus":0.5,"shot":"living"}`

/** 2) 실제로 보낼 첫 장면만 보고: 그 안에서 벌어질 일과 변하면 안 되는 것 */
export const CLIP_SCENE_PROMPT = (note: string, shot: ClipShot) => `This is the exact first frame of a 5 second hotel video (${note || "a hotel"}). Camera: ${shot}. Look at this frame very carefully. Only what you can see inside it exists.
"life": what happens here, as two or three short English sentences (30 to 55 words). Pick the one strongest thing that really happens at this kind of place, say where it is in the frame, make it big and obvious and say how it moves from beginning to end. Then add one or two smaller things.
- hot spring or bath: thick white steam keeps billowing up from the hot water and rolls across the surface, hot water wells up and churns, ripples spread and reflections break apart
- jacuzzi: jets blast, white foam boils up, water splashes and spills over the edge
- pool or sea: waves roll and slap the edge, sunlight flashes on the water
- garden, trees, outdoor view: a strong breeze blows through, branches and grass bend and spring back in waves, canopies and flags billow and flap, clouds race, cloud shadows slide over the ground
- fire pit, grill, oven: flames leap and lick, sparks rise, smoke curls up
- food: steam curls up, sauce bubbles, meat sizzles
- room: curtains billow in the wind from the window, sunlight and leaf shadows sweep over the bed
- bar or night terrace: string lights sway in the wind, candle flames flicker, curtains and plants move
Only use things whose source is visible in this frame (steam needs hot water or hot food, flames need a fire place, wind needs plants, fabric or hanging lights). If something is not in this frame, do not mention it at all. Lamps fixed to a wall or ceiling, frames, bottles and furniture never move. Never add people, animals, rain, snow or new objects. Use strong, concrete verbs, never gentle, soft, subtle, slight, faint or delicate.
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
  if (shot === "living") return [wide, wide]
  if (shot === "tilt-down") return [at(close, cx, 0), at(close, cx, H)]
  if (shot === "slide-left" || shot === "slide-right" || shot === "orbit") {
    // 세로 사진처럼 옆 여유가 없으면 조금 좁혀서라도 옆으로 움직임
    const scale = W - wide.w >= wide.w * 0.4 ? 1 : Math.min(0.9, Math.max(0.78, least))
    const one = at(scale, cx, H / 2)
    const travel = Math.min(W - one.w, one.w * 0.55)
    const left = Math.min(W - one.w - travel, Math.max(0, cx - one.w / 2 - travel / 2))
    const pair: [Crop, Crop] = [{ ...one, x: left }, { ...one, x: left + travel }]
    return shot === "slide-left" ? [pair[1], pair[0]] : pair
  }
  if (shot === "drone-rise") return [at(close, cx, H), wide]
  const near = at(close, cx, H * 0.55)
  return shot === "pull-back" ? [near, wide] : [wide, near]
}
