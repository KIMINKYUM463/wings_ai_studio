/**
 * AI 영상 검수 「고칠 점」 버튼 — 영어 프롬프트를 몰라도 버튼으로 고침. 버튼마다 영상 다시 만들 때 붙는 영어 지시.
 * (maystudio review-fixes.ts 의 영상용 항목)
 */
export const TRAVEL_REVIEW_FIXES = [
  { id: "steady", label: "흔들림 없이", text: "Perfectly steady, smooth gimbal camera; no shaking or bobbing." },
  { id: "bigger-move", label: "더 크게 움직이기", text: "Make the camera move clearly visible for the whole clip: a steady, noticeable glide, not a still image." },
  { id: "slower", label: "더 천천히", text: "Slower, calmer camera movement." },
  { id: "no-cut", label: "장면 안 바뀌게", text: "One continuous shot; the scene never changes or cuts to another place." },
  { id: "still-objects", label: "커튼·물건 고정", text: "Every object stays as motionless as in the photo from the first frame to the last." },
  { id: "less-wind", label: "바람 약하게", text: "The air is completely calm and everything except water, steam and fire is almost motionless." },
  { id: "no-people", label: "사람 빼기", text: "No people at all, not even far away." },
  { id: "no-indoor-snow", label: "실내 눈·비 빼기", text: "Nothing falls indoors: no snow, rain, sparkles or particles in the air inside." },
  { id: "same-as-photo", label: "원본이랑 똑같이", text: "Keep the original photo exactly: same layout, objects, windows and furniture in the same places." },
] as const

export type TravelReviewFixId = (typeof TRAVEL_REVIEW_FIXES)[number]["id"]

/** 고른 버튼들의 영어 지시를 한 줄로 */
export function travelFixText(ids: readonly string[] | undefined): string {
  return TRAVEL_REVIEW_FIXES.filter((f) => ids?.includes(f.id))
    .map((f) => f.text)
    .join(" ")
}
