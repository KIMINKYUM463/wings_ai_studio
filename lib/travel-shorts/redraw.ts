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
    "Keep the real structure exactly: the same building shape, rooms, walls, the same number and position of windows and doors, furniture, pools, props, materials, colours, weather and time of day.",
    photo.focusByUser && typeof photo.focusX === "number"
      ? `Centre the frame on what is ${Math.round(photo.focusX * 100)}% from the left edge of the reference.`
      : "Centre the frame on the main subject.",
    "Things at the far sides of a wide reference may fall outside the vertical frame.",
    "Where the vertical frame needs more above or below, naturally continue the sky, ceiling, ground, floor or water that is already there.",
    "Never stretch, mirror or repeat parts of the reference, and leave no seams, borders, blurred bars or collage.",
    "Never add buildings, pools, windows, views, furniture, signs, text or logos that are not in the reference, and never make the place look larger or more luxurious than it is.",
    labelHasPeople(note) ? `Keep the people as they are. ${SAME_PEOPLE}` : "Do not add people.",
  ].join(" ")
}

/** 새로 그린 그림을 장면에 씀. 깊이·물 지도는 옛 사진 것이라 버리고 다시 읽게 함 */
export function acceptRedraw(p: TravelPhoto): Partial<TravelPhoto> {
  if (!p.redraw) return {}
  return {
    blob: p.redraw,
    original: p.original ?? { blob: p.blob, focusX: p.focusX, focusY: p.focusY, focusByUser: p.focusByUser },
    redraw: undefined,
    focusX: 0.5,
    focusY: undefined,
    focusByUser: undefined,
    depth: undefined,
    water: undefined,
  }
}

export function undoRedraw(p: TravelPhoto): Partial<TravelPhoto> {
  return p.original ? { ...p.original, original: undefined, depth: undefined, water: undefined } : {}
}
