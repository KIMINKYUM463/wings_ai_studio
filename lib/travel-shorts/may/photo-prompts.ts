// maystudio 8cb9f02 src/lib/server/photo-prompts.ts 에서 가져옴 (+ photo-classify.ts · photo-focus.ts 의 프롬프트 원문)
// 사진 + 그 사진이 나오는 대본 줄을 보고, 사진마다 영어 움직임 한 줄을 AI가 쓰게 하는 프롬프트.
// 원본은 sharp 로 512px JPEG 을 만들어 askVision(Gemini 우선, OpenAI 대체)에 보냄 — 우리는 브라우저에서
// photoToSmallDataUrl 로 만든 data URL 을 route.ts 의 callAi 로 보내면 된다. 여기는 순수 함수만.

import type { TravelPhoto, TravelScene } from "../types.ts"

export const MOVES = ["slow push-in", "slow truck sideways", "slow orbit", "slow rise up (pedestal / crane up)", "slow pull-back", "slow tilt down", "slow pan"] as const

/** 원문 그대로. lines = "- index N (라벨): 대본 줄" 을 줄바꿈으로 이은 것 */
export const PHOTO_PROMPTS_PROMPT = (lines: string) => `You write image-to-video prompts for a 9:16 Korean travel reel. Each photo is labelled "index N".
For every photo listed below, write ONE short English motion sentence for a 4-second clip made from that photo.
Photo → the script line it plays under:
${lines}

Rules:
- Exactly one camera move per photo, chosen from: ${MOVES.join(", ")}, or "locked-off" (camera still).
- Use "locked-off" ONLY when something in the photo moves by itself: steam, flowing or rippling water, fire, waves, falling snow or rain. Then describe that motion. Otherwise the camera MUST move visibly for the whole 4 seconds (a still camera on a still photo looks like a timelapse).
- Vary the moves across the reel: "push-in" for at most one third of the photos, and never the same move on two photos in a row (in the order listed).
- Aerial/exterior/building photos: start with "Aerial view," or "Exterior view," and make the move visible for the whole clip ("for the whole 4 seconds, one continuous shot").
- Room/indoor photos: add "curtains completely still, no wind".
- Show what the script line sells (e.g. a line about the loft beds → move so both beds stay in view).
- Never: falling leaves or petals, floating particles, timelapse, drones, cars, people appearing, text.
- Keep each sentence under 35 words. Describe only what is visible in the photo.
Output JSON only: {"prompts":[{"index":0,"move":"slow truck sideways","prompt":"..."}]}`

/** 원본 reelPhotos: 장면 순서대로 쓰인 사진(중복 제거) + 그 사진이 나오는 줄(공백 정리, 120자) */
export function reelPhotos<P extends Pick<TravelPhoto, "id">>(scenes: Pick<TravelScene, "photoId" | "line">[], photos: P[]): Array<{ photo: P; line: string }> {
  const out: Array<{ photo: P; line: string }> = []
  const seen = new Set<string>()
  for (const scene of scenes) {
    const photo = photos.find((p) => p.id === scene.photoId)
    if (!photo || seen.has(photo.id)) continue
    seen.add(photo.id)
    out.push({ photo, line: scene.line.replace(/\s+/g, " ").slice(0, 120) })
  }
  return out
}

/** 프롬프트에 넣을 줄 목록. 원본은 asset.label, 우리는 note(없으면 역할) */
export function photoPromptLines(used: Array<{ photo: Pick<TravelPhoto, "note" | "role">; line: string }>): string {
  return used.map((u, i) => `- index ${i} (${u.photo.note || u.photo.role || "photo"}): ${u.line}`).join("\n")
}

/**
 * AI 답 → 사진 id 별 움직임 한 줄. 원본 zod 스키마(index 0 이상 정수, prompt 5~600자)와 같은 검사.
 * 형식이 틀린 항목은 버리고, 없는 사진은 그대로 둔다(고정 문장으로 남음).
 */
export function parsePhotoPrompts(raw: unknown, used: Array<{ photo: Pick<TravelPhoto, "id"> }>): Map<string, string> {
  const out = new Map<string, string>()
  const list = (raw as { prompts?: unknown } | null)?.prompts
  if (!Array.isArray(list)) return out
  for (const item of list) {
    const o = (item ?? {}) as { index?: unknown; prompt?: unknown }
    const i = Number(o.index)
    const prompt = typeof o.prompt === "string" ? o.prompt.trim() : ""
    if (!Number.isInteger(i) || i < 0 || prompt.length < 5 || prompt.length > 600) continue
    const u = used[i]
    if (u) out.set(u.photo.id, prompt)
  }
  return out
}

/** photo-classify.ts 분류 프롬프트 원문 (우리 CLASSIFY_SYSTEM 과 비교·참고용) */
export const CLASSIFY_PROMPT = `너는 숙소 릴스 편집자다. 아래 사진들은 한 숙소의 공식 사진이고, 순서대로 index 0부터 번호가 붙어 있다.
각 사진마다 다음을 정해라.
- label: 사진에 보이는 것을 8자 이내 한국어로 구체적으로. 예: 야외수영장, 실내수영장, 노천탕, 객실 자쿠지, 히노끼 욕조, 침실, 거실, 오션뷰 객실, 외관, 야경, 로비, 조식, 정원, 바베큐장, 미디어아트
- group: water(수영장·스파·온천·노천탕·자쿠지·욕조 등 물이 보이는 시설) / signature(이 숙소에만 있는 볼거리: 뷰, 독특한 건축·인테리어, 정원, 야경, 체험 공간) / room(침실·거실·주방 등 객실 내부) / other(로비·입구, 주차장, 복도, 간판·표지판, 지도, 차량, 주류·브랜드 로고가 크게 보이는 사진, 사람 얼굴 클로즈업 등 숙소 영상에 쓰면 안 되거나 매력 없는 사진)
- 숙소 이름·로고 글자가 읽히는 사진(간판, 로고가 걸린 외관, 로고 벽, 로고 컵·어메니티)은 무조건 group other, score 1. 숏폼에는 상호를 보여 주지 않는다.
- place: indoor(지붕 아래 건물 안: 침실·거실·욕실·실내 욕조·실내수영장·로비·식당·복도) / outdoor(외관·전경·항공·마당·정원·테라스·발코니·노천탕·야외수영장·바다·산책로). 창밖이 보여도 방 안에서 찍었으면 indoor.
- score: 1~5. 릴스 첫 화면에 나왔을 때 스크롤을 멈추게 할 정도. 선명하고 화려하고 사람이 가고 싶어지면 5, 흐리거나 평범하면 1.
사진에 없는 것을 지어내지 마라. 반드시 다음 JSON만 출력: {"photos":[{"index":0,"label":"...","group":"water","score":4,"place":"outdoor"}]}`

/** photo-focus.ts 세로 자르기 중심 프롬프트 원문 (사진 1장, 768px) */
export const FOCUS_PROMPT = (label: string) => `This hotel photo is labelled "${label}". It will be cropped to a narrow vertical 9:16 strip (full height, about a third of the width) for a phone video.
Choose where the strip should be so the main subject named in the label (for example the bath or pool itself, the bed, the view) stays inside it as completely as possible and looks centred. Prefer the subject over pillars, walls or empty garden.
Answer only JSON: {"x":0.42} where x is the horizontal centre of the strip, 0 = left edge, 1 = right edge.`

/** photo-focus.ts: 가로/세로가 9:16 보다 넓으면 자른다 */
export function needsVerticalCrop(width: number, height: number): boolean {
  return width > 0 && height > 0 && width / height > 9 / 16 + 0.02
}
