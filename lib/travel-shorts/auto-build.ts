/** 숙소 링크나 사진으로 정보 → 사진 → 사진 분석 → 대본 → 음성까지 이어서 만들기 (브라우저 전용) */

import {
  classifyTravelPhotos,
  generateTravelScripts,
  hasTravelAiKey,
  importCoupangTravel,
  pickTravelPhotos,
  spreadPhotos,
  OPENAI_KEY_MISSING,
} from "@/lib/travel-shorts/ai-client"
import { buildTravelAudio } from "@/lib/travel-shorts/audio"
import { calmScript, withCalmAudio } from "@/lib/travel-shorts/scene-edit"
import { DEFAULT_TRAVEL_STYLE, SEVEN_CUT_ANGLES, type TravelPhoto, type TravelProject } from "@/lib/travel-shorts/types"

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
  /** 끝까지 만들었지만 알려 둘 것 (흐린 사진) */
  note?: string
}

export async function autoBuildFromCoupang(
  base: TravelProject,
  url: string,
  hooks: {
    onStage: (stage: AutoBuildStageId, detail?: string) => void
    /** 단계가 끝날 때마다 저장용 */
    onProject: (project: TravelProject) => void
  },
  /** 사용자가 붙여넣은 페이지 소스 */
  html?: string
): Promise<AutoBuildResult> {
  let project = base
  const commit = (next: TravelProject) => {
    project = { ...next, updatedAt: Date.now() }
    hooks.onProject(project)
  }
  const stop = (error: string): AutoBuildResult => ({ project, error })

  hooks.onStage("import")
  const imported = await importCoupangTravel(url, undefined, html)
  commit({
    ...project,
    name: imported.info.placeName || project.name,
    info: { ...project.info, ...imported.info },
    photos: spreadPhotos(imported.photos),
    step: "photos",
  })

  if (project.photos.length < 2) {
    return stop(`링크에서 찾은 사진이 ${project.photos.length}장뿐이에요. 사진을 1장 이상 더 넣고 '대본' 단계로 넘어가 주세요.`)
  }
  if (!hasTravelAiKey()) return stop(`${OPENAI_KEY_MISSING} 사진까지만 불러왔어요.`)

  hooks.onStage("classify")
  try {
    const photos = await classifyTravelPhotos(await pickTravelPhotos(imported.photos))
    commit({ ...project, photos, sparePhotos: imported.photos.filter((p) => !photos.some((k) => k.id === p.id)) })
  } catch {
    // 분류가 실패해도 고르게 뽑은 사진으로 계속 진행
    commit({ ...project, sparePhotos: imported.photos.filter((p) => !project.photos.some((k) => k.id === p.id)) })
  }

  hooks.onStage("script")
  try {
    const generated = await generateTravelScripts(project)
    commit({ ...project, ...generated, selectedVariant: 0, step: "voice" })
  } catch (e) {
    commit({ ...project, step: "script" })
    return stop(e instanceof Error ? e.message : "대본 생성에 실패했습니다.")
  }

  if (!project.variants[0]) return stop("대본이 비어 있습니다.")
  const variant = calmScript(project.variants[0], project.photos)
  commit({ ...project, variants: [variant, ...project.variants.slice(1)] })
  try {
    const audio = await buildTravelAudio(variant, project.voice, (detail) => hooks.onStage("voice", detail))
    commit({ ...withCalmAudio(project, audio), step: "preview" })
  } catch (e) {
    return stop(`음성 단계에서 멈췄어요: ${e instanceof Error ? e.message : "음성 생성 실패"}`)
  }
  return { project }
}

export const SEVEN_CUT_STAGES = [
  { id: "classify", label: "사진 분석·7장 공식으로 고르기" },
  { id: "script", label: "대본 3가지 쓰기" },
  { id: "voice", label: "음성 만들기" },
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

/**
 * 숙소 사진만으로 끝까지: 사진 분석(물놀이 3·공간 2·객실 2) → 대본 3안 → 음성.
 */
export async function autoBuildFromPhotos(
  base: TravelProject,
  files: Blob[],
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

  hooks.onStage("script")
  try {
    const generated = await generateTravelScripts(project, SEVEN_CUT_ANGLES)
    commit({ ...project, ...generated, selectedVariant: 0, step: "voice" })
  } catch (e) {
    commit({ ...project, step: "script" })
    return stop(e instanceof Error ? e.message : "대본 생성에 실패했습니다.")
  }

  if (!project.variants[0]) return stop("대본이 비어 있습니다.")
  const variant = calmScript(project.variants[0], project.photos)
  commit({ ...project, variants: [variant, ...project.variants.slice(1)] })
  try {
    const audio = await buildTravelAudio(variant, project.voice, (detail) => hooks.onStage("voice", detail))
    commit({ ...withCalmAudio(project, audio), step: "preview" })
  } catch (e) {
    return stop(`음성 단계에서 멈췄어요: ${e instanceof Error ? e.message : "음성 생성 실패"}`)
  }
  return small
    ? { project, note: `사진 ${small}장이 작아서(짧은 변 ${SHARP_SHORT_SIDE}px 미만) 영상이 흐릴 수 있어요. 숙소 원본 사진을 넣으면 선명해져요.` }
    : { project }
}
