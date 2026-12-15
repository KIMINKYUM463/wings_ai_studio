import { NextResponse, type NextRequest } from "next/server"
import { photoLabel } from "@/lib/travel-shorts/caption-marks"
import type { TravelPhoto, TravelScene } from "@/lib/travel-shorts/types"
import type {
  TravelAngle,
  TravelInfo,
  TravelPhotoRole,
  TravelPublishMeta,
} from "@/lib/travel-shorts/types"
import { STAY_PROOF_PATTERN, TRAVEL_HOOK_ANGLES, TRAVEL_MAX_HASHTAGS, TRAVEL_MAX_PHOTOS, TRAVEL_PICK_PHOTOS, TRAVEL_PHOTO_ROLES } from "@/lib/travel-shorts/types"
import { fetchCoupangTravelProduct } from "@/lib/travel-shorts/coupang-travel"
import {
  MAY_POLISH_PROMPT,
  CLAUDE_STYLE_SYSTEM_PROMPT,
  MAY_CAPTION_SYSTEM,
  MAY_COVER_SYSTEM,
  mayShortenPrompt,
  scriptLengthRule,
  scriptRange,
  SCRIPT_FRAMES,
  buildMayUserPrompt,
  cleanCoverText,
  cleanScript,
  commentLines,
  defaultFrames,
  distributeScript,
  fillScenes,
  opensLikeFrame,
  pickKeyword,
  scriptChars,
  UNVISITED_PROMPT,
  claimsVisit,
  notVisitedTone,
  tidyMayText,
  type ScriptFrame,
} from "@/lib/travel-shorts/may/script"
import { PHOTO_PICK_PROMPT } from "@/lib/travel-shorts/photo-pick"
import { LOCALIZE_PROMPT, getTravelLang, parseLocalized } from "@/lib/travel-shorts/langs"
import { COVER_IDEAS_SYSTEM, parseCoverIdeas } from "@/lib/travel-shorts/cover-ideas"
import { SHOT_LINE_RULES, SHOT_MATCH_PROMPT, parseLineFixes, parseShotPicks, shotMatchInputs } from "@/lib/travel-shorts/may/shot-match"
import { CLIP_SCENE_PROMPT, CLIP_SHOT_PROMPT, parseClipScene, parseClipShot, type ClipShot } from "@/lib/travel-shorts/clip-shot"
import { CLIP_CHECK_FRAMES, CLIP_CHECK_PROMPT, parseClipCheck } from "@/lib/travel-shorts/clip-check"
import { detectTravelPlatform, fetchGenericTravelProduct } from "@/lib/travel-shorts/generic-travel"

const ROLE_IDS = TRAVEL_PHOTO_ROLES.map((r) => r.id)
const DEFAULT_ANGLES: TravelAngle[] = ["twist", "condition", "secret"]

type ImportBody = { action: "import"; url?: string; openaiApiKey?: undefined }

type AiKeys = { openai?: string; gemini?: string }

/** maystudio shot-match(문장↔사진) — 사진을 보고 고름 */
type MediaBody = {
  action: "shotmatch"
  openaiApiKey?: string
  geminiApiKey?: string
  photos?: Array<{ id: string; dataUrl: string; role: TravelPhotoRole; note?: string; time?: TravelPhoto["time"] }>
  scenes?: TravelScene[]
}

type ClipPlanBody = { action: "clipshot" | "clipscene"; openaiApiKey?: string; geminiApiKey?: string; image?: string; role?: TravelPhotoRole; note?: string; fixedX?: number; shot?: ClipShot }
type ClipCheckBody = { action: "clipcheck"; openaiApiKey?: string; geminiApiKey?: string; photo?: string; frames?: string[] }
type WaterPointsBody = { action: "waterpoints"; openaiApiKey?: string; geminiApiKey?: string; photo?: string; note?: string }
/** 번호 붙인 사진 모음 한 장 → 쓸 사진 번호(1부터) */
type PickPhotosBody = { action: "pickphotos"; openaiApiKey?: string; geminiApiKey?: string; sheet?: string; n?: number }

/** 한국어 대본 → 외국어 버전 문구 */
type LocalizeBody = {
  action: "localize"
  openaiApiKey?: string
  geminiApiKey?: string
  lang?: string
  info?: TravelInfo
  headline?: [string, string]
  lines?: Array<{ text: string; photo?: string }>
  publish?: TravelPublishMeta | null
}

/** 검수 메모(한국어) → 영상 AI 에 붙일 영어 지시 한 줄 */
type TranslateBody = { action: "translate"; openaiApiKey?: string; geminiApiKey?: string; text?: string }

type CoverIdeasBody = {
  action: "coverideas"
  openaiApiKey?: string
  geminiApiKey?: string
  info?: TravelInfo
  script?: string
  notes?: string[]
}

type ClassifyBody = {
  action: "classify"
  openaiApiKey?: string
  geminiApiKey?: string
  photos?: Array<{ id: string; dataUrl: string }>
}

type ScriptBody = {
  action: "script"
  openaiApiKey?: string
  geminiApiKey?: string
  info?: TravelInfo
  photos?: Array<{ id: string; role: TravelPhotoRole; note?: string; time?: TravelPhoto["time"]; clip?: boolean }>
  angles?: string[]
  /** "seven" = 사진 7장 공식 흐름 */
  formula?: string
  /** 나레이션 없이 배경음만 — 자막으로만 읽히니 더 짧게 */
  bgmOnly?: boolean
  /** 목소리 영상: maystudio 대본 유형(SCRIPT_FRAMES) — 버전마다 하나 */
  frames?: string[]
}

const CLASSIFY_SYSTEM = `너는 숙소·여행 숏폼 편집자다. 사진마다 역할을 하나 고르고, 영상 첫 컷으로 얼마나 눈길을 끄는지 점수를 매긴다.
역할: water(수영장·자쿠지·워터파크·유수풀·스파 등 물놀이), hero(바다뷰·전경·야경 등 압도적인 장면), room(객실·욕실), unique(그 숙소만의 시설·공간), food(식사·카페), around(주변 풍경·관광지)
focus: 이 사진을 세로 9:16 화면(가로의 약 1/3)으로 자를 때 주인공(탕·수영장·침대·바다 등 note 의 대상)이 통째로 가운데 오는 가로 위치. 0=왼쪽 끝, 1=오른쪽 끝. 기둥·벽·빈 정원보다 주인공 우선.
focusY: 같은 주인공의 세로 위치. 0=맨 위, 1=맨 아래.
motion: 이 사진을 영상으로 만들 때 사진 속에서 실제로 움직일 것 2~3가지와 그 움직임을 영어 한 문장(25단어 안)으로. 실제로 그 자리에서 찍은 것처럼 자연스러운 움직임만 쓴다(예: steam rises off the pool and drifts across the deck, bamboo sways in the breeze, lantern light shimmers on the water). 건물·가구·사람은 움직이지 않는다. 사진에 보이는 것만 쓰고, 카메라 움직임은 쓰지 않는다. 사람·물건·낙엽·떠다니는 입자를 새로 넣지 않는다.
skip: 영상에 쓰면 안 되는 사진이면 이유를 적고, 괜찮으면 "". text=할인·가격·이벤트·안내 글씨나 큰 로고가 사진 위에 박힘, 배너·지도·평면도. face=사람 얼굴을 알아볼 수 있음(멀리 있거나 뒷모습이면 괜찮다). dull=변기가 보이는 화장실, 주차장, 빈 복도·엘리베이터. 간판이나 건물에 원래 붙어 있는 글씨는 괜찮다.
time: 바깥이 보이는 사진이면 하늘과 빛으로 day(낮)·sunset(노을·해 질 무렵)·night(밤) 중 하나, 바깥이 안 보이는 실내면 "".
JSON만 출력:
{"photos":[{"id":"입력 id 그대로","role":"water|hero|room|unique|food|around","note":"보이는 것 한 줄(20자 이내, 사실만)","hook":1~10,"focus":0~1(사진마다 주인공의 실제 가로 위치를 보고 소수 둘째 자리까지),"focusY":0~1,"motion":"one English sentence","skip":"|text|face|dull","time":"|day|sunset|night"}]}`

const SCRIPT_SYSTEM = `너는 한국 숏폼(릴스·쇼츠) 여행 제휴 마케터다. 사진 순서대로 장면마다 나레이션 한 마디를 쓴다.
규칙:
- 장면 수 = 사진 수, 순서 그대로. line은 소리 내어 읽는 말이자 자막이다.
- line은 1~2줄(줄바꿈 \\n), 한 줄 16자 이내. 반드시 해요체(~요, ~예요, ~거든요). 반말 금지.
- 사진 설명을 그대로 읽지 말고, 그곳에 있는 사람이 느낄 장면·이득으로 말한다.
- 흐름: 1번 훅 → 가장 센 장면(시설·뷰) → 객실·디테일 → 이곳에서 보내는 시간의 낭만 → 마지막 장면 CTA.
- 1번 장면은 3초 안에 스크롤을 멈추게 하는 한마디. 평범한 소개("여기는 ~곳이에요") 금지. 주어진 훅 접근을 따른다.
- "다른 채널 릴스 N개 · 누적 조회수 X회" 같은 실제 반응 기록이 있으면 사실이므로 숫자를 그대로 써도 된다. 숫자를 부풀리거나 바꾸지 않는다.
- 마지막 장면은 정확히 두 줄: 첫 줄은 그 사진에 대한 완결된 한 문장, 둘째 줄은 댓글을 남기면 링크를 보내준다는 말.
- 같은 어미·같은 표현을 연달아 쓰지 않는다. 비슷한 객실 사진이 이어지면 각각 다른 포인트(뷰·크기·침구·채광)를 말한다.
- 사진 설명·사용자 메모에 없는 시설·가격·혜택은 지어내지 않는다. 가격은 주어졌을 때만 쓴다.
- 과장 표현(최저가 보장, 무조건, 100%) 금지.
- 말투: 친구에게 추천하듯 편한 존댓말. 직접 다녀온 척(「다녀왔는데」「저는 ~했어요」) 금지. 듣는 사람을 높이는 「-시-」(쉬실 거예요·즐기실 수 있어요)와 안내문 말(이용할 수 있어요·제공됩니다) 금지 — 그 자리에서 하는 일로 말한다.
- 시설 이름만 말하지 말고 그래서 얻는 것으로 바꿔 말한다(「사우나가 있어요」 → 「사우나에서 몸 녹이면 피로가 싹 풀려요」). 「감성·힐링·이국적인 분위기」처럼 장면 없는 말 금지.
- 지명 금지: 도·시·군·동 이름, 관광지·해수욕장 이름, 숙소 상호를 쓰지 않는다. 「산속」「바닷가」「서울에서 2시간」처럼만.
- 평점, 이용 안내(입실·퇴실 시간, 주차, 추가 요금, 운영 시간), 단점으로 들리는 체감(냄새·소리·좁음)은 쓰지 않는다. 「후기에 ~래요」처럼 남의 말을 전하지 않는다.
- 「(유료)」인 것은 「포함·무료·챙겨 줘요」처럼 말하지 않는다. 「무료」는 영상 전체에서 두 번까지. 가격을 인원으로 나눠 1인 가격을 계산하지 않는다. 숫자는 아라비아 숫자(13만 원대).
- headline: 영상 내내 화면 위에 떠 있는 두 줄, 각 14자 이내. 두 번째 줄이 핵심 한 방.
JSON만 출력: {"headline":["",""],"scenes":[{"n":1,"line":""}, ...장면 수만큼]}`

const ANGLE_EXTRA: Partial<Record<TravelAngle, string>> = {
  proof: "실제 반응 기록의 숫자(조회수·릴스 수)를 1번 장면에 쓴다. 기록이 없으면 '요즘 릴스에서 자주 보이는 곳' 수준으로만 말한다.",
  price: "가격이 없으면 '생각보다 부담 없다' 수준으로만 말한다.",
  urgency: "날짜·마감·특가를 지어내지 않는다.",
  anti: "보는 사람이 원래 하려던 선택(해외여행, 비행기표, 흔한 호캉스)을 멈추게 하는 명령형 한마디로 시작한다.",
  sensory: "물소리·햇살·온도처럼 그 자리에 있는 감각으로 장면을 묘사한다.",
  target: "누구에게 딱인지(친구·연인·아이 가족·부모님) 그 사람의 아쉬움을 짚고 여기서 풀린다고 말한다.",
}

/** 사진 7장 공식 대본 흐름 (물놀이 2컷 → 공간 → 객실 → 물놀이 마무리) */
const SEVEN_CUT_RULES = `대본 흐름(사진 7장 공식):
- 1번: 스크롤을 멈추는 한 방. 2번: 국내에 이런 곳이 있다는 놀라움.
- 특정공간 장면은 그 공간이 주는 감각을 묘사한다.
- 물놀이 장면은 날씨·계절 상관없이 즐기는 이득을 말한다.
- 객실 장면은 누구와 어떻게 쉬는지 말한다.
- 마지막 장면 둘째 줄은 '댓글 남기면 DM 드려요'. 댓글 단어는 쓰지 않는다.`

/** 배경음만 영상 — 소리 없이 자막만 읽으니 인스타 상위 릴스처럼 짧게 (조각 6~12자) */
const BGM_ONLY_RULES = `이 영상은 나레이션 없이 배경음과 자막만 나온다. line 은 읽는 자막이다:
- 장면마다 1~2줄, 한 줄 6~12자, 장면 합계 20자 이내. 명사로 끝나는 짧은 문장도 좋다(예: "창밖이 전부 바다").
- 줄마다 한 화면에 따로 뜬다. 각 줄은 혼자 읽어도 말이 되는 덩어리로 쓴다(나쁜 예: "자쿠지에서 피로" / "창밖 보며 즐기는").
- 마지막 장면 둘째 줄은 정확히 "댓글 남기면 DM 드려요".
- 해요체가 아니어도 된다. 말 늘이기("~할 수 있어요", "~하실 수 있는") 금지.`

function angleBrief(angle: TravelAngle): string {
  const a = TRAVEL_HOOK_ANGLES.find((x) => x.id === angle)!
  return `훅 접근: ${a.label} — ${a.description}. 1번 장면 말투 예(그대로 베끼지 말 것): "${a.example}". ${ANGLE_EXTRA[angle] ?? ""}`.trim()
}

/** 사용자가 고른 훅 (알려진 id 만, 최대 3개). 반응 기록이 없으면 증명형은 뺀다 */
function pickAngles(raw: unknown, highlights: string): TravelAngle[] {
  const known = new Set(TRAVEL_HOOK_ANGLES.map((a) => a.id))
  const picked = (Array.isArray(raw) ? raw : []).filter(
    (a): a is TravelAngle => known.has(a as TravelAngle) && (a !== "proof" || STAY_PROOF_PATTERN.test(highlights))
  )
  const unique = [...new Set(picked)].slice(0, 3)
  return unique.length ? unique : DEFAULT_ANGLES
}

const PUBLISH_SYSTEM = `너는 한국 인스타그램 릴스·유튜브 쇼츠 여행 계정 운영자다. 업로드용 문구를 쓴다.
- titles: 클릭하고 싶은 제목 3개(각 30자 이내, 서로 다른 접근)
- caption: 게시글 본문, 해요체, 줄바꿈으로 구분. 순서:
  1) 훅 한 줄 (스크롤을 멈추는 말)
  2) 숙소 소개 2~3문장 (사진 설명·사용자 메모의 사실만. 직접 다녀온 척 하지 않는다)
  3) 빈 줄 뒤 체크리스트 3~5줄, 각 줄 "✔️ " 로 시작 (시설·뷰·추천 대상 등 사실만, 없는 요금·혜택 금지)
  4) 빈 줄 뒤 "숙소 정보가 궁금하시면 아무 댓글이나 남겨주세요. DM으로 바로 보내드려요"
  5) "팔로우가 안 되어 있으면 DM이 안 갈 수 있어요"
  6) "급하시면 프로필 링크에서 바로 확인하세요"
- hashtags: # 없이 5개, 이 순서로: 계절+대상+여행, 핵심 시설, 대상+숙소, 둘째 시설, 도 단위 권역+여행(숙소 정보에 지역이 있을 때만, 없으면 국내여행) (예: 겨울가족여행, 온수풀, 가족숙소, 노천탕, 강원도여행). 시·군 이름과 숙소 이름은 태그로 쓰지 않는다. 「힐링·감성」 금지
- commentKeyword: 댓글로 받을 2자 이내 단어 — 대본의 핵심 소구점에서 (예: 온천, 풀). 지명 금지. 맞는 말이 없으면 '예약'
사용자 메모에 없는 사실은 지어내지 않는다.
JSON만 출력: {"titles":[],"caption":"","hashtags":[],"commentKeyword":""}`

type ChatPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string; detail?: string } }
type ChatMessage = { role: "system" | "user" | "assistant"; content: string | ChatPart[] }

/** OpenAI 를 먼저 쓰고, 키가 없거나 실패(만료 키 등)하면 Gemini 로 같은 요청을 보냄 */
async function callAi(keys: AiKeys, messages: ChatMessage[], maxTokens: number, opts: { pro?: boolean } = {}) {
  // 대본은 상위 모델 먼저 (maystudio 방식), 안 되면 평소 모델
  if (opts.pro && keys.gemini) {
    try {
      return await callGemini(keys.gemini, messages, maxTokens + 2048, "gemini-2.5-pro")
    } catch {
      // 아래 평소 경로로
    }
  }
  if (keys.openai) {
    try {
      return await callOpenAi(keys.openai, messages, maxTokens)
    } catch (e) {
      if (!keys.gemini) throw e
    }
  }
  // Gemini 는 가끔 깨진 JSON 을 줘서 한 번 더 시도
  try {
    return await callGemini(keys.gemini!, messages, maxTokens)
  } catch {
    return callGemini(keys.gemini!, messages, maxTokens)
  }
}

async function callGemini(apiKey: string, messages: ChatMessage[], maxTokens: number, model = "gemini-2.5-flash") {
  const system = messages.filter((m) => m.role === "system").map((m) => m.content as string).join("\n\n")
  const parts = messages
    .filter((m) => m.role !== "system")
    // Gemini 는 한 번에 user 하나로 보냄 — 앞선 답은 글로 붙여 재요청이 이어지게
    .flatMap((m) =>
      typeof m.content === "string"
        ? [{ type: "text", text: m.role === "assistant" ? `(앞서 쓴 답) ${m.content}` : m.content } as ChatPart]
        : m.content
    )
    .map((p) => {
      if (p.type === "text") return { text: p.text }
      const [, mimeType = "image/jpeg", data = ""] = p.image_url.url.match(/^data:([^;]+);base64,(.*)$/) ?? []
      return { inlineData: { mimeType, data } }
    })
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts }],
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: maxTokens,
        responseMimeType: "application/json",
        // pro 는 생각을 끌 수 없음
        thinkingConfig: { thinkingBudget: model.includes("pro") ? 2048 : 0 },
      },
    }),
  })
  if (!res.ok) {
    const errText = await res.text().catch(() => "")
    throw Object.assign(new Error(`Gemini 오류 (${res.status}): ${errText.slice(0, 200)}`), { status: 502 })
  }
  const json = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }
  const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? ""
  if (!text) return {}
  try {
    return JSON.parse(text) as Record<string, unknown>
  } catch {
    // 4자리 16진수가 아닌 \u 를 글자 그대로로 바꿔 다시 읽음
    return JSON.parse(text.replace(/\\u(?![0-9a-fA-F]{4})/g, "\\\\u")) as Record<string, unknown>
  }
}

async function callOpenAi(apiKey: string, messages: unknown[], maxTokens: number) {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      temperature: 0.7,
      max_tokens: maxTokens,
      response_format: { type: "json_object" },
      messages,
    }),
  })
  if (!res.ok) {
    const errText = await res.text().catch(() => "")
    throw Object.assign(new Error(`OpenAI 오류 (${res.status}): ${errText.slice(0, 200)}`), { status: 502 })
  }
  const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> }
  const content = json.choices?.[0]?.message?.content
  return content ? (JSON.parse(content) as Record<string, unknown>) : {}
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "")

async function classify(body: ClassifyBody, apiKey: AiKeys) {
  const photos = (body.photos ?? []).slice(0, TRAVEL_MAX_PHOTOS).filter((p) => p.id && p.dataUrl)
  if (!photos.length) return NextResponse.json({ error: "사진이 없습니다." }, { status: 400 })
  const content: ChatPart[] = [{ type: "text", text: "아래 사진들을 분류해줘." }]
  for (const p of photos) {
    content.push({ type: "text", text: `id: ${p.id}` })
    content.push({ type: "image_url", image_url: { url: p.dataUrl, detail: "low" } })
  }
  const messages: ChatMessage[] = [
    { role: "system", content: CLASSIFY_SYSTEM },
    { role: "user", content },
  ]
  // OpenAI 작은 모델은 주인공 위치(focus)를 못 보고 늘 0.5 를 줌 → 위치를 잘 보는 Gemini 먼저
  const raw = apiKey.gemini
    ? await callGemini(apiKey.gemini, messages, 4000).catch(() => callAi(apiKey, messages, 1400))
    : await callAi(apiKey, messages, 1400)
  const known = new Set(photos.map((p) => p.id))
  const list = Array.isArray(raw.photos) ? raw.photos : []
  const result = list
    .map((item) => {
      const o = (item ?? {}) as Record<string, unknown>
      const id = str(o.id, 80)
      const role = ROLE_IDS.includes(o.role as TravelPhotoRole) ? (o.role as TravelPhotoRole) : "around"
      const hook = Math.min(10, Math.max(1, Number(o.hook) || 5))
      const focus = Number(o.focus)
      const focusY = Number(o.focusY ?? NaN)
      return {
        id,
        role,
        note: str(o.note, 40),
        hook,
        motion: str(o.motion, 200),
        skip: str(o.skip, 8),
        ...(o.time === "day" || o.time === "sunset" || o.time === "night" ? { time: o.time } : {}),
        ...(Number.isFinite(focus) ? { focus: Math.min(1, Math.max(0, focus)) } : {}),
        ...(Number.isFinite(focusY) ? { focusY: Math.min(1, Math.max(0, focusY)) } : {}),
      }
    })
    .filter((p) => known.has(p.id))
  return NextResponse.json({ photos: result })
}

function sceneLine(item: unknown): string {
  const value = typeof item === "string" ? item : (item as Record<string, unknown> | null)?.line
  return str(value, 60).replace(/\\n/g, "\n")
}

type ParsedVariant = { angle: TravelAngle; frame?: ScriptFrame; headline: [string, string]; lines: string[] }

/** 한 버전씩 따로 요청 — 장면이 빠지면 한 번 더 시도하고, 그래도 안 되면 그 버전만 빼고 반환 */
async function writeVariant(
  apiKey: AiKeys,
  angle: TravelAngle,
  brief: string,
  sceneCount: number,
  maxSceneChars = 34
): Promise<ParsedVariant | null> {
  let fallback: ParsedVariant | null = null
  const messages: ChatMessage[] = [
    { role: "system", content: SCRIPT_SYSTEM },
    { role: "user", content: `${brief}\n\n${angleBrief(angle)}\nscenes는 정확히 ${sceneCount}개.` },
  ]
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const raw = await callAi(apiKey, messages, 1200)
    const head = Array.isArray(raw.headline) ? raw.headline : []
    const scenes = Array.isArray(raw.scenes) ? raw.scenes : []
    const lines = Array.from({ length: sceneCount }, (_, i) => notVisitedTone(sceneLine(scenes[i])))
    if (lines.every(Boolean)) {
      const parsed: ParsedVariant = { angle, headline: [str(head[0], 20), str(head[1], 20)], lines }
      // 장면 자막이 너무 길면(화면을 가림) 한 번 더 써 보고, 그래도 길면 그대로 씀
      const tooLong = lines.filter((l) => l.replace(/\s/g, "").length > maxSceneChars).length
      if (!tooLong) return parsed
      fallback ??= parsed
      messages.push({ role: "assistant", content: JSON.stringify(raw) })
      messages.push({ role: "user", content: `장면 자막이 길어요. 모든 장면을 공백 빼고 ${maxSceneChars}자 이내로 다시 써 주세요.` })
    }
  }
  return fallback
}

async function writePublish(apiKey: AiKeys, brief: string): Promise<TravelPublishMeta> {
  const pub = await callAi(
    apiKey,
    [
      { role: "system", content: PUBLISH_SYSTEM },
      { role: "user", content: brief },
    ],
    1000
  )
  return {
    titles: (Array.isArray(pub.titles) ? pub.titles : []).map((t) => str(t, 60)).filter(Boolean).slice(0, 3),
    caption: cleanCaption(str(pub.caption, 900)),
    hashtags: (Array.isArray(pub.hashtags) ? pub.hashtags : [])
      .map((t) => str(t, 30).replace(/^#/, "").replace(/\s+/g, ""))
      .filter((t) => t && !BANNED_TAG.test(t))
      .slice(0, TRAVEL_MAX_HASHTAGS),
    commentKeyword: str(pub.commentKeyword, 8) || "링크",
  }
}

/** maystudio 캡션 규칙: 「힐링」은 휴식으로, 「감성」은 빼기 (막연한 말 대신 장면) */
function cleanCaption(text: string): string {
  return text
    .replace(/힐링하/g, "쉬")
    .replace(/힐링/g, "휴식")
    .replace(/\s*감성\s*/g, " ")
    .replace(/[ 	]{2,}/g, " ")
    .trim()
}

/** 막연한 해시태그 (지명·숙소명 태그는 프롬프트에서 막음) */
const BANNED_TAG = /^(힐링|감성|감성숙소|힐링여행)$/

/** 대본 유형 → 화면에 보일 훅 접근 (예전 프로젝트와 같은 칸에 저장) */
const FRAME_ANGLE: Record<ScriptFrame, TravelAngle> = {
  auto: "proof",
  E: "condition",
  A: "price",
  B: "price",
  C: "empathy",
  D: "secret",
  O: "compare",
  G: "numbers",
  K: "story",
  S: "story",
  N: "anti",
  M: "sensory",
  P: "empathy",
  T: "twist",
  R: "reverse",
  H: "numbers",
}

function pickFrames(raw: unknown, hasRef: boolean): ScriptFrame[] {
  const known = new Set<string>(SCRIPT_FRAMES)
  const picked = [...new Set((Array.isArray(raw) ? raw : []).filter((f): f is ScriptFrame => known.has(f as string)))].slice(0, 3)
  if (picked.length) return picked
  return defaultFrames(hasRef)
}

async function askScript(apiKey: AiKeys, user: string): Promise<string> {
  const raw = await callAi(
    apiKey,
    [
      { role: "system", content: CLAUDE_STYLE_SYSTEM_PROMPT },
      { role: "user", content: `${user}\n\nJSON만 출력: {"script":"대본"}` },
    ],
    900,
    { pro: true }
  )
  return cleanScript(str(raw.script, 600))
}

/**
 * maystudio 목소리 대본 (writeMayScript): 한 덩어리 대본 → 소리 내어 다듬기 → 사진 수에 맞는 길이(scriptRange)로 늘리거나 줄이기 →
 * 문장 단위로 장면에 나눔. 장면보다 문장이 적으면 남는 장면은 자막 없이 사진만.
 */
async function writeMayVariant(
  apiKey: AiKeys,
  frame: ScriptFrame,
  info: TravelInfo,
  photos: Array<Pick<TravelPhoto, "note" | "time"> & { clip?: boolean }>
): Promise<ParsedVariant | null> {
  const photoNotes = photos.map(photoLabel)
  const clipNotes = photos.filter((p) => p.clip).map(photoLabel)
  const { min, max } = scriptRange(photos.length)
  const prompt = buildMayUserPrompt(
    { region: info.region, priceText: info.priceText, highlights: info.highlights, refScript: info.refScript, visited: info.visited, photoNotes, clipNotes },
    frame
  )
  let script = await askScript(apiKey, prompt)
  if (!script) return null
  if (!opensLikeFrame(frame, script)) {
    const again = await askScript(apiKey, `${prompt}\n\n앞서 쓴 대본은 첫 문장이 [첫 문장 필수]를 어겼다: ${script}\n첫 문장부터 새로 써.`).catch(() => "")
    if (again) script = again
  }
  // 다듬거나 줄이다가 유형 첫 문장이 사라지면 그 결과는 버림
  const opened = opensLikeFrame(frame, script)
  const keepsOpening = (t: string) => Boolean(t) && (!opened || opensLikeFrame(frame, t))
  // 짧으면 사진마다 할 말이 모자라 휙휙 넘어감
  for (let i = 0; i < 2 && scriptChars(script) < min; i += 1) {
    const longer = await askScript(
      apiKey,
      `이 대본은 공백·부호 빼고 ${scriptChars(script)}자라 짧다. 아래 길이에 맞게 늘려 다시 써. 첫 문장과 말투는 그대로 두고, 대본에 아직 안 나온 사진 이야기를 넣어.\n${scriptLengthRule(photoNotes, clipNotes)}\n\n[사진] ${photoNotes.filter(Boolean).join(", ")}\n[사실] ${info.highlights.replace(/\n+/g, ", ")}\n없는 사실·숫자는 지어내지 마.\n\n[대본]\n${script}`
    ).catch(() => "")
    if (keepsOpening(longer) && scriptChars(longer) > scriptChars(script)) script = longer
  }
  const polished = await askScript(apiKey, `${MAY_POLISH_PROMPT}\n\n${script}`).catch(() => "")
  if (keepsOpening(polished) && scriptChars(polished) >= Math.min(min, scriptChars(script)) * 0.95) script = polished
  if (scriptChars(script) > max) {
    const shorter = await askScript(apiKey, `${mayShortenPrompt(max)}\n\n${script}`).catch(() => "")
    if (keepsOpening(shorter)) script = shorter
  }
  script = notVisitedTone(tidyMayText(script), info.visited)
  // 가 보지 않은 숙소를 다녀온 척하면 거짓 후기 → 그런 문장만 다시 쓰게 함
  if (!info.visited && claimsVisit(script)) {
    const honest = await askScript(apiKey, `${UNVISITED_PROMPT}\n\n${script}`).catch(() => "")
    if (honest) script = notVisitedTone(tidyMayText(honest))
  }
  const name = info.placeName.trim()
  if (info.hideName && name.length >= 2 && script.includes(name)) script = script.split(name).join("여기")
  const ids = photos.map((_, i) => String(i))
  const { lines: byId } = distributeScript(script, ids)
  const lines = fillScenes(ids.map((id) => byId[id] ?? ""), ids.length)
  const cover = await writeCover(apiKey, info.refScript ?? "", script, info.highlights)
  const [h1 = "", h2 = ""] = (cover ?? "").split("\n")
  return { angle: FRAME_ANGLE[frame], frame, headline: [h1, h2], lines }
}

/** 썸네일 문구 2줄 (maystudio writeCoverText) — 3번까지 다시 */
async function writeCover(apiKey: AiKeys, ref: string, script: string, features: string): Promise<string | null> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const raw = await callAi(
      apiKey,
      [
        { role: "system", content: MAY_COVER_SYSTEM },
        {
          role: "user",
          content: `${ref.trim() ? `[레퍼런스 대본(조회 1등 릴스)]\n${ref.trim().slice(0, 600)}\n\n` : ""}[우리 대본]\n${script}\n\n[숙소 정보]\n${features.replace(/\n+/g, ", ")}\n\nJSON만 출력: {"lines":["1줄","2줄"]}`,
        },
      ],
      200,
      { pro: attempt === 0 }
    ).catch(() => ({}) as Record<string, unknown>)
    // 모델이 한 줄에 「1줄 / 2줄」을 넣기도 함 → 빗금도 줄바꿈으로
    const lines = (Array.isArray(raw.lines) ? raw.lines.map((l) => str(l, 30)) : []).flatMap((l) => l.split(/\s*\/\s*/))
    const text = cleanCoverText(lines.join("\n"))
    if (text) return text
  }
  return null
}

/** 대본이 가격을 말할 때만 캡션·썸네일 문구에도 가격을 알려 줌 */
const saysPrice = (script: string) => /\d\s*(천|만)?\s*원/.test(script)

/** 릴스 캡션 (maystudio writeCaption): 💙 훅 / 요약 / ✔ 3줄 / 마무리 / 📌⚠️ 고정 줄 + 해시태그 5개 */
async function writeMayCaption(apiKey: AiKeys, script: string, info: TravelInfo): Promise<{ caption: string; hashtags: string[] } | null> {
  const user = [
    `[대본]\n${script}`,
    `[숙소 정보]\n지역: ${info.region || "(없음 — 권역 태그 대신 「국내여행」)"}\n특징: ${info.highlights.replace(/\n+/g, ", ")}\n판매가: ${saysPrice(script) ? info.priceText : ""}`,
    `직접 다녀온 숙소: ${info.visited ? "예" : "아니오"}`,
  ].join("\n\n")
  const paid = info.highlights.split(/\n+|,/).filter((f) => /\(유료\)/.test(f)).map((f) => f.replace(/\(유료\)/, "").trim()).filter(Boolean)
  type Ans = { hook: string; summary: string; checks: string[]; closing: string[]; hashtags: string[] }
  let a: Ans | null = null
  for (let attempt = 0; attempt < 3 && !a; attempt += 1) {
    const raw = await callAi(apiKey, [{ role: "system", content: MAY_CAPTION_SYSTEM }, { role: "user", content: user }], 900).catch(
      () => ({}) as Record<string, unknown>
    )
    const arr = (v: unknown, max: number) => (Array.isArray(v) ? v.map((x) => str(x, max)).filter(Boolean) : [])
    const c: Ans = { hook: str(raw.hook, 80), summary: str(raw.summary, 400), checks: arr(raw.checks, 60), closing: arr(raw.closing, 60), hashtags: arr(raw.hashtags, 30) }
    if (!c.hook || !c.summary || c.checks.length < 2) continue
    const body = [c.hook, c.summary, ...c.checks, ...c.closing].join(" ")
    const sellsPaid = paid.some((w) => new RegExp(`${w}[^.]{0,8}(까지|포함|무료|챙겨|제공)`).test(body))
    // 숙소 정보에 무료·포함이 없는데 「무료로 무제한」처럼 지어낸 혜택
    const FREE = /무료|공짜|포함/
    const hasFree = FREE.test(info.highlights)
    if (!hasFree && attempt === 2) c.checks = c.checks.filter((x) => !FREE.test(x))
    const inventsFree = !hasFree && FREE.test([c.hook, c.summary, ...c.checks, ...c.closing].join(" "))
    if ((!sellsPaid && !inventsFree && !/힐링|감성|느낌|완벽/.test(body)) || (attempt === 2 && !inventsFree)) a = c
  }
  if (!a) return null
  const lines = [
    `💙 ${tidyMayText(a.hook).replace(/^💙\s*/, "")}`,
    tidyMayText(a.summary),
    "",
    ...a.checks.slice(0, 3).map((c) => `✔ ${tidyMayText(c).replace(/^✔\s*/, "")}`),
    "",
    ...a.closing.slice(0, 2).map(tidyMayText),
    "",
    ...commentLines(),
  ]
  const hashtags = a.hashtags.map((t) => t.replace(/^#+/, "").replace(/\s/g, "")).filter((t) => t && !BANNED_TAG.test(t)).slice(0, TRAVEL_MAX_HASHTAGS)
  const caption = lines.slice(0, -commentLines().length).map((l) => notVisitedTone(l, info.visited)).concat(commentLines())
  return { caption: caption.join("\n").replace(/\n{3,}/g, "\n\n").trim(), hashtags }
}

/** 썸네일 문구 여러 개 (조회수 상위 썸네일에서 본 방식) */
async function coverIdeas(body: CoverIdeasBody, keys: AiKeys) {
  const info = body.info
  const script = str(body.script, 1200)
  if (!info || !script) return NextResponse.json({ error: "대본을 먼저 만들어 주세요." }, { status: 400 })
  const priced = saysPrice(script)
  const messages: ChatMessage[] = [
      { role: "system", content: COVER_IDEAS_SYSTEM },
      {
        role: "user",
        content: [
          `지역: ${info.hideName ? "(쓰지 않음)" : info.region || "(없음)"}`,
          `가격: ${(priced && info.priceText) || "(없음 — 가격 이야기 금지)"}`,
          `장점: ${info.highlights.replace(/\n+/g, ", ") || "(없음)"}`,
          `대본: ${script}`,
          `사진: ${(body.notes ?? []).map((n) => str(n, 120)).filter(Boolean).slice(0, TRAVEL_MAX_PHOTOS).join(" / ") || "(설명 없음)"}`,
        ].join("\n"),
      },
  ]
  const read = async (pro: boolean) =>
    parseCoverIdeas(await callAi(keys, messages, 900, { pro }), { hasPrice: priced && Boolean(info.priceText.trim()), placeName: info.placeName })
  const first = await read(true).catch(() => [])
  const ideas = first.length ? first : await read(false)
  if (!ideas.length) return NextResponse.json({ error: "쓸 만한 문구가 안 나왔어요. 다시 눌러 주세요." }, { status: 422 })
  return NextResponse.json({ ideas })
}

const visionParts = (photos: Array<{ dataUrl: string }>): ChatPart[] =>
  photos.flatMap((p, i) => [
    { type: "text", text: `index ${i}` } as ChatPart,
    { type: "image_url", image_url: { url: p.dataUrl, detail: "low" } } as ChatPart,
  ])

async function localize(body: LocalizeBody, keys: AiKeys) {
  const lang = getTravelLang(body.lang)
  const lines = (Array.isArray(body.lines) ? body.lines : []).slice(0, 12).map((l) => ({ line: str(l?.text, 200), photo: str(l?.photo, 120) }))
  if (!lang || !lines.length || lines.some((l) => !l.line)) {
    return NextResponse.json({ error: "빈 자막이 있으면 외국어 버전을 만들 수 없어요. 자막을 채워 주세요." }, { status: 400 })
  }
  const src = {
    place: body.info?.hideName ? "" : str(body.info?.placeName, 80),
    region: str(body.info?.region, 40),
    headline: body.headline ?? ["", ""],
    lines,
    titles: body.publish?.titles ?? [],
    caption: str(body.publish?.caption, 1500),
  }
  const ask = () => callAi(keys, [{ role: "user", content: LOCALIZE_PROMPT(lang, src, lines.length) }], 3000, { pro: true })
  // 줄 수가 어긋나면 한 번 더
  const out = parseLocalized(await ask(), lines.length, lang.id) ?? parseLocalized(await ask(), lines.length, lang.id)
  if (!out) return NextResponse.json({ error: "번역이 장면 수와 맞지 않아요. 다시 눌러 주세요." }, { status: 502 })
  return NextResponse.json(out)
}

async function pickPhotos(body: PickPhotosBody, keys: AiKeys) {
  const n = Math.min(120, Math.floor(Number(body.n) || 0))
  if (n < 2 || !body.sheet?.startsWith("data:image/")) return NextResponse.json({ error: "사진이 없습니다." }, { status: 400 })
  const raw = await callAi(
    keys,
    [{ role: "user", content: [{ type: "text", text: PHOTO_PICK_PROMPT(n, TRAVEL_PICK_PHOTOS) }, { type: "image_url", image_url: { url: body.sheet, detail: "high" } }] }],
    800,
    { pro: true }
  )
  return NextResponse.json({ picks: Array.isArray(raw.picks) ? raw.picks : [], bad: Array.isArray(raw.bad) ? raw.bad : [] })
}

async function shotMatch(body: MediaBody, keys: AiKeys) {
  const photos = (body.photos ?? []).slice(0, TRAVEL_MAX_PHOTOS).filter((p) => p.id && p.dataUrl)
  const scenes = body.scenes ?? []
  if (photos.length < 2 || !scenes.length) return NextResponse.json({ picks: {} })
  const { lines, names } = shotMatchInputs(scenes, photos)
  // 첫 장면 사진도 AI가 고름 (첫 문장 소구점을 가장 잘 보여 주는 사진이 커버)
  const raw = await callAi(keys, [{ role: "user", content: [{ type: "text", text: `${SHOT_MATCH_PROMPT(lines, names, -1)}\n${SHOT_LINE_RULES}` }, ...visionParts(photos)] }], 2000, { pro: true })
  const fixes = parseLineFixes(raw, scenes.map((s) => str(s.line, 200)))
  return NextResponse.json({
    picks: parseShotPicks(raw),
    fixes: Object.fromEntries(Object.entries(fixes).map(([k, line]) => [k, notVisitedTone(tidyMayText(line))])),
  })
}

/** AI 영상이 어색하지 않은지 원본 사진과 장면들을 나란히 보고 판단 */
async function clipPlan(body: ClipPlanBody, keys: AiKeys) {
  if (!body.image) return NextResponse.json({ error: "사진이 없습니다." }, { status: 400 })
  const note = str(body.note, 60)
  const whole = body.action === "clipshot"
  const prompt = whole ? CLIP_SHOT_PROMPT(note, body.fixedX) : CLIP_SCENE_PROMPT(note, body.shot ?? "living")
  const raw = await callAi(keys, [{ role: "user", content: [{ type: "text", text: prompt }, ...visionParts([{ dataUrl: body.image }])] }], 2000, { pro: true })
  return NextResponse.json(whole ? parseClipShot(raw, body.role ?? "hero") : parseClipScene(raw))
}

async function clipCheck(body: ClipCheckBody, keys: AiKeys) {
  const images = [body.photo, ...(body.frames ?? []).slice(0, CLIP_CHECK_FRAMES)].filter((u): u is string => Boolean(u))
  if (images.length < 3) return NextResponse.json(parseClipCheck(null))
  const raw = await callAi(
    keys,
    [{ role: "user", content: [{ type: "text", text: CLIP_CHECK_PROMPT }, ...visionParts(images.map((dataUrl) => ({ dataUrl })))] }],
    2000,
    { pro: true }
  )
  return NextResponse.json(parseClipCheck(raw))
}

/** 사진 속 물 위의 점들 [가로, 세로] 0~1. 물의 테두리는 브라우저가 이 점에서 시작해 땀 (flash 는 구석의 작은 욕조를 짚어 pro 를 씀) */
async function waterPoints(body: WaterPointsBody, keys: AiKeys) {
  if (!keys.gemini || !body.photo) return NextResponse.json({ error: "물결은 제미나이 API 키가 있어야 해요." }, { status: 400 })
  const prompt = `Photo description: ${str(body.note, 200)}\n` +
    'Point to each separate body of water in this photo (water inside a pool, hot spring bath, tub or jacuzzi, or sea, lake, river), biggest first, at most 2. The first point must be on the water surface that covers the largest area of the picture. Ignore small or distant tubs. Put each point in the middle of the open water surface, away from edges, rims, rails, seats, people and bright reflections. Answer as JSON {"points":[[y,x]]} with y and x normalized to 0-1000. Look carefully: dark, still or steaming water also counts. Only if no water surface is visible at all, answer {"points":[]}.'
  const messages: ChatMessage[] = [{ role: "user", content: [{ type: "text", text: prompt }, ...visionParts([{ dataUrl: body.photo }])] }]
  const ask = () => callGemini(keys.gemini!, messages, 3000, "gemini-2.5-pro")
  // 가끔 깨진 JSON 을 줘서 한 번 더
  const raw = await ask().catch(ask)
  // 목록만 바로 주기도 함
  const found: unknown = Array.isArray(raw) ? raw : raw.points
  if (!Array.isArray(found)) return NextResponse.json({ error: "사진에서 물을 찾지 못했어요." }, { status: 502 })
  const points = found.slice(0, 2).flatMap((p) => {
    const [y, x] = (Array.isArray(p) ? p : Array.isArray(p?.point) ? p.point : []).map(Number)
    return x >= 0 && x <= 1000 && y >= 0 && y <= 1000 ? [[x / 1000, y / 1000]] : []
  })
  return NextResponse.json({ points })
}

async function writeScript(body: ScriptBody, apiKey: AiKeys) {
  const info = body.info
  const photos = (body.photos ?? []).slice(0, TRAVEL_MAX_PHOTOS)
  if (!info || photos.length < 2) {
    return NextResponse.json({ error: "사진을 2장 이상 넣어 주세요." }, { status: 400 })
  }
  const nameRule = info.hideName
    ? "숙소 이름과 지역명은 나레이션·헤드라인·제목에 절대 쓰지 말고 '여기', '이곳'으로 부른다. 해시태그에도 넣지 않는다."
    : !info.placeName.trim() && !info.region.trim()
      ? "숙소 이름과 지역을 모른다. 지어내지 말고 사진에 보이는 것만 '여기'로 부르며 쓴다."
      : `숙소 이름(${info.placeName || "미입력"})은 꼭 필요할 때 한 번만, 지역(${info.region || "미입력"})은 자연스럽게 써도 된다.`
  const brief = [
    `숙소/상품: ${info.placeName || "(미입력)"}`,
    `지역: ${info.region || "(미입력)"}`,
    // 가격은 날마다 달라져서, 가격형을 직접 고른 때만 대본에 알려 줌
    `가격: ${(body.angles?.includes("price") && info.priceText) || "(없음 — 가격 이야기 금지)"}`,
    `사용자가 아는 장점:\n${info.highlights || "(없음)"}`,
    nameRule,
    "",
    `사진 ${photos.length}장 (= 장면 ${photos.length}개):`,
    ...photos.map((p, i) => `${i + 1}. [${p.role}] ${photoLabel(p) || "설명 없음"}`),
  ].join("\n")

  // 7장 공식 흐름은 대본에만 (업로드 문구에 섞이지 않게)
  const scriptBrief = [brief, body.formula === "seven" ? SEVEN_CUT_RULES : "", body.bgmOnly ? BGM_ONLY_RULES : ""].filter(Boolean).join("\n\n")
  const maxSceneChars = body.bgmOnly ? 22 : 34
  // 목소리 영상은 maystudio 대본(한 덩어리 → 장면 나눔), 배경음만 영상은 장면별 짧은 자막
  const voice = !body.bgmOnly
  const [publish, ...drafts] = await Promise.all([
    writePublish(apiKey, brief),
    ...(voice
      ? pickFrames(body.frames, Boolean(info.refScript?.trim())).map((frame) => writeMayVariant(apiKey, frame, info, photos).catch(() => null))
      : pickAngles(body.angles, info.highlights).map((angle) => writeVariant(apiKey, angle, scriptBrief, photos.length, maxSceneChars))),
  ])
  const variants = drafts.filter((v): v is ParsedVariant => v !== null)
  if (!variants.length) {
    return NextResponse.json({ error: "대본을 만들지 못했습니다. 다시 시도해 주세요." }, { status: 422 })
  }
  if (voice) {
    // 캡션은 첫 대본으로 (maystudio: 대본을 보고 캡션을 씀), 댓글 키워드는 대본의 핵심 소구점 단어
    const script = variants[0]!.lines.filter(Boolean).join(" ")
    const may = await writeMayCaption(apiKey, script, info).catch(() => null)
    if (may) Object.assign(publish, may)
    const kw = pickKeyword(script)
    if (kw) publish.commentKeyword = kw
  }
  return NextResponse.json({ variants, publish })
}

/** 대본은 AI 를 여러 번 부름 */
export const maxDuration = 300

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as ClassifyBody | ScriptBody | ImportBody | TranslateBody | MediaBody | ClipCheckBody | ClipPlanBody | CoverIdeasBody | PickPhotosBody | WaterPointsBody | LocalizeBody
    if (body.action === "import") {
      // 쿠팡은 전용 파서(사진 묶음·후기 사진), 그 외 숙소 사이트는 JSON-LD·OG 태그
      const url = body.url ?? ""
      if (detectTravelPlatform(url) === "coupang-travel") {
        return NextResponse.json({ ...(await fetchCoupangTravelProduct(url)), platform: "coupang-travel" })
      }
      return NextResponse.json(await fetchGenericTravelProduct(url))
    }
    const apiKey: AiKeys = { openai: body.openaiApiKey?.trim(), gemini: body.geminiApiKey?.trim() }
    if (!apiKey.openai && !apiKey.gemini) {
      return NextResponse.json({ error: "OpenAI 또는 Gemini API 키가 필요합니다. (설정에서 입력)" }, { status: 400 })
    }
    if (body.action === "classify") return await classify(body, apiKey)
    if (body.action === "waterpoints") return await waterPoints(body, apiKey)
    if (body.action === "pickphotos") return await pickPhotos(body, apiKey)
    if (body.action === "localize") return await localize(body, apiKey)
    if (body.action === "script") return await writeScript(body, apiKey)
    if (body.action === "coverideas") return await coverIdeas(body, apiKey)
    if (body.action === "shotmatch") return await shotMatch(body, apiKey)
    if (body.action === "clipshot" || body.action === "clipscene") return await clipPlan(body, apiKey)
    if (body.action === "clipcheck") return await clipCheck(body, apiKey)
    if (body.action === "translate") {
      const text = str(body.text, 300)
      if (!text) return NextResponse.json({ text: "" })
      const out = await callAi(
        apiKey,
        [
          {
            role: "system",
            content:
              'Turn the Korean note about an AI travel video into one short English instruction for an image-to-video model. Keep the meaning only; no extra ideas. JSON only: {"text":""}',
          },
          { role: "user", content: text },
        ],
        200
      )
      return NextResponse.json({ text: str(out.text, 300) })
    }
    return NextResponse.json({ error: "알 수 없는 요청입니다." }, { status: 400 })
  } catch (e) {
    const status = (e as { status?: number }).status ?? 500
    return NextResponse.json({ error: e instanceof Error ? e.message : "요청 실패" }, { status })
  }
}
