/** 여행쇼핑숏폼 AI 호출 + 사진 순서·카메라 움직임 규칙 (브라우저 전용) */

import type { CoverIdea } from "@/lib/travel-shorts/cover-ideas"
import { applyTravelPicks } from "@/lib/travel-shorts/may/shot-match"
import { shotformOpenAiKey } from "@/lib/shotform-factory-seo"
import { photoToSmallDataUrl } from "@/lib/travel-shorts/render"
import { localPrice, type TravelLang, type TravelLocalized } from "@/lib/travel-shorts/langs"
import { FISH_VOICE_PREFIX } from "@/lib/fish-audio"
import { GEMINI_VOICE_PREFIX } from "@/lib/shotform-tts-providers"
import { dayToNight, endAtNight, localSeasonNote, seasonNote } from "@/lib/travel-shorts/caption-marks"
import { dropSkipped, largePhotoUrl, parsePhotoPicks, spreadIndexes } from "@/lib/travel-shorts/photo-pick"
import { DEFAULT_TRAVEL_STYLE, TRAVEL_PICK_PHOTOS, TRAVEL_NO_VOICE, newTravelProject, pickSevenCuts } from "@/lib/travel-shorts/types"
import type {
  TravelAngle,
  TravelInfo,
  TravelMotion,
  TravelPhoto,
  TravelPhotoRole,
  TravelProject,
  TravelPublishMeta,
  TravelScriptVariant,
} from "@/lib/travel-shorts/types"

const ROLE_ORDER: TravelPhotoRole[] = ["water", "hero", "room", "unique", "food", "around"]

const ROLE_MOTION: Record<TravelPhotoRole, TravelMotion> = {
  water: "push-in",
  hero: "push-in",
  room: "pan-right",
  unique: "rise",
  food: "pull-out",
  around: "pan-left",
}
const MOTION_CYCLE: TravelMotion[] = ["push-in", "pan-left", "rise", "pan-right", "pull-out"]

/** 같은 움직임이 연달아 나오지 않게 역할별 기본값에서 하나씩 비켜 갑니다 */
export function motionsForPhotos(photos: Pick<TravelPhoto, "role">[]): TravelMotion[] {
  const out: TravelMotion[] = []
  photos.forEach((p, i) => {
    let m = ROLE_MOTION[p.role]
    if (i > 0 && out[i - 1] === m) m = MOTION_CYCLE[(MOTION_CYCLE.indexOf(m) + 1) % MOTION_CYCLE.length]!
    out.push(m)
  })
  return out
}

/**
 * 추천 순서: 가장 눈길 끄는 컷 → 객실 → 여기만의 공간 → 식사 → 주변 → 남은 하이라이트로 마무리.
 * 첫 3초와 마지막 장면(댓글 유도)에 가장 센 사진이 오도록.
 */
export function recommendPhotoOrder(photos: TravelPhoto[], hookById: Map<string, number>): TravelPhoto[] {
  const score = (p: TravelPhoto) => hookById.get(p.id) ?? 5
  const isHero = (p: TravelPhoto) => p.role === "hero" || p.role === "water"
  const heroes = photos.filter(isHero).sort((a, b) => score(b) - score(a))
  const opener = heroes[0] ?? [...photos].sort((a, b) => score(b) - score(a))[0]
  if (!opener) return photos
  const rest = photos.filter((p) => p !== opener)
  const closer = rest.filter(isHero).sort((a, b) => score(b) - score(a))[0]
  const middle = rest
    .filter((p) => p !== closer)
    .sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || score(b) - score(a))
  return [opener, ...middle, ...(closer ? [closer] : [])]
}

export const OPENAI_KEY_MISSING = "OpenAI 또는 Gemini API 키가 없습니다. 숏폼 홈 → 설정에서 입력해 주세요."

function shotformGeminiKey(): string {
  if (typeof window === "undefined") return ""
  return (localStorage.getItem("shotform_gemini_api_key") || "").trim()
}

/** 대본·사진 분석에 쓸 키가 하나라도 있는지 (OpenAI 우선, 실패하면 Gemini) */
export function hasTravelAiKey(): boolean {
  return Boolean(shotformOpenAiKey() || shotformGeminiKey())
}

async function postJson<T>(body: Record<string, unknown>): Promise<T> {
  const res = await fetch("/api/shotform/travel-shorts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  const data = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new Error(data.error || `요청 실패 (${res.status})`)
  return data
}

async function postTravelApi<T>(body: Record<string, unknown>): Promise<T> {
  const openaiApiKey = shotformOpenAiKey()
  const geminiApiKey = shotformGeminiKey()
  if (!openaiApiKey && !geminiApiKey) throw new Error(OPENAI_KEY_MISSING)
  return postJson<T>({ ...body, openaiApiKey, geminiApiKey })
}

/** 한국어 프로젝트 → 외국어 버전 새 프로젝트 (사진·효과음·순서는 그대로, 글과 목소리만 새로). 소리는 아직 없음 */
export async function localizeTravelProject(project: TravelProject, variant: TravelScriptVariant, lang: TravelLang): Promise<TravelProject> {
  const note = new Map(project.photos.map((p) => [p.id, p.note ?? ""]))
  const out = await postTravelApi<TravelLocalized>({
    action: "localize",
    lang: lang.id,
    info: project.info,
    headline: variant.headline,
    lines: variant.scenes.map((s) => ({ text: s.line.trim(), photo: note.get(s.photoId) })),
    publish: project.publish,
  })
  const fresh = newTravelProject(`[${lang.name}] ${project.name}`)
  const { voiceId } = project.voice
  // 타입캐스트 등 한국어 목소리는 외국어를 못 읽음
  const speaksAll = voiceId === TRAVEL_NO_VOICE || voiceId.startsWith(GEMINI_VOICE_PREFIX) || voiceId.startsWith("elevenlabs") || voiceId.startsWith(FISH_VOICE_PREFIX)
  return {
    ...project,
    id: fresh.id,
    name: fresh.name,
    createdAt: fresh.createdAt,
    updatedAt: fresh.updatedAt,
    step: "preview",
    sourceId: project.id,
    info: { ...project.info, region: out.region, priceText: localPrice(project.info.priceText, lang) },
    variants: [{ ...variant, headline: out.headline, scenes: variant.scenes.map((s, i) => ({ ...s, line: out.lines[i]!, badge: localSeasonNote(s.badge, lang.id) })) }],
    selectedVariant: 0,
    publish: { titles: out.titles, caption: out.caption, hashtags: out.hashtags, commentKeyword: out.keyword },
    voice: speaksAll ? project.voice : { ...project.voice, voiceId: fresh.voice.voiceId, style: undefined },
    audio: null,
    // 스튜디오 썸네일은 글자가 한국어로 박혀 있어 가져가지 않음
    thumb: undefined,
    ending: undefined,
    style: {
      ...(project.style ?? DEFAULT_TRAVEL_STYLE),
      lang: lang.id,
      coverText: undefined,
      ...(project.style?.cover === "custom" ? { cover: "hot" as const } : {}),
    },
  }
}

/** 사진이 많으면 작은 그림을 번호 붙여 한 장에 모아 AI 가 고름. AI 키가 없거나 실패하면 고르게 뽑음 */
async function chooseImportPhotos<T extends { url: string }>(all: T[]): Promise<T[]> {
  if (all.length <= TRAVEL_PICK_PHOTOS) return all
  const list = spreadIndexes(all.length, 60).map((i) => all[i]!)
  const spread = () => spreadIndexes(all.length, TRAVEL_PICK_PHOTOS).map((i) => all[i]!)
  if (!hasTravelAiKey()) return spread()
  try {
    const COLS = 8, W = 220, H = 165
    const canvas = document.createElement("canvas")
    canvas.width = COLS * W
    canvas.height = Math.ceil(list.length / COLS) * H
    const ctx = canvas.getContext("2d")!
    await Promise.all(
      list.map(async (p, i) => {
        const small = p.url.replace(/([?&]width=)\d+/, (_, key: string) => `${key}320`)
        const res = await fetch(`/api/shotform/image-proxy?url=${encodeURIComponent(small)}`).catch(() => null)
        const bmp = res?.ok ? await createImageBitmap(await res.blob()).catch(() => null) : null
        if (!bmp) return
        const x = (i % COLS) * W
        const y = Math.floor(i / COLS) * H
        const k = Math.min(W / bmp.width, H / bmp.height)
        ctx.drawImage(bmp, x, y, bmp.width * k, bmp.height * k)
        bmp.close()
        ctx.fillStyle = "#000"
        ctx.fillRect(x, y, 40, 26)
        ctx.fillStyle = "#ffe14d"
        ctx.font = "bold 20px sans-serif"
        ctx.fillText(String(i + 1), x + 6, y + 20)
      })
    )
    const { picks, bad } = await postTravelApi<{ picks: number[]; bad?: number[] }>({ action: "pickphotos", sheet: canvas.toDataURL("image/jpeg", 0.8), n: list.length })
    return parsePhotoPicks({ picks, bad }, list.length, TRAVEL_PICK_PHOTOS).map((i) => list[i]!)
  } catch {
    return spread()
  }
}

/** 쿠팡 트래블 링크 → 숙소 정보 + 사진 Blob (사진은 이미지 프록시로 받아 브라우저에 저장) */
export async function importCoupangTravel(
  url: string
): Promise<{ info: Partial<TravelInfo>; photos: TravelPhoto[] }> {
  const data = await postJson<{
    placeName: string
    region: string
    highlights: string
    photos: Array<{ url: string; role: TravelPhotoRole; note: string }>
    platform?: TravelInfo["platform"]
    priceText?: string
  }>({ action: "import", url: url.trim() })

  const chosen = await chooseImportPhotos(data.photos)
  const stamp = Date.now().toString(36)
  const downloaded = await Promise.all(
    chosen.map(async (p, i): Promise<TravelPhoto | null> => {
      const get = (u: string) => fetch(`/api/shotform/image-proxy?url=${encodeURIComponent(u)}`).catch(() => null)
      const big = largePhotoUrl(p.url)
      let res = await get(big)
      if (!res?.ok && big !== p.url) res = await get(p.url)
      if (!res?.ok) return null
      return { id: `cp-${stamp}-${i}`, blob: await res.blob(), role: p.role, note: p.note || undefined }
    })
  )
  const photos = downloaded.filter((p): p is TravelPhoto => p !== null)
  if (!photos.length) throw new Error("숙소 사진을 내려받지 못했습니다. 잠시 후 다시 시도해 주세요.")

  return {
    info: {
      placeName: data.placeName,
      region: data.region,
      highlights: data.highlights,
      bookingUrl: url.trim(),
      platform: data.platform ?? "coupang-travel",
      ...(data.priceText ? { priceText: data.priceText } : {}),
    },
    photos,
  }
}

/** 사진 역할·설명을 AI로 채우고, 얼굴·할인 글씨 사진은 빼고, 추천 순서로 재배열. sevenCut 이면 7장 공식으로 골라 담음 */
export async function classifyTravelPhotos(photos: TravelPhoto[], opts: { sevenCut?: boolean } = {}): Promise<TravelPhoto[]> {
  const payload = await Promise.all(
    photos.map(async (p) => ({ id: p.id, dataUrl: await photoToSmallDataUrl(p.blob) }))
  )
  const data = await postTravelApi<{ photos: Array<{ id: string; role: TravelPhotoRole; note: string; hook: number; motion?: string; focus?: number; skip?: string; time?: TravelPhoto["time"] }> }>(
    { action: "classify", photos: payload }
  )
  const byId = new Map(data.photos.map((p) => [p.id, p]))
  const usable = dropSkipped(photos, new Map(data.photos.map((p) => [p.id, p.skip])))
  const updated = usable.map((p) => {
    const hit = byId.get(p.id)
    if (!hit) return p
    // 쿠팡에서 받은 객실명 같은 사실 정보는 남기고, AI가 본 장면 설명을 덧붙임
    const note = p.note && hit.note && !p.note.includes(hit.note) ? `${p.note} · ${hit.note}` : hit.note || p.note
    return { ...p, role: hit.role, note, motionPrompt: hit.motion || p.motionPrompt, focusX: hit.focus ?? p.focusX, time: hit.time }
  })
  const hooks = new Map(data.photos.map((p) => [p.id, p.hook]))
  return dayToNight(opts.sevenCut ? pickSevenCuts(updated, hooks) : recommendPhotoOrder(updated, hooks))
}

/** 사진 → AI 에 보낼 작은 사진 묶음 */
async function photoPayload(photos: TravelPhoto[]) {
  return Promise.all(photos.map(async (p) => ({ id: p.id, role: p.role, note: p.note, time: p.time, dataUrl: await photoToSmallDataUrl(p.blob, 512, 0.7) })))
}

/**
 * maystudio shot-match: 문장마다 그 내용을 보여 주는 사진을 AI 가 보고 고름 (첫 장면 = 첫 문장 소구점 사진).
 * 맞는 사진이 없는 문장은 배정된 사진 얘기로 고쳐 씀.
 * 실패하면 대본 그대로
 */
async function matchTravelShots(photos: TravelPhoto[], variant: TravelScriptVariant): Promise<TravelScriptVariant> {
  try {
    const { picks, fixes } = await postTravelApi<{ picks: Record<string, number[]>; fixes?: Record<string, string> }>({
      action: "shotmatch",
      photos: await photoPayload(photos),
      scenes: variant.scenes,
    })
    const matched = applyTravelPicks(variant.scenes, picks, photos.map((p) => p.id), true)
    const byId = new Map(photos.map((p) => [p.id, p]))
    const motions = motionsForPhotos(matched.map((s) => byId.get(s.photoId)!))
    return { ...variant, scenes: matched.map((s, i) => ({ ...s, line: fixes?.[String(i + 1)] || s.line, motion: motions[i]! })) }
  } catch {
    return variant
  }
}

/** maystudio photo-prompts: 대본 줄과 사진을 같이 보고 사진마다 영상 움직임 한 줄 (영상 전체에 카메라 이동을 섞음) */
export async function writeTravelMotionPrompts(photos: TravelPhoto[], variant: TravelScriptVariant): Promise<Map<string, string>> {
  try {
    const { prompts } = await postTravelApi<{ prompts: Record<string, string> }>({
      action: "photoprompts",
      photos: await photoPayload(photos),
      scenes: variant.scenes,
    })
    return new Map(Object.entries(prompts))
  } catch {
    return new Map()
  }
}

/** 썸네일 문구 추천 (조회수 상위 썸네일 방식) */
export async function suggestCoverTexts(project: TravelProject, variant: TravelScriptVariant): Promise<CoverIdea[]> {
  const { ideas } = await postTravelApi<{ ideas: CoverIdea[] }>({
    action: "coverideas",
    info: project.info,
    script: variant.scenes.map((s) => s.line.replace(/\n/g, " ")).filter(Boolean).join(" "),
    notes: project.photos.map((p) => p.note ?? ""),
  })
  return ideas
}

/** 검수 메모(한국어) → 영어 지시 (실패하면 원문 그대로) */
export async function translateReviewNote(text: string): Promise<string> {
  if (!text.trim()) return ""
  try {
    return (await postTravelApi<{ text: string }>({ action: "translate", text })).text || text
  } catch {
    return text
  }
}

/**
 * 대본 3가지. 어느 길로 만들든 사진과 문장이 맞게: 분석 안 한 사진은 먼저 분석하고(안 하면 AI 가 짐작으로 씀),
 * 목소리 대본은 문장 순서로 쓰므로 문장마다 맞는 사진을 다시 고름. 설명이 채워진 photos 도 저장할 것
 */
export async function generateTravelScripts(
  source: TravelProject,
  angles?: TravelAngle[],
  frames?: string[]
): Promise<{ photos: TravelPhoto[]; variants: TravelScriptVariant[]; publish: TravelPublishMeta }> {
  let project = source
  if (source.photos.some((p) => !p.note || typeof p.focusX !== "number")) {
    const seen = new Map((await classifyTravelPhotos(source.photos).catch(() => [])).map((p) => [p.id, p]))
    // 사진 순서는 사용자가 정한 그대로
    project = { ...source, photos: source.photos.map((p) => seen.get(p.id) ?? p) }
  }
  const bgmOnly = project.voice.voiceId === TRAVEL_NO_VOICE
  const data = await postTravelApi<{
    variants: Array<{ angle: TravelAngle; frame?: string; headline: [string, string]; lines: string[] }>
    publish: TravelPublishMeta
  }>({
    action: "script",
    angles,
    frames,
    formula: project.formula,
    bgmOnly,
    info: project.info,
    photos: project.photos.map((p) => ({ id: p.id, role: p.role, note: p.note, time: p.time })),
  })
  const motions = motionsForPhotos(project.photos)
  const variants = data.variants.map((v) => ({
    angle: v.angle,
    ...(v.frame ? { frame: v.frame } : {}),
    headline: v.headline,
    scenes: project.photos.map((p, i) => ({ photoId: p.id, line: v.lines[i] ?? "", motion: motions[i]! })),
  }))
  const noteOf = new Map(project.photos.map((p) => [p.id, p.note ?? ""]))
  const timeOf = new Map(project.photos.map((p) => [p.id, p.time]))
  const withNotes = (v: TravelScriptVariant): TravelScriptVariant => ({
    ...v,
    scenes: (bgmOnly ? v.scenes : endAtNight(v.scenes, (id) => timeOf.get(id))).map((s) => {
      const badge = seasonNote(project.info.highlights, `${s.line} ${noteOf.get(s.photoId)}`)
      return badge ? { ...s, badge } : s
    }),
  })
  return {
    photos: project.photos,
    variants: (bgmOnly ? variants : await Promise.all(variants.map((v) => matchTravelShots(project.photos, v)))).map(withNotes),
    publish: data.publish,
  }
}

export const TRAVEL_AFFILIATE_DISCLOSURE =
  "이 게시물은 제휴 마케팅 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다."
