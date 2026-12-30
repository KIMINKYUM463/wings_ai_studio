/** 작은 숙소 사진을 참고로 9:16 고해상도 그림을 새로 그리기 — 지시문과 사진 바꿔 끼우기 (순수 함수) */

import { SAME_PEOPLE, labelHasPeople } from "./may/video-prompts.ts"
import type { TravelPhoto } from "./types.ts"

/** Replicate google/nano-banana-pro 2K 한 장 값 (2026-12-18 공식 페이지) */
export const REDRAW_USD = 0.15

/** 1080×1920 을 채우려면 1.5배 넘게 늘려야 하는 사진 */
export const needsRedraw = (w: number, h: number) => Math.min(h, (w * 16) / 9) < 1280

export function redrawPrompt(photo: Pick<TravelPhoto, "note" | "focusX" | "focusByUser">): string {
  const note = photo.note?.trim() || "a place to stay"
  return [
    `The attached photo is only a reference for how this real place looks: ${note}.`,
    "Draw the same place again from scratch as one brand-new, sharp, photorealistic vertical 9:16 photograph taken with a professional camera.",
    "Keep the real structure exactly: the same building shape, rooms, walls, the same number and position of windows and doors, furniture, props, materials, colours, weather and time of day.",
    photo.focusByUser && typeof photo.focusX === "number"
      ? `Centre the frame on what is ${Math.round(photo.focusX * 100)}% from the left edge of the reference.`
      : "Centre the frame on the main subject.",
    "Things at the far sides of a wide reference may fall outside the vertical frame.",
    // 400×300 시험에서 AI 가 아래 빈 곳에 없던 수영장과 깨진 글자를 지어냈음
    "The areas above and below the reference are unknown, so keep them plain and empty: above, only more of the same sky or ceiling; below, only more of the very same surface that touches the bottom edge of the reference, such as the same paving, floor, grass or water.",
    "Do not guess what else might be there: if the bottom edge of the reference shows paving, the rest of the frame is just that bare paving, with no pool or water and no extra chairs.",
    "Never stretch, mirror or repeat parts of the reference, and leave no seams, borders, blurred bars or collage.",
    "Never add buildings, pools, windows, views, furniture, signs, floor markings, letters, numbers or logos that are not visible in the reference, and never make the place look larger or more luxurious than it is.",
    labelHasPeople(note) ? `Keep the people as they are. ${SAME_PEOPLE}` : "Do not add people.",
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
    focusX: 0.5,
    focusY: undefined,
    focusByUser: undefined,
    depth: undefined,
    water: undefined,
  }
}

export function undoRedraw(p: TravelPhoto): Partial<TravelPhoto> {
  return p.original ? { ...p.original, original: undefined, sharp: undefined, depth: undefined, water: undefined } : {}
}
