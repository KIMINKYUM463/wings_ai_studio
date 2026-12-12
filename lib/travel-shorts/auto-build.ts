/** 쿠팡 링크 하나로 정보 → 사진 → 사진 분석 → 대본 → 음성까지 이어서 만들기 (브라우저 전용) */

import {
  classifyTravelPhotos,
  generateTravelScripts,
  matchTravelShots,
  hasTravelAiKey,
  importCoupangTravel,
  OPENAI_KEY_MISSING,
} from "@/lib/travel-shorts/ai-client"
import { animateTravelPhotos } from "@/lib/travel-shorts/animate"
import { buildTravelAudio } from "@/lib/travel-shorts/audio"
import { DEFAULT_TRAVEL_STYLE, TRAVEL_NO_VOICE, sevenCutAngles, type TravelPhoto, type TravelProject } from "@/lib/travel-shorts/types"

export const AUTO_BUILD_STAGES = [
  { id: "import", label: "숙소 정보·사진 불러오기" },
  { id: "classify", label: "사진 분석·순서 정하기" },
  { id: "script", label: "대본 3가지 쓰기" },
  { id: "voice", label: "음성 만들기" },
] as const

export type AutoBuildStageId = (typeof AUTO_BUILD_STAGES)[number]["id"]

export type AutoBuildResult = {
  project: TravelProject
  /** 중간에 멈췄을 때 이유 — 거기까지 만든 결과는 project에 들어 있음 */
  error?: string
  /** 끝까지 만들었지만 알려 둘 것 (흐린 사진·AI 표시) */
  note?: string
}

export async function autoBuildFromCoupang(
  base: TravelProject,
  url: string,
  hooks: {
    onStage: (stage: AutoBuildStageId, detail?: string) => void
    /** 단계가 끝날 때마다 저장용 */
    onProject: (project: TravelProject) => void
  }
): Promise<AutoBuildResult> {
  let project = base
  const commit = (next: TravelProject) => {
    project = { ...next, updatedAt: Date.now() }
    hooks.onProject(project)
  }
  const stop = (error: string): AutoBuildResult => ({ project, error })

  hooks.onStage("import")
  const imported = await importCoupangTravel(url)
  commit({
    ...project,
    name: imported.info.placeName || project.name,
    info: { ...project.info, ...imported.info },
    photos: imported.photos,
    step: "photos",
  })

  if (project.photos.length < 2) {
    return stop(`쿠팡에 올라온 사진이 ${project.photos.length}장뿐이에요. 사진을 1장 이상 더 넣고 '대본' 단계로 넘어가 주세요.`)
  }
  if (!hasTravelAiKey()) return stop(`${OPENAI_KEY_MISSING} 사진까지만 불러왔어요.`)

  hooks.onStage("classify")
  try {
    commit({ ...project, photos: await classifyTravelPhotos(project.photos) })
  } catch {
    // 분류가 실패해도 쿠팡 사진 분류(전경·객실)로 계속 진행
  }

  hooks.onStage("script")
  try {
    const { variants, publish } = await generateTravelScripts(project)
    commit({ ...project, variants, publish, selectedVariant: 0, step: "voice" })
  } catch (e) {
    commit({ ...project, step: "script" })
    return stop(e instanceof Error ? e.message : "대본 생성에 실패했습니다.")
  }

  const variant = project.variants[0]
  if (!variant) return stop("대본이 비어 있습니다.")
  try {
    const audio = await buildTravelAudio(variant, project.voice, (detail) => hooks.onStage("voice", detail))
    commit({ ...project, audio, step: "preview" })
  } catch (e) {
    return stop(`음성 단계에서 멈췄어요: ${e instanceof Error ? e.message : "음성 생성 실패"}`)
  }
  return { project }
}

export const SEVEN_CUT_STAGES = [
  { id: "classify", label: "사진 분석·7장 공식으로 고르기" },
  { id: "animate", label: "사진을 움직이는 영상으로" },
  { id: "script", label: "대본 3가지 쓰기" },
  { id: "voice", label: "배경음·음성 맞추기" },
] as const

export type SevenCutStageId = (typeof SEVEN_CUT_STAGES)[number]["id"]

/** 짧은 변이 이보다 작으면 1080 세로 화면에서 4배 넘게 늘어나 흐려짐 */
const SHARP_SHORT_SIDE = 720

/** 작은 사진 수 (흐린 영상 경고용). 못 읽은 사진은 세지 않음 */
async function countSmallPhotos(files: Blob[]): Promise<number> {
  const sizes = await Promise.all(
    files.map((f) =>
      createImageBitmap(f)
        .then((b) => {
          const side = Math.min(b.width, b.height)
          b.close()
          return side
        })
        .catch(() => SHARP_SHORT_SIDE)
    )
  )
  return sizes.filter((s) => s < SHARP_SHORT_SIDE).length
}

/** 장면 하나 평균 길이 — 영상화 클립 길이용 (음성 전이라 대략) */
const SEVEN_CUT_SCENE_SEC = 3

/**
 * 숙소 사진만으로 끝까지: 사진 분석(물놀이 3·공간 2·객실 2) → (선택) AI 영상화 → 대본 3안 → 음성.
 * 영상화는 Replicate 요금이 나가서 animate 가 true 일 때만.
 */
export async function autoBuildFromPhotos(
  base: TravelProject,
  files: Blob[],
  /** voice: AI 나레이션. 끄면(기본) 인스타 상위 릴스처럼 배경음+자막만 */
  opts: { animate: boolean; voice?: boolean },
  hooks: {
    onStage: (stage: SevenCutStageId, detail?: string) => void
    onProject: (project: TravelProject) => void
  }
): Promise<AutoBuildResult> {
  const stamp = Date.now().toString(36)
  let project: TravelProject = {
    ...base,
    photos: files.map((blob, i): TravelPhoto => ({ id: `sc-${stamp}-${i}`, blob, role: i === 0 ? "water" : "room" })),
    // 숙소 이름은 영상에서 숨기고 댓글로 받음 (궁금증이 클릭으로 이어지게)
    info: { ...base.info, hideName: true },
    style: { ...(base.style ?? DEFAULT_TRAVEL_STYLE), look: "clean" },
    voice: opts.voice ? base.voice : { ...base.voice, voiceId: TRAVEL_NO_VOICE, lengthSec: 20 },
    adLabel: true,
    formula: "seven",
    step: "photos",
  }
  const commit = (next: TravelProject) => {
    project = { ...next, updatedAt: Date.now() }
    hooks.onProject(project)
  }
  const stop = (error: string): AutoBuildResult => ({ project, error })
  commit(project)

  if (project.photos.length < 2) return stop("사진을 2장 이상 넣어 주세요. 7장이면 가장 좋아요.")
  const small = await countSmallPhotos(files)
  if (!hasTravelAiKey()) return stop(`${OPENAI_KEY_MISSING} 사진까지만 넣어 뒀어요.`)

  hooks.onStage("classify")
  try {
    commit({ ...project, photos: await classifyTravelPhotos(project.photos, { sevenCut: true }) })
  } catch (e) {
    return stop(`사진 분석에서 멈췄어요: ${e instanceof Error ? e.message : "분석 실패"}`)
  }

  if (opts.animate) {
    hooks.onStage("animate", `${project.photos.length}장 만드는 중 (장당 1~2분)`)
    const secs = new Map(project.photos.map((p) => [p.id, SEVEN_CUT_SCENE_SEC]))
    const { failed } = await animateTravelPhotos(project.photos, secs, (photoId, video) => {
      commit({ ...project, photos: project.photos.map((p) => (p.id === photoId ? { ...p, video } : p)) })
    })
    // 실패한 사진은 사진 그대로(카메라 움직임) 쓰고 계속
    if (failed.length) hooks.onStage("animate", `${failed.length}장은 사진 그대로 써요: ${failed[0]}`)
  }

  hooks.onStage("script")
  try {
    const generated = await generateTravelScripts(project, sevenCutAngles(project.info))
    // 목소리 영상은 maystudio 대본(문장 순서) → 사진을 보고 문장마다 맞는 사진으로
    const variants = opts.voice
      ? await Promise.all(generated.variants.map((v) => matchTravelShots(project.photos, v)))
      : generated.variants
    commit({ ...project, variants, publish: generated.publish, selectedVariant: 0, step: "voice" })
  } catch (e) {
    commit({ ...project, step: "script" })
    return stop(e instanceof Error ? e.message : "대본 생성에 실패했습니다.")
  }

  const variant = project.variants[0]
  if (!variant) return stop("대본이 비어 있습니다.")
  try {
    const audio = await buildTravelAudio(variant, project.voice, (detail) => hooks.onStage("voice", detail))
    commit({ ...project, audio, step: "preview" })
  } catch (e) {
    return stop(`음성 단계에서 멈췄어요: ${e instanceof Error ? e.message : "음성 생성 실패"}`)
  }
  const notes = [
    small ? `사진 ${small}장이 작아서(짧은 변 ${SHARP_SHORT_SIDE}px 미만) 영상이 흐릴 수 있어요. 숙소 원본 사진을 넣으면 선명해져요.` : "",
    opts.animate ? "AI로 움직인 영상이에요. 인스타에 올릴 때 'AI 정보' 표시를 켜 주세요." : "",
  ].filter(Boolean)
  return notes.length ? { project, note: notes.join(" ") } : { project }
}
