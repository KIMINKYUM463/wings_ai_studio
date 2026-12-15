/** 라이트판에서 고를 수 있는 것만 모음 */

import type { ScriptFrame } from "./may/script.ts"
import { TRAVEL_TEMPLATES, applyTemplate } from "./templates.ts"
import { newTravelProject, type TravelCoverId, type TravelProject } from "./types.ts"

export const LITE_FRAMES: ScriptFrame[] = ["N", "M", "E"]
export const LITE_TEMPLATES = TRAVEL_TEMPLATES.filter((t) => t.id === "band-mint" || t.id === "card-navy")
export const LITE_BGM = ["ssul-1", "ssul-10", "ssul-12"]
export const LITE_COVERS: TravelCoverId[] = ["hot", "band", "polaroid"]

export function newLiteProject(): TravelProject {
  const p = newTravelProject("새 여행 숏폼")
  return { ...p, lite: true, style: applyTemplate(p.style!, LITE_TEMPLATES[0]!) }
}
