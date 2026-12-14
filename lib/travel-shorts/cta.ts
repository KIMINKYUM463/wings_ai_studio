/** 마지막에 시청자에게 부탁할 말. 고른 것 하나가 마지막 대사·화면 안내·게시글·고정 댓글에 똑같이 들어감 (순수 함수) */

import { commentLines } from "./may/script.ts"
import { TRAVEL_NO_VOICE, type TravelProject } from "./types.ts"

export type TravelCtaId = "comment" | "profile" | "save" | "none"
export type TravelCta = { kind: TravelCtaId; /** 화면 안내 대신 마지막 대사로 말함 */ spoken: boolean }

export const TRAVEL_CTAS: Array<{
  id: TravelCtaId
  label: string
  description: string
  /** ?? 자리에 댓글 키워드 */
  ending: string
  /** 배경음만 영상은 자막이 짧아야 함 */
  short: string
  caption: string[]
  pinned: (keyword: string) => string
}> = [
  {
    id: "comment",
    label: "댓글로 받기",
    description: "댓글을 남긴 사람에게 DM으로 링크를 보내요",
    ending: "댓글에 '??' 남겨주시면 숙소정보 보내드릴게요",
    short: "댓글 남기면 DM 드려요",
    caption: commentLines(),
    pinned: (k) => `📌 숙소 정보는 댓글에 '${k}' 남기면 DM으로 보내드려요! (광고·제휴 링크 포함)`,
  },
  {
    id: "profile",
    label: "프로필 링크",
    description: "프로필에 걸어 둔 링크로 보내요",
    ending: "숙소 정보는 프로필 링크에서 확인하세요",
    short: "프로필 링크에 있어요",
    caption: ["📌 숙소 정보는 프로필 링크에서 확인할 수 있어요"],
    pinned: () => "📌 숙소 정보는 프로필 링크에서 확인하세요! (광고·제휴 링크 포함)",
  },
  {
    id: "save",
    label: "저장 유도",
    description: "나중에 다시 보도록 저장을 부탁해요",
    ending: "저장해 두고 다음 여행 때 꺼내 보세요",
    short: "저장해 두세요",
    caption: ["📌 저장해 두면 여행 날짜 잡을 때 바로 꺼내 볼 수 있어요"],
    pinned: () => "📌 저장해 두고 여행 날짜 잡을 때 꺼내 보세요!",
  },
  { id: "none", label: "안 넣기", description: "부탁하는 말 없이 끝내요", ending: "", short: "", caption: [], pinned: () => "" },
]

const ctaOf = (id: TravelCtaId) => TRAVEL_CTAS.find((c) => c.id === id)!

/** 마무리 문구의 ?? 자리에 댓글 키워드를 넣음 */
export const travelEnding = (ending: string | undefined, keyword: string | undefined) =>
  ending?.replace(/\?\?/g, keyword?.trim() || "링크").trim()

const spokenText = (p: TravelProject, kind: TravelCtaId) =>
  p.voice.voiceId === TRAVEL_NO_VOICE ? ctaOf(kind).short : (travelEnding(p.ending, p.publish?.commentKeyword) ?? "")

/** 고른 적 없는 예전 프로젝트는 쓰던 문구로 짐작 */
export function currentCta(p: TravelProject): TravelCta {
  if (p.cta) return p.cta
  const kind = TRAVEL_CTAS.find((c) => c.ending === p.ending)?.id ?? "comment"
  const last = p.variants[p.selectedVariant]?.scenes.at(-1)?.line
  const said = spokenText(p, kind)
  return { kind, spoken: last === undefined || Boolean(said && last.includes(said)) }
}

export const ctaPinned = (p: TravelProject, keyword: string) => ctaOf(currentCta(p).kind).pinned(keyword)

/** 둘째 줄부터 있는 부탁하는 말 (첫 줄은 장면 이야기라 건드리지 않음) */
const CTA_ROW = /댓글|DM|프로필 ?링크|저장해/
const CAPTION_ROW = /^(📌|⚠️|❤️|숙소 정보가 궁금하|팔로우가 안 되어|급하시면 프로필)/u

function swapClosing(line: string, said: string, next: string): string {
  const kept = line.split("\n").filter((row, i) => row.trim() !== said && !(i > 0 && CTA_ROW.test(row)))
  // 대사가 부탁하는 말뿐이었으면 빈 장면이 되지 않게 그대로 둠
  return [...kept, next].filter((row) => row.trim()).join("\n") || line
}

/** 부탁하는 말·문구·키워드를 바꾸고, 이미 쓴 대본과 게시글에도 바로 반영 */
export function applyCta(p: TravelProject, cta: TravelCta, edit: { ending?: string; keyword?: string } = {}): TravelProject {
  const before = currentCta(p)
  const said = spokenText(p, before.kind)
  const keepWords = p.cta?.kind === cta.kind ? p.ending : undefined
  const next: TravelProject = {
    ...p,
    cta,
    ending: edit.ending ?? keepWords ?? ctaOf(cta.kind).ending,
    publish: p.publish && edit.keyword !== undefined ? { ...p.publish, commentKeyword: edit.keyword } : p.publish,
  }
  const say = cta.spoken ? spokenText(next, cta.kind) : ""
  const body = next.publish?.caption.split("\n").filter((row) => !CAPTION_ROW.test(row.trim())).join("\n").trimEnd()
  return {
    ...next,
    publish: next.publish && body ? { ...next.publish, caption: [body, ctaOf(cta.kind).caption.join("\n")].filter(Boolean).join("\n\n") } : next.publish,
    variants: next.variants.map((v) => ({
      ...v,
      scenes: v.scenes.map((s, i) => (i === v.scenes.length - 1 && s.line.trim() ? { ...s, line: swapClosing(s.line, said, say) } : s)),
    })),
  }
}
