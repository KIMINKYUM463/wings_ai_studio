/**
 * 사진 → AI 영상 프롬프트. 어색하지 않은 것이 첫째, 그 안에서 장면 속의 것(물·김·나무·불빛)이 실제처럼 움직이는 것이 둘째.
 * 카메라는 clip-shot 이 고른 촬영법대로, 원본 사진 안에서 자른 첫 장면과 끝 장면 사이를 움직인다.
 */

import { CLIP_SHOTS, fallbackPlan, isAnchored, type ClipPlan } from "./clip-shot.ts"
import { SAME_PEOPLE, detectPromptType, labelHasPeople, type PromptTypeId } from "./may/video-prompts.ts"
import type { TravelPhoto } from "./types.ts"

/** 사진에 없는 것을 만들지 않게 "보이면" 움직이는 식으로 씀 */
const LIFE: Record<PromptTypeId, string> = {
  hotspring: "Thick white steam keeps billowing up from the hot water and rolls across the surface, the water wells up and churns, ripples spread and the reflections break apart",
  pool: "Waves roll across the pool and slap the edge, sunlight flashes on the water, and any trees bend in the wind",
  night: "Reflections of the lights shimmer, any tree branches sway in a light breeze and any water ripples; the lights themselves stay steadily lit",
  fire: "The flames dance, the embers glow and pulse, thin smoke rises, and warm firelight plays on the nearest surfaces",
  kiln: "The flames dance and the glowing charcoal pulses softly",
  food: "Soft light and faint reflections shift gently on the tables and walls; the furniture, food and tableware stay completely still and the tables stay exactly as they are",
  interior: "Soft daylight and faint tree shadows move slowly across the room, and any trees, water or clouds seen through the window move naturally; the room itself stays completely still",
  view: "A strong breeze blows through the trees, branches bend and spring back, clouds race across the sky and their shadows slide over the ground; the building stays completely still",
  nature: "A strong breeze runs through the trees and grass in waves, branches bend and spring back, clouds race across the sky and any water rolls with real waves",
  still: "Only the light, and any plants or water in the photo, move naturally; everything else stays completely still",
}

/** 예전에 저장된 "slow push-in to the bed" 같은 카메라 지시는 쓰지 않음 */
const CAMERA_WORDS = /\b(push-?in|pull-?back|pan|tilt|truck|orbit|rise up|camera|locked-off|zoom|dolly)\b/i

/** 새로 그린 그림을 Flow 로 보낼 때(끝 장면을 못 묶음): 빠르거나 많이 움직이면 화면이 뭉개지고 없던 물건이 생김 */
const CALM = [
  "The camera glides straight forward extremely slowly at one constant speed, in one single direction; it never turns, slides sideways, shakes, speeds up or stops. The view only gets slightly closer, so nothing outside the edges of the first frame ever comes into view.",
  "Only what naturally moves in this picture (water surface, steam, leaves, curtains, flames, clouds) moves, slowly and only a little.",
]

/** Flow 로 보내는 새로 그린 그림은 천천히. 단, 사용자가 촬영을 직접 골랐으면 그것을 따름 */
export const isCalmClip = (photo: Pick<TravelPhoto, "original" | "userShot">) => Boolean(photo.original) && !photo.userShot

/** @param guests 사람 등장 연출. @param fix 검수에서 고른 고칠 점(영어). @param calm 천천히 한 방향으로만 */
export function clipPrompt(photo: Pick<TravelPhoto, "note" | "role" | "motionPrompt" | "userPrompt">, guests = false, fix = "", plan: ClipPlan = fallbackPlan(photo), calm = false): string {
  const own = photo.motionPrompt?.trim().replace(/\.$/, "")
  // 사용자가 쓴 프롬프트가 AI가 고른 움직임보다 먼저 (번역은 use-travel-clips 에서)
  const mine = photo.userPrompt?.trim().replace(/\.$/, "")
  return [
    `Real footage of this exact place, filmed on location with a professional camera: ${photo.note || "travel scene"}.`,
    ...(calm
      ? [CALM[0], mine ? `${mine}.` : CALM[1]]
      : [
          mine ? `${mine}.` : plan.life ? `${plan.life.replace(/\.$/, "")}.` : own && !CAMERA_WORDS.test(own) ? `${own}.` : "",
          mine || plan.life ? "" : `${LIFE[detectPromptType(photo.note ?? "", photo.role)]}.`,
          "This movement is the subject of the video: continuous and easy to see from the first second to the last, with real physics at real-life speed, and it stays where it is in the first frame.",
          CLIP_SHOTS[plan.shot],
        ]),
    !calm && isAnchored(plan.shot) ? "The camera keeps moving at a constant speed from the given first frame to the given last frame in one take." : "",
    guests
      ? "One guest seen from far behind relaxes almost still; the face is never visible and the body never changes."
      : labelHasPeople(photo.note ?? "")
        ? `The people stay almost still, only breathing naturally; faces, hands, bodies and clothes stay exactly as in the photo. ${SAME_PEOPLE}`
        : "No people appear.",
    plan.keep ? `Exactly as in the first frame, unchanged to the end: ${plan.keep.replace(/\.$/, "")}.` : "",
    "Every building, wall, window, piece of furniture and object keeps its exact shape, number and place. Solid things never morph or melt. Canopies, parasols, awnings, curtains and flags keep their exact size and place and never spread. No new objects appear and nothing enters the frame or passes in front of the camera. One continuous shot of the same place, no cuts, no text.",
    fix.trim(),
  ]
    .filter(Boolean)
    .join(" ")
}
