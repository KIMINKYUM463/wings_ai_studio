/** 숙소 사진은 참고로만 쓰고 9:16 고해상도 그림을 새로 그리기 — 지시문과 사진 바꿔 끼우기 (순수 함수) */

import { SAME_PEOPLE, labelHasPeople } from "./may/video-prompts.ts"
import { WON_PER_USD } from "./clip-quality.ts"
import type { TravelPhoto } from "./types.ts"

export type RedrawQuality = "cheap" | "mid" | "fine"
type RedrawModel = { model: string; usd: number; name: string; good: string; input: (prompt: string, image: string) => Record<string, unknown> }
/** 새로 그리는 모델과 한 장 값 (2026-12-30 Replicate 공식 페이지). 어느 것을 골라도 원본은 참고로만 보내고 새로 그림 */
export const REDRAW_MODELS: Record<RedrawQuality, RedrawModel> = {
  // 더 싼 flux-2-klein-4b(약 10원)는 없던 층·화분을 그려 넣어 뺐음 (12-31 시험 3장 중 3장)
  cheap: {
    model: "prunaai/p-image-edit",
    usd: 0.01,
    name: "절약",
    good: "저렴하게 그려요",
    // turbo 는 복잡한 그림에서 끄라고 안내돼 있음 (값은 같음)
    input: (prompt, image) => ({ prompt, images: [image], aspect_ratio: "9:16", turbo: false }),
  },
  // 2K 도 1K 와 같은 값 (2026-12-31 공식 페이지). 지시문을 멋대로 꾸미면 없던 것이 생겨서 끔
  mid: {
    model: "bytedance/seedream-4",
    usd: 0.03,
    name: "중간",
    good: "2K로 크게 그려요",
    input: (prompt, image) => ({ prompt, image_input: [image], aspect_ratio: "9:16", size: "2K", enhance_prompt: false }),
  },
  fine: {
    model: "google/nano-banana-2.1",
    usd: 0.0504,
    name: "고화질",
    good: "2K로 가장 꼼꼼하게 그려요",
    input: (prompt, image) => ({ prompt, image_input: [image], aspect_ratio: "9:16", resolution: "2K", output_format: "jpg" }),
  },
}
export const REDRAW_QUALITIES = Object.keys(REDRAW_MODELS) as RedrawQuality[]
/** 안 골랐으면 싼 것 (비싼 방식은 직접 고를 때만) */
export const redrawQualityOf = (p: { redrawQuality?: RedrawQuality }): RedrawQuality => (p.redrawQuality && Object.hasOwn(REDRAW_MODELS, p.redrawQuality) ? p.redrawQuality : "cheap")
/** n 장의 값(원). 5원 단위로 반올림 */
export const redrawWon = (n: number, quality: RedrawQuality): number => Math.round((REDRAW_MODELS[quality].usd * n * WON_PER_USD) / 5) * 5

/** 1080×1920 을 채우려면 1.5배 넘게 늘려야 하는 사진 */
export const needsRedraw = (w: number, h: number) => Math.min(h, (w * 16) / 9) < 1280

/** 화면(1080×1920)보다 작아 늘려 써야 하는 그림: 무료로 키울 수 있음 */
export const canUpgrade = (w: number, h: number) => w > 0 && Math.min(h, (w * 16) / 9) < 1920

/** 숙소에서 가져온 사진. 크기와 상관없이 참고로만 씀 */
const isStayPhoto = (p: Pick<TravelPhoto, "id">) => p.id.startsWith("cp-")

/** 장면에 쓰기 전에 새로 그려야 하는 사진: 숙소에서 가져온 사진과, 직접 올렸어도 작은 사진 */
export const mustRedraw = (p: Pick<TravelPhoto, "id" | "original" | "keepOriginal">, w: number, h: number): boolean =>
  !p.original && !p.keepOriginal && (isStayPhoto(p) || needsRedraw(w, h))

/** 완성 단계에서: 아직 새로 그리지 않은 사진으로 나오는 장면인지 (sharp 에 그림이 있으면 작은 사진) */
export const isRawScene = (p: TravelPhoto): boolean => !p.video && !p.original && !p.keepOriginal && (isStayPhoto(p) || Boolean(p.sharp?.size))

/** 새로 그린 그림 검사 1: 같은 곳으로 보이는지 */
export const REDRAW_CHECK_PROMPT = `Image 1 is the real photo of a hotel. Image 2 is a new vertical picture an AI drew from it for a hotel video. A real guest will compare the hotel with Image 2.
Fail Image 2 if you see ANY of these:
- a building, room, wall, window, door, pool, sign, tree or piece of furniture that is not in Image 1, or whose shape, colour, number or place is clearly different
- the place looks larger, newer or more luxurious than in Image 1, or it is a different time of day or weather
- letters or numbers that are garbled or not in Image 1
- people whose face, body or clothes changed or look unnatural, or people who are not in Image 1
- bent or melted things, visible seams, borders, blurred bars or repeated parts
These are fine: the far left and right of Image 1 are cut off; the empty area above continues the same sky or ceiling; the empty area below continues the same ground, floor, grass or water; something Image 1 shows only in part, cut off by its edge or hidden, is now seen whole in the same place (the top of an island, the lower half of a window, the floor under that window, the deck at the end of a pool); the picture is sharper and small details are clearer.
If you are not sure, fail it.
Output JSON only: {"seen":"for each main building, window and piece of furniture: same as Image 1, or what is different (English, short)","ok":true or false,"why":"fail 이유를 한국어로 25자 안에. 통과면 빈 문자열"}`

/** 검사 2: 다른 AI 가 '원본에 없는 것'만 찾음 */
export const REDRAW_NEW_THINGS_PROMPT = `Image 1 is a real photo of a hotel. Image 2 is a vertical picture drawn from it.
Go through Image 2 from top to bottom. For every object, structure, facility, sign and person in it, look for the same thing in Image 1, also at the edges of Image 1 where things are only partly visible.
"added": list each thing that is in Image 2 but not in Image 1 (pool, water, building, window, door, furniture, lamp, plant, person, animal, text, vehicle).
Always list: an extra storey or row of windows, a potted plant, and a pool or water where the bottom edge of Image 1 shows paving or ground.
Do not list: the rest of something that Image 1 already shows in part, cut off by its edge (an island or hill whose top is cut off, the sea below the islands, the lower part of a window, the deck at the end of a pool); a plain floor or ceiling that must be there because Image 1 is taken indoors; more of the same sky, ceiling, wall, floor, paving, grass, sand or water that continues past the top or bottom edge of Image 1; parts of Image 1 that are cut off; sharper detail; light, reflections and shadows.
Output JSON only: {"added":[{"what":"English, short","ko":"한국어 15자 안"}]}. If nothing was added, answer {"added":[]}.`

/** 인스타 숙소 릴스의 구도 (2026-12-30 에 9편 확인). 보는 자리는 원본 그대로 두고 담는 방식만 가져옴 */
const REEL_FRAME: Record<TravelPhoto["role"], string> = {
  water: "the water starts at the bottom edge and leads the eye up to the view behind it",
  hero: "the building stands tall in the middle with sky above it",
  around: "the path or ground leads the eye from the bottom edge into the scenery",
  // 여기에 침대·건물 같은 말을 쓰면 원본에 없어도 그려 넣음 (12-30 시험)
  room: "seen as if you just opened the door and stepped in, with the floor leading into the view",
  unique: "the one special thing of this place is large in the middle",
  food: "close, as seen from the seat, with the food large in the lower half",
}

export function redrawPrompt(photo: Pick<TravelPhoto, "note" | "focusX" | "focusByUser"> & { role?: TravelPhoto["role"] }, quality: RedrawQuality = "fine"): string {
  const note = photo.note?.trim() || "a place to stay"
  const people = labelHasPeople(note) ? `Keep the people as they are. ${SAME_PEOPLE}` : "Do not add people."
  // 작은 모델은 긴 지시문에 나온 낱말(건물·침대)을 그대로 그려 넣어서 짧게, 있는 것만 말함
  if (quality !== "fine")
    return [
      `The attached photo is only a reference for how this real place looks: ${note}.`,
      "Photograph the same place again from scratch as a new, sharp, photorealistic vertical 9:16 picture, from the same spot and at the same time of day, like one frame of an Instagram hotel reel.",
      "Everything visible in the reference stays the same: same shapes, same number, same positions, same colours.",
      photo.focusByUser && typeof photo.focusX === "number" ? `Centre the frame on what is ${Math.round(photo.focusX * 100)}% from the left edge of the reference.` : "",
      "The view fills the whole tall frame. The top of the frame continues what touches the top edge of the reference, and the bottom of the frame continues what touches the bottom edge. Nothing else appears.",
      people,
    ]
      .filter(Boolean)
      .join(" ")
  return [
    `The attached photo is only a reference for how this real place looks: ${note}.`,
    "Draw the same place again from scratch as one brand-new, sharp, photorealistic vertical 9:16 photograph taken with a professional camera.",
    "Keep the real structure exactly: the same building shape, rooms, walls, the same number and position of windows and doors, furniture, props, materials, colours, weather and time of day.",
    photo.focusByUser && typeof photo.focusX === "number"
      ? `Centre the frame on what is ${Math.round(photo.focusX * 100)}% from the left edge of the reference.`
      : "Centre the frame on the main subject.",
    `Compose it like one frame of a popular Instagram hotel reel, filmed upright by a guest standing where the reference was taken: ${REEL_FRAME[photo.role ?? "unique"] ?? REEL_FRAME.unique}. Use only what the reference shows, with natural light and true colours.`,
    "Things at the far sides of a wide reference may fall outside the vertical frame.",
    // 400×300 시험에서 AI 가 아래 빈 곳에 없던 수영장과 깨진 글자를 지어냈음
    "The areas above and below the reference are unknown, so keep them plain and empty: above, only more of the same sky or ceiling; below, only more of the very same surface that touches the bottom edge of the reference, such as the same paving, floor, grass or water.",
    "Do not guess what else might be there: if the bottom edge of the reference shows paving, the rest of the frame is just that bare paving, with no pool or water and no extra chairs.",
    "Never stretch, mirror or repeat parts of the reference, and leave no seams, borders, blurred bars or collage.",
    "Never add buildings, pools, windows, views, furniture, signs, floor markings, letters, numbers or logos that are not visible in the reference, and never make the place look larger or more luxurious than it is.",
    people,
  ].join(" ")
}

/** 새로 그린 그림을 장면에 씀. 깊이·물 지도는 옛 사진 것이라 버리고 다시 읽게 함 */
export function withRedraw(p: TravelPhoto, blob: Blob): TravelPhoto {
  return {
    ...p,
    blob,
    original: p.original ?? { blob: p.blob, focusX: p.focusX, focusY: p.focusY, focusByUser: p.focusByUser },
    sharp: undefined,
    redrawId: undefined,
    heldRedraw: undefined,
    redrawNote: undefined,
    keepOriginal: undefined,
    focusX: 0.5,
    focusY: undefined,
    focusByUser: undefined,
    depth: undefined,
    water: undefined,
  }
}

/** 원본과 다른 곳이 보이는 그림은 장면에 넣지 않고 따로 둠 */
export const holdRedraw = (p: TravelPhoto, blob: Blob, why: string): TravelPhoto => ({ ...p, redrawId: undefined, heldRedraw: blob, redrawNote: why })

/** 사용자가 원래 사진을 고른 것이라 다시 그리자고 하지 않음 */
export function undoRedraw(p: TravelPhoto): Partial<TravelPhoto> {
  return p.original ? { ...p.original, original: undefined, keepOriginal: true, heldRedraw: undefined, redrawNote: undefined, sharp: undefined, depth: undefined, water: undefined } : {}
}
