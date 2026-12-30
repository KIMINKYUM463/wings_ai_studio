/** AI 여행쇼핑숏폼 — 숙소·여행상품 사진 몇 장으로 세로 숏폼을 만드는 프로젝트 데이터 */

import type { ClipQuality, ClipWay } from "./clip-quality"
import type { TravelLangId } from "./langs.ts"
import type { MvpThumbnailDesign } from "../mvp-thumbnail-design.ts"
import type { TravelDepth } from "./depth-camera.ts"
import type { TravelWater } from "./water.ts"
import type { ClipShot } from "./clip-shot.ts"
import { isTravelFrame, type TravelFrameId } from "./frames.ts"
import { TRAVEL_FX_KINDS, TRAVEL_FX_MODES, type TravelFxMode, type TravelFxKind } from "./fx.ts"
import { subtitleChunks } from "./may/script.ts"
import { endsSentence, noPeriods } from "./caption-sync.ts"
export type TravelStep = "info" | "photos" | "script" | "template" | "voice" | "preview"

export const TRAVEL_STEPS: Array<{ id: TravelStep; label: string; description: string }> = [
  { id: "info", label: "숙소·상품", description: "이름·가격·링크" },
  { id: "photos", label: "사진", description: "업로드·AI 분류" },
  { id: "script", label: "대본", description: "후킹 3안" },
  { id: "template", label: "템플릿", description: "영상 디자인" },
  { id: "voice", label: "음성", description: "목소리 고르기" },
  { id: "preview", label: "완성", description: "미리보기·내보내기" },
]

export type TravelPlatform =
  | "coupang-travel"
  | "yeogi"
  | "yanolja"
  | "agoda"
  | "myrealtrip"
  | "klook"
  | "other"

export const TRAVEL_PLATFORMS: Array<{ id: TravelPlatform; label: string }> = [
  { id: "coupang-travel", label: "쿠팡 트래블" },
  { id: "yeogi", label: "여기어때" },
  { id: "yanolja", label: "야놀자" },
  { id: "agoda", label: "아고다" },
  { id: "myrealtrip", label: "마이리얼트립" },
  { id: "klook", label: "클룩" },
  { id: "other", label: "기타" },
]

export type TravelPhotoRole = "water" | "hero" | "room" | "unique" | "food" | "around"

export const TRAVEL_PHOTO_ROLES: Array<{ id: TravelPhotoRole; label: string; hint: string }> = [
  { id: "water", label: "물놀이", hint: "수영장·자쿠지·워터파크·스파처럼 첫 컷에 쓸 물놀이 장면" },
  { id: "hero", label: "시선 강탈", hint: "오션뷰·전경·야경처럼 압도적인 장면" },
  { id: "room", label: "객실", hint: "침대·욕실·창밖 뷰" },
  { id: "unique", label: "특정공간", hint: "루프탑·산책로·스파 등 차별 포인트" },
  { id: "food", label: "식사", hint: "조식·디너·라운지" },
  { id: "around", label: "주변", hint: "해변·관광지·이동 동선" },
]

/** 장면마다 다른 카메라 움직임 — 정지 사진을 영상처럼 */
export type TravelMotion = "push-in" | "pull-out" | "pan-left" | "pan-right" | "rise"

/** 이름은 보는 사람 기준 — pan-left 는 사진이 왼쪽으로 밀려 화면은 오른쪽을 훑음 */
export const TRAVEL_MOTIONS: Array<{ id: TravelMotion; label: string }> = [
  { id: "push-in", label: "다가가기" },
  { id: "pull-out", label: "멀어지기" },
  { id: "pan-left", label: "오른쪽으로" },
  { id: "pan-right", label: "왼쪽으로" },
  { id: "rise", label: "아래로" },
]

export const TRAVEL_SCENE_SECS = [1.5, 2, 2.5, 3, 4, 5, 6] as const

export type TravelPhoto = {
  id: string
  /** 정지 이미지 — 영상 클립이 있으면 그 첫 프레임 (AI 분류·썸네일용) */
  blob: Blob
  /** 작은 사진을 선명하게 한 것 (sharpen). 빈 Blob = 이미 커서 필요 없음 */
  sharp?: Blob
  /** 장면에서 재생할 움직이는 클립 (직접 올린 영상 또는 AI 영상화 결과) */
  video?: Blob
  role: TravelPhotoRole
  /** AI가 본 장면 한 줄 설명 */
  note?: string
  /** 사진을 찍은 때. 실내처럼 알 수 없으면 없음 */
  time?: "day" | "sunset" | "night"
  /** AI 영상화 때 이 사진에서 움직일 것 (영어 한 줄, 예: tubes drift slowly along the lazy river) */
  motionPrompt?: string
  /** 사용자가 직접 쓴 영상 프롬프트(한국어 가능). 있으면 AI가 고른 움직임 대신 이것을 씀 */
  userPrompt?: string
  /** 사용자가 고른 촬영. 없으면 앞뒤 사진과 겹치지 않게 자동 */
  userShot?: ClipShot
  /** 지금 AI 영상을 만들 때 실제로 쓴 촬영 */
  clipShot?: ClipShot
  /** 지금 AI 영상을 만든 방식 */
  clipQuality?: ClipQuality
  /** 세로로 자를 때 주인공(탕·침대·바다 등)의 가로 위치 0~1 — AI가 사진 분류 때 정함 */
  focusX?: number
  /** 물 자리 지도. '고급스럽게'에서 일렁임 */
  water?: TravelWater
  /** 주인공의 세로 위치 0~1 (카메라가 다가갈 자리) */
  focusY?: number
  /** 사용자가 직접 정한 위치면 AI 가 다시 분류해도 바꾸지 않음 */
  focusByUser?: boolean
  /** 입체 카메라용 깊이 지도 (depth-read 가 만듦) */
  depth?: TravelDepth
  /** AI 영상 검수: 다시 만들 표시와 고칠 점(review-fixes id)·메모 */
  review?: { redo?: boolean; fixes?: string[]; note?: string }
  /** AI 영상을 몇 번째로 만들었는지 (다시 만들면 2, 3…) */
  clipVersion?: number
  /** 원본과 다른 곳이 보여 숏폼에 넣지 않은 AI 영상. 사용자가 보고 쓸 수 있음 */
  heldVideo?: Blob
  /** 검수에서 걸린 이유 */
  clipNote?: string
  /** 새로 그리는 중인 Replicate 주문 번호. 창을 닫았다 열어도 돈 낸 그림을 이어서 받음 */
  redrawId?: string
  /** 새로 그린 그림을 쓰는 중이면 원래 사진과 그때의 자리 */
  original?: Pick<TravelPhoto, "blob" | "focusX" | "focusY" | "focusByUser">
  /** 새로 그렸지만 원본과 다른 곳이 보여 쓰지 않은 그림과 그 이유. 사용자가 보고 쓸 수 있음 */
  heldRedraw?: Blob
  redrawNote?: string
  /** 새로 그린 그림 대신 원래 사진을 쓰기로 직접 고름 */
  keepOriginal?: boolean
}

/** 화면에 그릴 그림: 선명하게 한 것이 있으면 그것 */
export const pictureOf = (p: Pick<TravelPhoto, "blob" | "sharp">): Blob => (p.sharp?.size ? p.sharp : p.blob)

export type TravelInfo = {
  placeName: string
  region: string
  platform: TravelPlatform
  bookingUrl: string
  /** 예: 1박 18만원대 */
  priceText: string
  /** 사용자가 아는 장점 (줄바꿈 구분) */
  highlights: string
  /** 영상·자막에서 숙소명·지역을 빼고 댓글로 유도 */
  hideName: boolean
  /** 레퍼런스 대본: 이 숙소로 조회수가 가장 높았던 릴스의 받아쓰기 (maystudio refScript) */
  refScript?: string
  /** 직접 다녀온 숙소면 경험담 말투, 아니면 추천 말투 */
  visited?: boolean
}

export type TravelScene = {
  photoId: string
  /** 나레이션 겸 자막 — 줄바꿈 = 자막 한 줄 */
  line: string
  motion: TravelMotion
  /** 직접 고른 장면 길이(초). 없으면 자동. 목소리가 더 길면 목소리 길이만큼 */
  sec?: number
  /** 직접 고른 효과음 번호("042"). "none" = 이 장면만 없음, 없으면 자동 */
  sfx?: string
  /** 자막 위에 작게 붙이는 안내 (예: 여름 시즌 운영) */
  badge?: string
}

export type TravelAngle =
  | "proof"
  | "condition"
  | "contrast"
  | "curiosity"
  | "empathy"
  | "numbers"
  | "twist"
  | "story"
  | "tip"
  | "price"
  | "compare"
  | "urgency"
  | "secret"
  | "sensory"
  | "target"
  | "reverse"
  | "anti"

/** 첫 3초 훅 접근 (maystudio 훅 라이브러리 + 반응 증명형). compare 는 예전 '비교형' 프로젝트 호환용 id */
export const TRAVEL_HOOK_ANGLES: Array<{ id: TravelAngle; label: string; description: string; example: string }> = [
  { id: "proof", label: "반응 증명형", description: "다른 채널에서 이미 터진 숫자로 멈추게", example: "릴스 조회수 120만, 그 숙소 여기예요" },
  { id: "condition", label: "조건형", description: "[상황]에는 무조건 여기", example: "아이랑 겨울 온천은 여기 가세요" },
  { id: "contrast", label: "대조형", description: "[숙소 유형]인데 [예상 밖의 것]에 진심", example: "한옥인데 노천탕에 진심인 곳" },
  { id: "curiosity", label: "궁금증형", description: "답을 숨기고 물어요", example: "여기가 국내라는 게 믿기세요?" },
  { id: "empathy", label: "공감형", description: "보는 사람의 지친 상황을 꺼내요", example: "요즘 너무 지쳤다면 여기 보세요" },
  { id: "numbers", label: "숫자형", description: "거리·시간·인원으로 선명하게", example: "서울에서 1시간, 눈 오는 노천탕" },
  { id: "twist", label: "반전형", description: "기대를 한 번 뒤집어요", example: "평범한 펜션인 줄 알았는데, 문을 열자마자" },
  { id: "story", label: "이야기형", description: "작은 사건으로 시작해요", example: "엄마 칠순 숙소 찾다가 대박인 곳 찾았어요" },
  { id: "tip", label: "귀띔형", description: "놓치면 아쉬운 걸 알려줘요", example: "강릉 가기 전에 이건 꼭 저장하세요" },
  { id: "price", label: "가격형", description: "가격 대비 퀄리티로 멈추게", example: "강릉에서 1박 8만원대? 이 퀄리티 실화" },
  { id: "compare", label: "해외비교형", description: "해외 같은데 국내라는 반전", example: "여기 몽골 아니고 한국이라고 합니다" },
  { id: "urgency", label: "긴급형", description: "지금 아니면 놓친다는 신호", example: "방 다 차기 전에 지금 저장하세요" },
  { id: "secret", label: "비밀형", description: "나만 아는 곳을 알려주는 느낌", example: "여기 아직 많이들 모르시더라고요" },
  { id: "sensory", label: "감각몰입형", description: "소리·온도·풍경으로 끌어들여요", example: "당장 물멍하러 떠나고 싶은 분들" },
  { id: "target", label: "타깃저격형", description: "딱 그 사람을 불러 세워요", example: "부모님 모시고 갈 곳 찾는다면" },
  { id: "reverse", label: "역설형", description: "가지 말라며 더 궁금하게", example: "여기 가지 마세요, 집에 오기 싫어져요" },
  { id: "anti", label: "안티형", description: "원래 하려던 선택을 멈추게 해요", example: "해외여행 예약 잠깐 멈추세요" },
]

/** 사진 7장 공식: 물놀이 3 · 특정공간 2 · 객실 2 */
export const SEVEN_CUT_SLOTS: Array<{ role: TravelPhotoRole; count: number }> = [
  { role: "water", count: 3 },
  { role: "unique", count: 2 },
  { role: "room", count: 2 },
]
export const SEVEN_CUT_SIZE = 7
/** 7장 공식 대본 3안: 안티형 · 감각몰입형 · 타깃저격형 */
/** 인스타 여행 릴스에서 많이 쓰는 훅 순서 (해외비교·공감·안티) */
export const SEVEN_CUT_ANGLES: TravelAngle[] = ["compare", "empathy", "anti"]

/**
 * 7장 공식으로 고르고 순서를 정함: 물놀이 2컷으로 시작 → 특정공간 → 객실 → 남은 물놀이로 마무리.
 * 물놀이 칸이 비면 시선 강탈 사진, 그래도 모자라면 남은 사진 중 점수 높은 것으로 채움.
 */
export function pickSevenCuts<T extends { id: string; role: TravelPhotoRole }>(photos: T[], hookById: Map<string, number>): T[] {
  const score = (p: T) => hookById.get(p.id) ?? 5
  const byScore = (list: T[]) => [...list].sort((a, b) => score(b) - score(a))
  const used = new Set<string>()
  const take = (list: T[], n: number) => {
    const out = list.filter((p) => !used.has(p.id)).slice(0, n)
    out.forEach((p) => used.add(p.id))
    return out
  }
  const ofRole = (role: TravelPhotoRole) => byScore(photos.filter((p) => p.role === role))
  const water = take(ofRole("water"), 3)
  water.push(...take(ofRole("hero"), 3 - water.length))
  const unique = take(ofRole("unique"), 2)
  const room = take(ofRole("room"), 2)
  const filler = take(byScore(photos), Math.max(0, SEVEN_CUT_SIZE - water.length - unique.length - room.length))
  const [w0, w1, ...wRest] = water
  return [w0, w1, ...unique, ...room, ...filler, ...wRest].filter((p): p is T => p !== undefined)
}

export const TRAVEL_ANGLE_LABELS = Object.fromEntries(TRAVEL_HOOK_ANGLES.map((a) => [a.id, a.label])) as Record<TravelAngle, string>

/** 실제 반응 기록(지도에서 고른 숙소) 한 줄: "다른 채널 릴스 N개 · 누적 조회수 X회 · 댓글 Y개" */
export const STAY_PROOF_PATTERN = /다른 채널 릴스 [\d,]+개 · 누적 조회수 [^·\n]+회/

/** 링크로 가져온 정보를 합치되, 지도에서 고른 숙소의 이름·지역·반응 기록은 지킴 */
export function mergeImportedInfo(current: TravelInfo, imported: Partial<TravelInfo>): TravelInfo {
  const proof = current.highlights.split("\n").find((l) => STAY_PROOF_PATTERN.test(l))
  const merged = { ...current, ...imported }
  if (!proof) return merged
  return {
    ...merged,
    placeName: current.placeName || merged.placeName,
    region: current.region || merged.region,
    highlights: [proof, imported.highlights].filter(Boolean).join("\n"),
  }
}

/** 입력한 정보로 먼저 골라 둘 훅 3개 */
export function recommendHookAngles(info: Pick<TravelInfo, "highlights" | "hideName">): TravelAngle[] {
  const picks: TravelAngle[] = []
  if (STAY_PROOF_PATTERN.test(info.highlights)) picks.push("proof")
  picks.push(info.hideName ? "curiosity" : "twist", "condition", "secret")
  return [...new Set(picks)].slice(0, 3)
}

export type TravelScriptVariant = {
  angle: TravelAngle
  /** 목소리 영상: maystudio 대본 유형 (lib/travel-shorts/may/script SCRIPT_FRAMES) */
  frame?: string
  /** 화면 상단 고정 두 줄 */
  headline: [string, string]
  scenes: TravelScene[]
}

export type TravelPublishMeta = {
  titles: string[]
  caption: string
  hashtags: string[]
  /** 댓글로 받을 단어 */
  commentKeyword: string
}

export type TravelVoiceSettings = {
  voiceId: string
  /** 피쉬 오디오 목소리 이름 (목록을 다시 안 불러와도 보이게) */
  voiceLabel?: string
  /** 타입캐스트 말투 */
  style?: string
  speed: number
  bgmId: string
  bgmVolume: number
  /** voiceId 가 TRAVEL_NO_VOICE 일 때 영상 길이(초) */
  lengthSec?: number
}

/** 나레이션 없이 배경음만 */
export const TRAVEL_NO_VOICE = "none"
export const TRAVEL_LENGTH_PRESETS = [12, 20, 40] as const

/**
 * 나레이션 없이 배경음만 — 장면을 목표 길이에 나눔 (장면이 많으면 minSec 만큼은 보여 줌).
 * 시간이 넉넉하면 첫 장면(훅)은 짧게, 마지막 장면(댓글 유도)은 길게
 */
export function equalSceneTimes(count: number, totalSec: number, minSec: number): Array<[number, number]> {
  const len = Math.max(minSec, totalSec / Math.max(1, count))
  const weights = Array.from({ length: count }, (_, i) => (count < 3 ? 1 : i === 0 ? 0.8 : i === count - 1 ? 1.3 : 1))
  const unit = (len * count) / weights.reduce((a, b) => a + b, 0)
  const lens = unit * 0.8 >= minSec * 0.95 ? weights.map((w) => w * unit) : weights.map(() => len)
  let t = 0
  return lens.map((l) => [t, (t += l)] as [number, number])
}

/** 길이를 직접 고른 장면만 바꾸고 시간표를 다시 이어 붙임 */
export function withSceneSecs(times: Array<[number, number]>, scenes: TravelScene[]): Array<[number, number]> {
  let t = 0
  return times.map(([a, b], i) => [t, (t += scenes[i]?.sec ?? b - a)] as [number, number])
}

/** 자막 한 조각과 그 말이 시작되는 시각 (장면 안 상대 초) */
export type CaptionCue = { text: string; at: number }

export type TravelAudio = {
  blob: Blob
  /** 배경음악을 섞기 전 목소리만. 예전에 만든 소리와 목소리 없는 영상에는 없음 */
  voiceBlob?: Blob
  /** 장면별 [시작, 끝] 초 */
  sceneTimes: Array<[number, number]>
  /** 장면마다 목소리에서 잰 자막 시각. 예전에 만든 소리에는 없음 */
  cues?: CaptionCue[][]
  durationSec: number
  /** 제미나이 한도가 끝나 다른 모델로 읽음. 장면 하나만 다시 읽을 때도 같은 모델을 써야 목소리가 안 섞임 */
  backupVoice?: boolean
  /** 어떤 대본으로 만들었는지 — 대본이 바뀌면 다시 생성 안내 */
  scriptKey: string
}

export type TravelProject = {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  step: TravelStep
  info: TravelInfo
  photos: TravelPhoto[]
  /** 가져왔지만 영상에 안 쓰는 사진 (사진 단계에서 다시 넣을 수 있음) */
  sparePhotos?: TravelPhoto[]
  /** 새로 가져온 사진을 AI 가 아직 배치하지 않음 */
  arrangePending?: boolean
  variants: TravelScriptVariant[]
  selectedVariant: number
  publish: TravelPublishMeta | null
  voice: TravelVoiceSettings
  audio: TravelAudio | null
  adLabel: boolean
  /** 없으면 DEFAULT_TRAVEL_STYLE (예전 프로젝트) */
  style?: TravelStyle
  /** "seven" = 사진 7장 공식으로 만든 프로젝트 (대본을 다시 써도 같은 흐름) */
  formula?: "seven"
  /** 외국어 버전이면 원본(한국어) 프로젝트 id */
  sourceId?: string
  /** AI 영상에 사람(커플·가족·손) 등장 연출 허용 */
  animatePeople?: boolean
  /** 사진을 움직이는 방식 (무료 효과 · AI 영상 단계) */
  clipWay?: ClipWay
  /** 사진을 새로 그리는 모델 */
  redrawQuality?: import("./redraw").RedrawQuality
  /** 썸네일 스튜디오에서 만든 그림과, 다시 열어 고칠 때 쓰는 편집 상태 */
  thumb?: { image: Blob; design: MvpThumbnailDesign; photoId?: string }
  /** 마지막 장면 안내 문구. ?? 자리에 댓글 키워드가 들어감. "" = 안 띄움, 없으면 기본 안내 */
  ending?: string
  /** 마지막에 시청자에게 부탁할 말 (대본 쓰기 전에 고름) */
  cta?: import("./cta").TravelCta
  /** 썸네일을 영상 맨 앞 한 장면(0.01초)으로 넣기 */
  coverFirst?: boolean
  /** 라이트판에서 만든 프로젝트 — 같은 화면을 간단하게 보여 줌 */
  lite?: true
}

/** 채널 스타일 — 자막 글꼴·위치·전환·카메라 세기를 한 번에 정함 (maystudio 6종) */
export type TravelLookId = "clean" | "jinny" | "runbi" | "may" | "emotional" | "deal" | "luxury"

export const TRAVEL_LOOKS: Array<{ id: TravelLookId; label: string; description: string }> = [
  { id: "clean", label: "클린 릴스형", description: "굵은 고딕 · 부드러운 그림자 · 진행바 없이 깔끔" },
  { id: "deal", label: "가성비 특가", description: "굵은 고딕 · 외곽선 · 밀어내는 전환" },
  { id: "emotional", label: "감성 스테이", description: "명조체 · 페이드 · 느린 카메라" },
  { id: "luxury", label: "럭셔리 호캉스", description: "얇은 고딕 · 골드 · 와이프 전환" },
  { id: "jinny", label: "감성 말자막", description: "말하듯 끊기는 명조 말자막 · 컷 편집" },
  { id: "runbi", label: "빠른 컷 말자막", description: "굵은 고딕 말자막 · 빠른 컷" },
  { id: "may", label: "굵은 테두리 말자막", description: "콘콘체 96px · 두꺼운 검정 외곽선" },
]

export type TravelFontId = "gothic" | "display" | "serif" | "konkon" | "gmarket" | "aggro" | "tmon" | "dohyeon"

export const TRAVEL_FONTS: Array<{ id: TravelFontId; label: string }> = [
  { id: "gothic", label: "프리텐다드" },
  { id: "display", label: "검은고딕" },
  { id: "gmarket", label: "지마켓 산스" },
  { id: "aggro", label: "어그로체" },
  { id: "tmon", label: "몬소리체" },
  { id: "dohyeon", label: "도현체" },
  { id: "serif", label: "명조체" },
  { id: "konkon", label: "콘콘체" },
]

/** 자막 크기 배율·세로 위치(0 위 ~ 1 아래) 허용 범위 — 화면 슬라이더와 서버 검증이 같이 씀 */
export const TRAVEL_CAPTION_SCALE = { min: 0.6, max: 1.5 }
export const TRAVEL_CAPTION_Y = { min: 0.25, max: 0.8 }
/** 자막 검정 테두리 굵기 (1080 기준) */
export const TRAVEL_CAPTION_STROKE = { min: 0, max: 36 }

export type TravelStyle = {
  look: TravelLookId
  /** 아래 넷은 사용자가 따로 고른 값. 없으면 look 기본값 */
  font?: TravelFontId
  captionScale?: number
  captionY?: number
  captionStroke?: number
  captionColor?: string
  /** true = 수영장·불멍 같은 핵심 단어에 색을 안 입힘 */
  plainCaption?: boolean
  /** 상단 둘째 줄 색. 빈 문자열 = 스타일 기본색 */
  accent: string
  /** 화면 아래 채널 이름 (예: @trip.wings). 빈 문자열 = 안 넣음 */
  handle: string
  /** 장면 전환 휙·첫 장면 쿵·마지막 딩 */
  sfx: boolean
  /** 커버(썸네일) 디자인. 없으면 "auto" */
  cover?: TravelCoverId
  /** 썸네일만 따로: 문구 두 줄(빈 줄이면 상단 문구)·사진·글꼴 */
  coverText?: [string, string]
  coverPhotoId?: string
  coverFont?: TravelFontId
  /** 외국어 버전이면 그 나라 말 — 글꼴과 화면 고정 문구(광고·댓글 안내)가 바뀜 */
  lang?: TravelLangId
  /** 위아래 여백 틀: 위 여백에 제목 두 줄, 가운데 4:5 사진. 없으면 꽉 찬 화면 */
  band?: "black" | "white"
  /** 마지막에 고른 영상 템플릿 (templates.ts). 자막만 고쳐도 무엇을 골랐는지 남음 */
  template?: string
  /** 템플릿 화면 틀 (frames.ts). 있으면 band 보다 먼저 */
  frame?: TravelFrameId
  /** 자동 화면 효과. 없으면 DEFAULT_TRAVEL_FX */
  fx?: TravelFxMode
  /** '한 가지만'에서 고른 효과 */
  fxKind?: TravelFxKind
  /** 전환 조합 번호 */
  fxTurn?: number
  /** true = 화면 오른쪽 위 지역 이름을 안 띄움 (대본·제목은 그대로) */
  hideRegion?: boolean
  /** true = 입체 카메라를 끄고 사진을 평평하게 움직임 */
  flat?: boolean
  /** 채널 로고 (작은 PNG/JPEG data URL). 왼쪽 위에 들어감 */
  logo?: string
}

/** 서버 렌더가 받은 글꼴·자막 값 검증 — 모르는 값은 버리고 숫자는 범위 안으로 */
export function readCaptionStyle(raw: any): Pick<TravelStyle, "font" | "captionScale" | "captionY" | "captionStroke" | "captionColor" | "plainCaption" | "band" | "frame" | "fx" | "fxKind" | "fxTurn"> {
  const within = (v: unknown, r: { min: number; max: number }) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(r.max, Math.max(r.min, v)) : undefined
  return {
    font: TRAVEL_FONTS.find((f) => f.id === raw?.font)?.id,
    captionScale: within(raw?.captionScale, TRAVEL_CAPTION_SCALE),
    captionY: within(raw?.captionY, TRAVEL_CAPTION_Y),
    captionStroke: within(raw?.captionStroke, TRAVEL_CAPTION_STROKE),
    captionColor: /^#[0-9a-f]{6}$/i.test(raw?.captionColor) ? raw.captionColor : undefined,
    ...(raw?.plainCaption === true ? { plainCaption: true } : {}),
    ...(raw?.band === "black" || raw?.band === "white" ? { band: raw.band } : {}),
    ...(isTravelFrame(raw?.frame) ? { frame: raw.frame } : {}),
    ...(TRAVEL_FX_MODES.some((m) => m.id === raw?.fx) ? { fx: raw.fx } : {}),
    ...(TRAVEL_FX_KINDS.some((k) => k.id === raw?.fxKind) ? { fxKind: raw.fxKind } : {}),
    ...(Number.isInteger(raw?.fxTurn) && raw.fxTurn > 0 && raw.fxTurn < 1000 ? { fxTurn: raw.fxTurn } : {}),
  }
}

export type TravelCoverId =
  // custom = 썸네일 스튜디오에서 만든 그림 (project.thumb)
  | "custom" | "auto" | "bold" | "magazine" | "card" | "price" | "frame" | "split" | "may"
  | "hot" | "hotTop" | "hotPrice" | "hotLow"
  | "band" | "highlight" | "bubble" | "polaroid" | "duo" | "grid" | "ticket" | "memo"

export const TRAVEL_COVERS: Array<{ id: TravelCoverId; label: string; hot?: boolean }> = [
  // 앞 4종은 조회수 상위 숙소 릴스 썸네일에서 실제로 본 틀 (docs/travel-shorts-thumbnail-2026-12.md)
  { id: "hot", label: "기울인 두 줄", hot: true },
  { id: "hotTop", label: "윗줄 크게", hot: true },
  { id: "hotPrice", label: "숫자 노랑", hot: true },
  { id: "hotLow", label: "아래 두 줄", hot: true },
  { id: "auto", label: "스타일 따라" },
  { id: "bold", label: "큰 글씨" },
  { id: "magazine", label: "매거진" },
  { id: "card", label: "카드" },
  { id: "price", label: "가격 강조" },
  { id: "frame", label: "액자" },
  { id: "split", label: "반반" },
  { id: "may", label: "둥근 큰 글씨" },
  { id: "band", label: "색 띠" },
  { id: "highlight", label: "형광 상자" },
  { id: "bubble", label: "말풍선" },
  { id: "polaroid", label: "폴라로이드" },
  { id: "duo", label: "사진 두 장" },
  { id: "grid", label: "사진 네 장" },
  { id: "ticket", label: "탑승권" },
  { id: "memo", label: "메모지" },
]

export const DEFAULT_TRAVEL_STYLE: TravelStyle = { look: "deal", accent: "", handle: "", sfx: true }

export const EMPTY_TRAVEL_INFO: TravelInfo = {
  placeName: "",
  region: "",
  platform: "coupang-travel",
  bookingUrl: "",
  priceText: "",
  highlights: "",
  hideName: false,
}

export const DEFAULT_TRAVEL_VOICE: TravelVoiceSettings = {
  voiceId: "gemini-Sulafat",
  speed: 1.1,
  bgmId: "ssul-1",
  bgmVolume: 30,
}

export const TRAVEL_MAX_PHOTOS = 10
/** 링크에서 자동으로 고를 사진 수 — 20초 안팎 영상에서 한 장이 2~3초씩 보임 */
export const TRAVEL_PICK_PHOTOS = 8
/** 인스타그램이 게시글 하나에 받는 해시태그 수 */
export const TRAVEL_MAX_HASHTAGS = 5

export function newTravelProject(name: string): TravelProject {
  const now = Date.now()
  return {
    id: `travel-${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    createdAt: now,
    updatedAt: now,
    step: "info",
    info: { ...EMPTY_TRAVEL_INFO },
    photos: [],
    variants: [],
    selectedVariant: 0,
    publish: null,
    voice: { ...DEFAULT_TRAVEL_VOICE },
    audio: null,
    adLabel: true,
    style: { ...DEFAULT_TRAVEL_STYLE, cover: "hot", fx: "cinema" },
  }
}

export function selectedTravelScript(project: TravelProject): TravelScriptVariant | null {
  return project.variants[project.selectedVariant] ?? project.variants[0] ?? null
}

/** 음성이 지금 대본으로 만들어졌는지 판별용 키 */
export function travelScriptKey(variant: TravelScriptVariant | null): string {
  if (!variant) return ""
  return variant.scenes.map((s) => `${sceneKeyHead(s)}:${s.line}`).join("|")
}

const sceneKeyHead = (s: TravelScene) => (s.sec ? `${s.photoId}@${s.sec}` : s.photoId)

/** 목소리가 실제로 읽은 장면별 글. 사진 순서나 길이가 바뀌어 장면이 안 맞으면 null */
export function voicedLines(audio: TravelAudio, variant: TravelScriptVariant): string[] | null {
  if (audio.sceneTimes.length !== variant.scenes.length) return null
  const spans: Array<[number, number]> = []
  let from = 0
  for (const [i, s] of variant.scenes.entries()) {
    const head = `${i ? "|" : ""}${sceneKeyHead(s)}:`
    const at = audio.scriptKey.indexOf(head, from)
    if (i ? at < 0 : at !== 0) return null
    from = at + head.length
    spans.push([at, from])
  }
  return spans.map(([, start], i) => audio.scriptKey.slice(start, spans[i + 1]?.[0]))
}

/** 음성을 만든 뒤 자막 글만 고쳤는지 (사진 순서·길이는 그대로) — 그러면 목소리를 그대로 쓸 수 있음 */
export const onlyCaptionsChanged = (audio: TravelAudio | null, variant: TravelScriptVariant | null): boolean =>
  Boolean(audio && variant && voicedLines(audio, variant))

/** 말자막 한 조각 최대 글자 수(공백 제외) — 이보다 길면 글자를 줄여야 한 줄에 들어가서 작아 보임 */
export const CAPTION_CHUNK_MAX = 10
const CAPTION_CHUNK_TINY = 4
/** 짧은 조각을 붙여도 한 줄에 들어가는 길이 */
const CAPTION_LINE_MAX = 12
const chars = (s: string) => s.replace(/\s/g, "").length

/** 외국어 한 줄 → 조각. 라틴 글자는 한글 반 폭으로 세고, 띄어쓰기 없는 일본어·중국어도 단어 중간은 안 끊음 */
function foreignChunks(row: string): string[] {
  const width = (s: string) => [...s].reduce((n, c) => n + (/[\u3000-\u9fff\uff00-\uffef]/.test(c) ? 1 : 0.5), 0)
  const cjk = /[\u3040-\u30ff\u4e00-\u9fff]/.test(row)
  const words: string[] = []
  if (cjk) {
    for (const s of new Intl.Segmenter("ja", { granularity: "word" }).segment(row)) {
      // 문장부호와 조사·어미(히라가나 조각)는 앞말에 붙임
      if (words.length && (!s.isWordLike || /^[\u3040-\u309f]{1,3}$/.test(s.segment))) words[words.length - 1] += s.segment
      else words.push(s.segment)
    }
  } else words.push(...row.split(/\s+/))
  const out: string[] = []
  for (const w of words) {
    const prev = out[out.length - 1]
    const joined = prev === undefined ? w : cjk ? prev + w : `${prev} ${w}`
    // 쉼표·마침표 뒤는 새 조각
    if (prev !== undefined && (width(joined) > CAPTION_CHUNK_MAX + 0.5 || (/[,.!?、。，！？]$/.test(prev) && width(prev) >= 5))) out.push(w)
    else out[Math.max(0, out.length - 1)] = joined
  }
  return out
}

const isHangul = (s: string) => /[가-힣]/.test(s)
/** 화면에서 차지하는 폭 어림 (한글 한 자 = 1) */
const captionWidth = (s: string) => (isHangul(s) ? chars(s) : [...s].reduce((n, c) => n + (/[\u3000-\u9fff\uff00-\uffef]/.test(c) ? 1 : 0.5), 0))

/** 장면 대본 → 차례로 띄울 한 줄짜리 조각들 (줄바꿈마다, 길면 어절 단위로, 너무 짧은 조각은 한 줄에 들어가면 붙임) */
export function splitCaption(line: string): string[] {
  const out: string[] = []
  for (const row of noPeriods(line).split("\n").map((r) => r.trim()).filter(Boolean)) {
    // 긴 줄은 maystudio 자막 끊기(조사·어미 뒤에서 끊고 「먹을 / 수」「딱 / 좋은」은 안 끊음)
    const pieces = !isHangul(row) ? foreignChunks(row) : chars(row) > CAPTION_CHUNK_MAX ? subtitleChunks(row, CAPTION_CHUNK_MAX) : [row]
    for (const p of pieces) {
      const prev = out[out.length - 1]
      if (prev === undefined) {
        out.push(p)
        continue
      }
      const joined = `${prev}${/[\u3040-\u30ff\u4e00-\u9fff]/.test(prev) ? "" : " "}${p}`
      const tiny = Math.min(captionWidth(prev), captionWidth(p)) <= CAPTION_CHUNK_TINY
      if (tiny && captionWidth(joined) <= CAPTION_LINE_MAX && !endsSentence(prev)) out[out.length - 1] = joined
      else out.push(p)
    }
  }
  return out
}

/**
 * 목소리에서 잰 시각이 없을 때의 어림: 조각마다 [시작, 끝] (장면 안 상대 초). 글자 수에 비례해 나누되 조각당 minSec 이상,
 * 마지막 장면의 마지막 조각(행동 유도)은 lastMinSec 이상 보이게. 시간이 모자라면 최소 시간을 줄임
 */
export function captionChunkTimes(
  chunks: string[],
  sceneSec: number,
  opts: { minSec?: number; lastMinSec?: number } = {}
): Array<{ text: string; start: number; end: number }> {
  const list = chunks.length ? chunks : [""]
  const want = opts.minSec ?? 0.8
  const wantLast = opts.lastMinSec ?? want
  const squeeze = Math.min(1, sceneSec / (want * (list.length - 1) + wantLast))
  const minSec = want * squeeze
  const lastMin = wantLast * squeeze
  const total = Math.max(1, list.reduce((n, c) => n + chars(c), 0))
  const lastLen =
    list.length > 1
      ? Math.min(sceneSec - minSec * (list.length - 1), Math.max(lastMin, (sceneSec * chars(list[list.length - 1]!)) / total))
      : sceneSec
  const head = list.slice(0, -1)
  const headSec = sceneSec - (list.length > 1 ? lastLen : 0)
  const headChars = Math.max(1, head.reduce((n, c) => n + chars(c), 0))
  let t = 0
  const out = head.map((text) => {
    const len = Math.max(minSec, (headSec * chars(text)) / headChars)
    const span = { text, start: t, end: t + len }
    t += len
    return span
  })
  // 최소 시간 때문에 넘친 만큼은 비율대로 다시 줄여 장면 안에 맞춤
  if (head.length && t > headSec) {
    const k = headSec / t
    out.forEach((s) => ((s.start *= k), (s.end *= k)))
    t = headSec
  }
  out.push({ text: list[list.length - 1]!, start: list.length > 1 ? t : 0, end: sceneSec })
  return out
}
