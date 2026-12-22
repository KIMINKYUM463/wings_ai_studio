/**
 * 사진 → AI 영상 프롬프트. 어색하지 않은 것이 첫째, 그 안에서 장면 속의 것(물·김·나무·불빛)이 실제처럼 움직이는 것이 둘째.
 * 카메라는 clip-shot 이 고른 촬영법대로, 원본 사진 안에서 자른 첫 장면과 끝 장면 사이를 움직인다.
 */

import { CLIP_SHOTS, fallbackPlan, isAnchored, readClipPower, type ClipPlan, type ClipPower } from "./clip-shot.ts"
import { SAME_PEOPLE, detectPromptType, labelHasPeople, type PromptTypeId } from "./may/video-prompts.ts"
import type { TravelPhoto } from "./types.ts"

/** 사진에 없는 것을 만들지 않게 "보이면" 움직이는 식으로 씀 */
const LIFE: Record<PromptTypeId, string> = {
  hotspring: "White steam keeps rising from the hot water and drifts across the surface, ripples spread and the reflections break apart",
  pool: "Small waves roll across the pool and lap at the edge, sunlight glitters on the water, and the leaves of any trees stir",
  night: "Reflections of the lights shimmer, any tree branches sway in a light breeze and any water ripples; the lights themselves stay steadily lit",
  fire: "The flames dance, the embers glow and pulse, thin smoke rises, and warm firelight plays on the nearest surfaces",
  kiln: "The flames dance and the glowing charcoal pulses softly",
  food: "Soft light and faint reflections shift gently on the tables and walls; the furniture, food and tableware stay completely still and the tables stay exactly as they are",
  interior: "Soft daylight and faint tree shadows move slowly across the room, and any trees, water or clouds seen through the window move naturally; the room itself stays completely still",
  view: "A breeze moves the leaves, thin branches sway, clouds drift across the sky and their shadows slide over the ground; the building stays completely still",
  nature: "A breeze moves the leaves and grass, thin branches sway, clouds drift across the sky and any water rolls with real waves",
  still: "Only the light, and any plants or water in the photo, move naturally; everything else stays completely still",
}

const POWER: Record<ClipPower, string> = {
  calm: "The movement is calm, continuous and natural, clearly visible but never exaggerated, at real-life speed, as on an almost windless day.",
  normal: "The movement is lively, continuous and natural, at real-life speed, as in a light breeze.",
  strong: "The movement is large, continuous and easy to see from the first second to the last, with real physics at real-life speed, but never like a storm.",
}
/** 실내: 바람(breeze)이나 펄럭임(billow)은 "없다"고 써도 영상 AI 가 커튼을 날림 (12-22 시험 4개 중 4개) → 그런 말 자체를 안 씀 */
const ROOM_POWER: Record<ClipPower, string> = {
  calm: "The room keeps the same exposure as the first frame; only any patches of light shift, very softly.",
  normal: "The room keeps the same exposure as the first frame; only any patches of light slowly travel across the floor and walls.",
  strong: "The room keeps the same exposure as the first frame; only any crisp patches of light travel clearly across the floor and walls.",
}
const ROOM_STILL = "Everything in the room is as motionless as in a photograph: an empty, silent room with closed windows."
/** "겹치지 마(dissolve)"라고 쓰면 오히려 겹쳐 비침 → 안 씀. "전체를 보여준다"고 하면 끝 장면보다 멀리 갔다가 겹쳐 비치며 돌아옴 */
const ROOM_PULL_BACK = "Cinematic gimbal shot: the camera eases one small step straight backwards, slowly and evenly over the whole clip."
const FABRIC = /curtain|drape|fabric|canopy|canopies|커튼|커텐|캐노피/i
const STAYS = /\b(still|motionless|stationary|static|unmoving)\b|\b(not|n't|never|without) mov/i

/** 가만히 있어야 하는 방인지. 사용자가 천이 움직이게 해 달라고 직접 썼으면 아님 */
export function isStillRoom(photo: Pick<TravelPhoto, "note" | "role" | "userPrompt">): boolean {
  const mine = photo.userPrompt ?? ""
  if (FABRIC.test(mine) && !STAYS.test(mine)) return false
  return photo.role === "room" || detectPromptType(photo.note ?? "", photo.role) === "interior"
}

/** 예전에 저장된 "slow push-in to the bed" 같은 카메라 지시는 쓰지 않음 */
const CAMERA_WORDS = /\b(push-?in|pull-?back|pan|tilt|truck|orbit|rise up|camera|locked-off|zoom|dolly)\b/i

/** 새로 그린 그림용: 빠르거나 많이 움직이면 화면이 뭉개지고 없던 물건이 생김 */
const CALM = [
  "The camera glides straight forward extremely slowly at one constant speed, in one single direction; it never turns, shakes, speeds up or stops.",
  "Only what naturally moves in this picture (water surface, steam, leaves, flames, clouds) moves, slowly and only a little.",
]

/** 새로 그린 그림은 천천히. 단, 사용자가 촬영을 직접 골랐으면 그것을 따름 */
export const isCalmClip = (photo: Pick<TravelPhoto, "original" | "userShot">) => Boolean(photo.original) && !photo.userShot

/** @param guests 사람 등장 연출. @param fix 검수에서 고른 고칠 점(영어). @param calm 천천히 한 방향으로만 */
export function clipPrompt(photo: Pick<TravelPhoto, "note" | "role" | "motionPrompt" | "userPrompt" | "motionPower">, guests = false, fix = "", plan: ClipPlan = fallbackPlan(photo), calm = false): string {
  const own = photo.motionPrompt?.trim().replace(/\.$/, "")
  // 사용자가 쓴 프롬프트가 AI가 고른 움직임보다 먼저 (번역은 use-travel-clips 에서)
  const mine = photo.userPrompt?.trim().replace(/\.$/, "")
  const type = detectPromptType(photo.note ?? "", photo.role)
  const room = isStillRoom(photo)
  return [
    `Real footage of this exact place, filmed on location with a professional camera: ${room && FABRIC.test(photo.note ?? "") ? "a quiet hotel room" : photo.note || "travel scene"}.`,
    ...(calm
      ? [CALM[0], mine ? `${mine}.` : photo.motionPower ? POWER[photo.motionPower] : CALM[1]]
      : [
          mine ? `${mine}.` : plan.life ? `${plan.life.replace(/\.$/, "")}.` : own && !CAMERA_WORDS.test(own) ? `${own}.` : "",
          mine || plan.life ? "" : `${LIFE[type]}.`,
          // 직접 쓴 프롬프트만 있으면 세기도 그 말대로
          mine && !photo.motionPower ? "The movement follows real physics at real-life speed." : (room ? ROOM_POWER : POWER)[readClipPower(photo.motionPower)],
          room && plan.shot === "pull-back" ? ROOM_PULL_BACK : CLIP_SHOTS[plan.shot],
        ]),
    room ? ROOM_STILL : "",
    !calm && plan.shot !== "living" && isAnchored(plan.shot, room) ? "The camera keeps moving at a constant speed from the given first frame to the given last frame in one take." : "",
    guests
      ? "One guest seen from far behind relaxes almost still; the face is never visible and the body never changes."
      : labelHasPeople(photo.note ?? "")
        ? `The people stay almost still, only breathing naturally; faces, hands, bodies and clothes stay exactly as in the photo. ${SAME_PEOPLE}`
        : "No people appear.",
    plan.keep ? `Exactly as in the first frame, unchanged to the end: ${plan.keep.replace(/\.$/, "")}.` : "",
    "Every building, wall, window, piece of furniture and object keeps its exact shape, number and place. Solid things never morph or melt, and no new objects appear. One continuous shot of the same place, no cuts, no text.",
    fix.trim(),
  ]
    .filter(Boolean)
    .join(" ")
}
