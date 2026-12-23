"use client"

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react"
import { glueKoreanWordUnits, isAwkwardKoreanBreak } from "@/lib/korean-subtitle-words"
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Bookmark,
  Briefcase,
  Cookie,
  Crown,
  EllipsisVertical,
  Flame,
  Heart,
  Home,
  Menu,
  MessageCircle,
  Newspaper,
  PenLine,
  Search,
  Send,
  ShoppingCart,
  Smile,
  Sparkles,
  Star,
  Store,
  Trophy,
  UserRound,
  Users,
  Video,
  Zap,
  type LucideIcon,
} from "lucide-react"
import type {
  StoryFrameSettings,
  StoryFrameTemplateId,
  StorySceneAsset,
  StoryScriptScene,
} from "./story-types"
import { StoryVideoMosaicLayer } from "./StoryVideoMosaicLayer"
import {
  CAPTION_KEYWORD_BG,
  CAPTION_KEYWORD_TEXT,
  captionMotionAt,
  captionMotionDurationSec,
  captionSegments,
  type StoryCaptionAnimation,
} from "./story-caption-motion"
import {
  DEFAULT_STORY_COVER_ACCENT,
  resolveStoryCoverLines,
  type StoryCoverLines,
} from "./story-cover"

function preloadStoryImage(url: string): Promise<void> {
  return new Promise((resolve) => {
    if (!url) {
      resolve()
      return
    }
    const img = new Image()
    img.decoding = "async"
    const done = () => resolve()
    img.onload = done
    img.onerror = done
    img.src = url
    if (img.complete) done()
  })
}

function preloadStoryVideo(url: string, startSec = 0): Promise<void> {
  return new Promise((resolve) => {
    if (!url || typeof document === "undefined") {
      resolve()
      return
    }
    const video = document.createElement("video")
    video.muted = true
    video.playsInline = true
    video.preload = "auto"
    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      video.removeAttribute("src")
      try {
        video.load()
      } catch {
        /* ignore */
      }
      resolve()
    }
    const timer = window.setTimeout(finish, 4000)
    video.onerror = () => {
      window.clearTimeout(timer)
      finish()
    }
    video.onloadeddata = () => {
      const target = Math.max(0, startSec)
      if (target > 0.04) {
        const onSeeked = () => {
          video.removeEventListener("seeked", onSeeked)
          window.clearTimeout(timer)
          finish()
        }
        video.addEventListener("seeked", onSeeked)
        try {
          video.currentTime = target
        } catch {
          window.clearTimeout(timer)
          finish()
        }
      } else {
        window.clearTimeout(timer)
        finish()
      }
    }
    video.src = url
  })
}

export function prefetchStoryMediaUrls(
  items: Array<{
    url: string
    mediaType?: "image" | "video"
    trimStartSec?: number
  }>
) {
  for (const item of items) {
    if (!item.url) continue
    if (item.mediaType === "video") {
      void preloadStoryVideo(item.url, item.trimStartSec || 0)
    } else {
      void preloadStoryImage(item.url)
    }
  }
}

export const DEFAULT_STORY_FRAME_SETTINGS: StoryFrameSettings = {
  templateId: "channel-wings-search",
  channelName: "이야기 상점",
  videoTitle: "알고 나면 계속 생각나는 이야기",
  authorLabel: "익명",
  viewCountLabel: "177만",
  likeCountLabel: "938개",
  commentCountLabel: "199",
}

type StoryFrameVariant =
  | "shop"
  | "search"
  | "pill"
  | "minimal"
  | "star"
  | "community"
  | "knowledge"
  | "dark"
  | "story"
  | "magazine"
  | "profile"
  | "emotion"
  | "cinema"
  | "heart"
  | "essay"
  | "impact"
  | "review"
  | "board"
  | "hot"
  | "best-comment"
  | "chat"
  | "office"
  | "breaking"
  | "webtoon"
  | "diary"
  | "fullbleed"

/** 썰쇼핑(shop) 헤더 세부 모양 — 채널마다 다른 건 헤더뿐이라 옵션으로 조합 */
type ShopHeaderStyle = {
  /** center: 채널명 가운데 · menu-search: ☰ 채널명 🔍 · wings-note: ☰ 와 아이콘만 (채널명 없음) */
  layout?: "center" | "menu-search" | "wings-note"
  nameFont?: string
  nameSizeCqw?: number
  icon?: LucideIcon
  /** 아이콘을 동그란 배지에 담을 때 배지 색 */
  iconBadgeColor?: string
  iconSide?: "left" | "right"
  /** 제목 아래 "작성자 | 조회수" 메타 줄 (제목 왼쪽 정렬) */
  postMeta?: boolean
  /** 제목 아래 "19 : 03 |" 시계 + 밑줄 (윙스 수동 제작 메모장 템플릿) */
  clockLine?: boolean
  /** 헤더 오른쪽 위 [광고] — 제휴 링크 영상의 광고 표기 */
  adTag?: boolean
}

export const STORY_FRAME_TEMPLATES: Array<{
  id: StoryFrameTemplateId
  name: string
  description: string
  color: string
  foreground?: string
  variant: StoryFrameVariant
  /** 영상 시작 표지의 강조 줄 색 */
  coverAccent?: string
  /** 영상 시작을 검은 화면 + 흰 띠 제목으로 (윙스 수동 제작 인트로) */
  coverBand?: boolean
  shop?: ShopHeaderStyle
}> = [
  { id: "channel-wings-search", name: "윙스 메모장 · 검색", description: "수동 제작 템플릿 · 주황 상단바 + 시계 줄 + 검은 띠 인트로", color: "#FC5230", foreground: "#1a1a1a", variant: "shop", coverAccent: "#ffd400", coverBand: true, shop: { layout: "wings-note", icon: Search, clockLine: true } },
  { id: "channel-wings-profile", name: "윙스 메모장 · 프로필", description: "수동 제작 템플릿 · 노란 상단바 + 사람 아이콘", color: "#FFCD4A", foreground: "#1a1a1a", variant: "shop", coverAccent: "#ffd400", coverBand: true, shop: { layout: "wings-note", icon: UserRound, clockLine: true } },
  { id: "channel-wings-cart", name: "윙스 메모장 · 장바구니", description: "수동 제작 템플릿 · 파란 상단바 + 장바구니 아이콘", color: "#18A8F1", foreground: "#1a1a1a", variant: "shop", coverAccent: "#7fd4ff", coverBand: true, shop: { layout: "wings-note", icon: ShoppingCart, clockLine: true } },
  { id: "channel-wings-arrow", name: "윙스 메모장 · 화살표", description: "수동 제작 템플릿 · 호박색 상단바 + 화살표 아이콘", color: "#FD9F28", foreground: "#1a1a1a", variant: "shop", coverAccent: "#ffd400", coverBand: true, shop: { layout: "wings-note", icon: ArrowRight, clockLine: true } },
  { id: "channel-wings-home", name: "윙스 메모장 · 홈", description: "수동 제작 템플릿 · 민트 상단바 + 집 아이콘", color: "#82CBC4", foreground: "#1a1a1a", variant: "shop", coverAccent: "#b8fff2", coverBand: true, shop: { layout: "wings-note", icon: Home, clockLine: true } },
  { id: "channel-shop-green", name: "썰쇼핑 그린형", description: "선물가게 스타일 · 연두 헤더 + 형광 표지", color: "#9fd36d", foreground: "#1d3510", variant: "shop", coverAccent: "#8dff3c" },
  { id: "channel-shop-orange", name: "썰쇼핑 오렌지형", description: "수상한상점 스타일 · 주황 헤더 + 노랑 표지", color: "#f6a03b", foreground: "#ffffff", variant: "shop", coverAccent: "#ffd500" },
  { id: "channel-shop-white", name: "썰쇼핑 화이트형", description: "신사들 스타일 · 흰 헤더 + 주황 표지", color: "#ffffff", foreground: "#111111", variant: "shop", coverAccent: "#ff9d1c", shop: { icon: Store } },
  { id: "channel-shop-navy", name: "썰쇼핑 네이비 배지형", description: "남색 헤더 + 가운데 마스코트 배지 · 하늘색 표지", color: "#1f3a72", foreground: "#ffffff", variant: "shop", coverAccent: "#43c6ff", shop: { icon: Smile, iconBadgeColor: "#ffffff", nameFont: "'Jua', sans-serif" } },
  { id: "channel-shop-yellow", name: "썰쇼핑 옐로 메뉴형", description: "샛노랑 앱 헤더(☰·🔍) + 작성자 줄", color: "#ffe100", foreground: "#111111", variant: "shop", coverAccent: "#ffe100", shop: { layout: "menu-search", nameSizeCqw: 5.6, postMeta: true } },
  { id: "channel-shop-tomato", name: "썰쇼핑 토마토형", description: "주홍 헤더 + 굵은 손글씨 채널명 + 오른쪽 캐릭터", color: "#e8572b", foreground: "#1a1a1a", variant: "shop", coverAccent: "#ffd400", shop: { icon: Smile, iconBadgeColor: "#fff4e0", iconSide: "right", nameFont: "'Do Hyeon', sans-serif", nameSizeCqw: 7.4, postMeta: true } },
  { id: "channel-shop-forest", name: "썰쇼핑 포레스트형", description: "짙은 초록 헤더 + 둥근 로고 글씨 · 형광 표지", color: "#4c7a43", foreground: "#fff6c8", variant: "shop", coverAccent: "#a6ff4d", shop: { icon: Cookie, iconBadgeColor: "#fff6c8", nameFont: "'Jua', sans-serif", nameSizeCqw: 7.4 } },
  { id: "channel-shop-lime", name: "썰쇼핑 라임 명조형", description: "라임 앱 헤더 + 명조 채널명 + 작성자 줄", color: "#bdf46c", foreground: "#111111", variant: "shop", coverAccent: "#b4ff5a", shop: { layout: "menu-search", nameFont: "'Song Myung', serif", nameSizeCqw: 6, postMeta: true } },
  { id: "channel-shop-ad", name: "썰쇼핑 광고표기형", description: "흰 헤더 + 금색 배지 + [광고] 표기 · 제휴 영상용", color: "#ffffff", foreground: "#111111", variant: "shop", coverAccent: "#ffcf33", shop: { icon: Crown, iconBadgeColor: "#f2c14e", nameSizeCqw: 5.4, postMeta: true, adTag: true } },
  { id: "channel-shop-mint", name: "썰쇼핑 민트 대제목형", description: "연민트 헤더 + 아주 큰 채널명 · 노랑 표지", color: "#dcf2cf", foreground: "#111111", variant: "shop", coverAccent: "#ffe14d", shop: { nameFont: "'Black Han Sans', sans-serif", nameSizeCqw: 8.4 } },
  { id: "channel-fullbleed", name: "풀화면 자막형", description: "검은 상단 띠에 2줄 제목 + 꽉 찬 영상 위 자막", color: "#111111", foreground: "#ffffff", variant: "fullbleed", coverAccent: "#ffd400" },
  { id: "channel-search", name: "검색 바형", description: "뒤로가기·검색·메뉴", color: "#f7cf68", variant: "search" },
  { id: "channel-pill", name: "중앙 검색형", description: "강한 노란색 채널 헤더", color: "#ffc400", variant: "pill" },
  { id: "channel-minimal", name: "미니멀형", description: "차분한 크림색 헤더", color: "#f6e8bf", variant: "minimal" },
  { id: "channel-star", name: "즐겨찾기형", description: "파란색 헤더와 별 아이콘", color: "#8bc8ef", variant: "star" },
  { id: "channel-red", name: "커뮤니티형", description: "댓글을 강조한 빨간 헤더", color: "#d83e3e", foreground: "#ffffff", variant: "community" },
  { id: "channel-green", name: "지식 채널형", description: "연두색 정보형 헤더", color: "#add484", variant: "knowledge" },
  { id: "channel-dark", name: "다크 다큐형", description: "사건·미스터리에 맞는 검정 헤더", color: "#20242b", foreground: "#ffffff", variant: "dark" },
  { id: "channel-purple", name: "퍼플 스토리형", description: "반전·사연을 위한 보라색 헤더", color: "#7656d6", foreground: "#ffffff", variant: "story" },
  { id: "channel-orange", name: "오렌지 매거진형", description: "정보와 제품을 강조하는 매거진", color: "#f28b38", foreground: "#ffffff", variant: "magazine" },
  { id: "channel-mint", name: "민트 라이프형", description: "생활·건강에 어울리는 산뜻한 헤더", color: "#79d7c4", variant: "profile" },
  { id: "channel-lavender", name: "라벤더 감성형", description: "공감·힐링 이야기를 위한 감성형", color: "#c7b7ef", variant: "emotion" },
  { id: "channel-navy", name: "네이비 시네마형", description: "몰입도 높은 영상·다큐 스타일", color: "#243b64", foreground: "#ffffff", variant: "cinema" },
  { id: "channel-pink", name: "핑크 공감형", description: "관계·후기 중심의 따뜻한 헤더", color: "#f3a6b8", variant: "heart" },
  { id: "channel-paper", name: "페이퍼 에세이형", description: "차분한 기록과 에세이 분위기", color: "#e8dfcf", variant: "essay" },
  { id: "channel-neon", name: "네온 임팩트형", description: "첫 3초 훅을 강하게 보이는 헤더", color: "#c9f43b", variant: "impact" },
  { id: "channel-review", name: "리뷰 인증형", description: "실사용 후기와 신뢰를 강조하는 헤더", color: "#0f9f7a", foreground: "#ffffff", variant: "review" },
  { id: "channel-board", name: "익명 게시판형", description: "인기 사연 게시판의 익숙한 구성", color: "#23a6a8", foreground: "#ffffff", variant: "board" },
  { id: "channel-hot", name: "포텐 커뮤니티형", description: "반전·논란 썰에 강한 실시간 인기글", color: "#2563a8", foreground: "#ffffff", variant: "hot" },
  { id: "channel-best-comment", name: "댓글 베스트형", description: "댓글 반응과 공감 수치를 강조", color: "#f05a47", foreground: "#ffffff", variant: "best-comment" },
  { id: "channel-chat", name: "메신저 대화형", description: "연애·친구 대화 썰에 맞는 채팅형", color: "#f7dc48", variant: "chat" },
  { id: "channel-office", name: "직장인 익명형", description: "회사·상사·퇴사 사연용 익명 피드", color: "#ef6c35", foreground: "#ffffff", variant: "office" },
  { id: "channel-breaking", name: "속보 이슈형", description: "충격 사건과 긴급 반전을 즉시 강조", color: "#c9252d", foreground: "#ffffff", variant: "breaking" },
  { id: "channel-webtoon", name: "웹툰 말풍선형", description: "가볍고 빠른 전개의 캐릭터 사연", color: "#8b5cf6", foreground: "#ffffff", variant: "webtoon" },
  { id: "channel-diary", name: "1인칭 일기형", description: "감동·후회·고백에 어울리는 기록형", color: "#d9c7a5", variant: "diary" },
]

/** 이 글자 수 이상이면 3줄까지 허용 (짧으면 기본 2줄) */
const STORY_LONG_NARRATION_CHARS = 22
/** 한 줄 최대 글자 수 — 넘으면 더 잘게 나눔 (화면에 ... 잘림 방지) */
const STORY_MAX_CHARS_PER_LINE = 12
/** 한 줄이 너무 짧으면 앞 줄에 합침 */
const STORY_MIN_PHRASE_CHARS = 5
const STORY_MAX_LINES = 3

/**
 * 스토리 쇼핑 자막 — 의미 단위로 기본 2줄, 길면 최대 3줄.
 * 각 줄은 짧게 유지하고, TTS·미리보기는 이 순서(1→2→3)로 한 줄씩 재생합니다.
 */
export function splitNarrationIntoMeaningLines(narration: string): string[] {
  const text = narration.replace(/\s+/g, " ").trim()
  if (!text) return ["대본을 입력해주세요."]

  const phrases = splitIntoMeaningPhrases(text)
  const plainLen = text.replace(/\s/g, "").length
  const targetLines =
    plainLen >= STORY_LONG_NARRATION_CHARS || phrases.length >= 3
      ? STORY_MAX_LINES
      : 2

  let lines: string[]
  if (phrases.length >= 2) {
    lines = packPhrasesIntoLines(
      phrases,
      Math.min(targetLines, Math.max(2, Math.min(phrases.length, STORY_MAX_LINES)))
    )
  } else {
    const words = glueKoreanWordUnits(text.split(/\s+/).filter(Boolean))
    lines =
      words.length >= 2
        ? packPhrasesIntoLines(words, Math.min(targetLines, Math.min(words.length, STORY_MAX_LINES)))
        : splitDenseKorean(text, targetLines)
  }

  // 한 줄이 너무 길면 다시 쪼개고, 전체는 최대 3줄로 맞춤
  return finalizeMeaningLines(lines)
}

/** 너무 긴 줄을 추가 분할한 뒤 최대 3줄로 정리 */
function finalizeMeaningLines(lines: string[]): string[] {
  const expanded: string[] = []
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) continue
    if (trimmed.replace(/\s/g, "").length <= STORY_MAX_CHARS_PER_LINE) {
      expanded.push(trimmed)
      continue
    }
    expanded.push(...splitDenseKorean(trimmed, trimmed.replace(/\s/g, "").length > 20 ? 3 : 2))
  }
  const merged = mergeTinyPhrases(expanded).filter(Boolean)
  if (merged.length <= STORY_MAX_LINES) return merged

  // 4줄 이상이면 뒤쪽을 합쳐 3줄로
  const head = merged.slice(0, STORY_MAX_LINES - 1)
  const tail = merged.slice(STORY_MAX_LINES - 1).join(" ").trim()
  return [...head, tail]
}

/** @deprecated → splitNarrationIntoMeaningLines 사용 */
export function splitNarrationIntoTwoLines(narration: string): [string, string] {
  const lines = splitNarrationIntoMeaningLines(narration)
  return [lines[0] || "", lines[1] || ""]
}

function splitIntoMeaningPhrases(text: string): string[] {
  const normalized = text
    .replace(/…+/g, "…")
    .replace(/\.{2,}/g, "…")

  const raw = normalized
    // 문장·쉼표·말줄임 단위 (구두점은 앞 구에 붙임). … 로 정규화한 뒤라 . 는 마침표만 남음
    .replace(/([.!?。！？,，、]|…)/g, "$1\u0001")
    // 한국어 연결 어미 뒤에서만 끊기
    .replace(
      /(는데|지만|면서|해서|니까|라도|거나|으며|하며|이고|하고|다가)\s+/g,
      "$1\u0001"
    )
    .split("\u0001")
    .map((part) => part.replace(/…/g, "").trim()) // 말줄임표는 화면·TTS에 넣지 않음
    .filter(Boolean)

  return mergeTinyPhrases(raw)
}

function mergeTinyPhrases(parts: string[]): string[] {
  const out: string[] = []
  for (const part of parts) {
    const plain = part.replace(/\s/g, "")
    if (!plain) continue
    if (plain.length < STORY_MIN_PHRASE_CHARS && out.length) {
      out[out.length - 1] = `${out[out.length - 1]} ${part}`.trim()
      continue
    }
    out.push(part)
  }
  return out
}

/** 의미 구를 N줄로 길이가 비슷하게 묶음 */
function packPhrasesIntoLines(phrases: string[], lineCount: number): string[] {
  const n = Math.max(1, Math.min(STORY_MAX_LINES, lineCount))
  if (phrases.length <= n) {
    // 구가 부족하면 가장 긴 줄을 다시 나눠 목표 줄 수에 맞춤
    if (phrases.length === 1 && n >= 2) {
      return splitDenseKorean(phrases[0], n)
    }
    if (phrases.length === 2 && n === 3) {
      const longest = phrases[0].length >= phrases[1].length ? 0 : 1
      const split = splitDenseKorean(phrases[longest], 2)
      return longest === 0
        ? [...split, phrases[1]].slice(0, 3)
        : [phrases[0], ...split].slice(0, 3)
    }
    return phrases
  }

  const totalLen = phrases.reduce((sum, p) => sum + p.replace(/\s/g, "").length, 0)
  const target = totalLen / n
  const lines: string[] = []
  let current = ""
  let currentLen = 0

  for (let i = 0; i < phrases.length; i += 1) {
    const phrase = phrases[i]
    const phraseLen = phrase.replace(/\s/g, "").length
    const remainingPhrases = phrases.length - i
    const linesLeft = n - lines.length

    const wouldExceed = currentLen > 0 && currentLen + phraseLen > target * 1.15
    const mustSaveForLater = remainingPhrases < linesLeft
    const shouldBreak =
      currentLen > 0 &&
      lines.length < n - 1 &&
      !mustSaveForLater &&
      (wouldExceed || remainingPhrases === linesLeft)

    if (shouldBreak) {
      lines.push(current.trim())
      current = phrase
      currentLen = phraseLen
    } else {
      current = current ? `${current} ${phrase}` : phrase
      currentLen += phraseLen
    }
  }
  if (current.trim()) lines.push(current.trim())

  // 초과 줄은 마지막에 합침, 부족하면 그대로
  while (lines.length > n) {
    const last = lines.pop()!
    lines[lines.length - 1] = `${lines[lines.length - 1]} ${last}`.trim()
  }
  return lines.filter(Boolean)
}

function splitDenseKorean(text: string, lineCount: number): string[] {
  const plain = text.replace(/\s+/g, " ").trim()
  if (!plain) return []
  const n = Math.max(1, Math.min(STORY_MAX_LINES, lineCount))
  if (n === 1 || plain.length <= STORY_MIN_PHRASE_CHARS * 2) return [plain]

  const cuts: number[] = []
  for (let line = 1; line < n; line += 1) {
    const ideal = Math.round((plain.length * line) / n)
    cuts.push(findBestCutIndex(plain, ideal))
  }
  const uniqueCuts = [...new Set(cuts)].sort((a, b) => a - b)
  const lines: string[] = []
  let start = 0
  for (const cut of uniqueCuts) {
    if (cut <= start || cut >= plain.length) continue
    lines.push(plain.slice(start, cut).trim())
    start = cut
  }
  lines.push(plain.slice(start).trim())
  return mergeTinyPhrases(lines.filter(Boolean)).slice(0, STORY_MAX_LINES)
}

function findBestCutIndex(text: string, ideal: number): number {
  const min = Math.max(STORY_MIN_PHRASE_CHARS, Math.floor(ideal - 6))
  const max = Math.min(text.length - STORY_MIN_PHRASE_CHARS, Math.ceil(ideal + 6))
  let best = ideal
  let bestScore = Infinity
  for (let i = min; i <= max; i += 1) {
    const ch = text[i - 1] || ""
    // 어절 중간에서 자르면 "이어플러 그를"처럼 단어가 깨지므로 띄어쓰기 경계만 우선
    const atWordBoundary = /\s/.test(ch) || /\s/.test(text[i] || "")
    const awkward =
      atWordBoundary &&
      isAwkwardKoreanBreak(
        text.slice(0, i).trim().split(/\s+/).pop() || "",
        text.slice(i).trim().split(/\s+/)[0] || ""
      )
    const score =
      Math.abs(i - ideal) +
      (atWordBoundary ? -3 : 12) +
      (awkward ? 10 : 0) +
      (atWordBoundary && /[은는이가을를의에과와로도만]/.test(ch) ? -2 : 0) +
      (atWordBoundary && /[요죠네다음함]/.test(ch) ? -1 : 0)
    if (score < bestScore) {
      bestScore = score
      best = i
    }
  }
  // 공백이면 공백 다음부터 다음 줄
  if (/\s/.test(text[best] || "")) return best + 1
  return best
}

export function StoryChannelFrame({
  settings,
  scene,
  asset,
  fallbackMediaUrl,
  isPlaying = false,
  videoPlaybackTimeSec,
  textColor = "#000000",
  textScale = 1,
  textFontFamily = "Pretendard, Noto Sans KR, sans-serif",
  textFontWeight = 700,
  textBackgroundColor = "transparent",
  textOutlineWidth = 0,
  textOutlineColor = "#ffffff",
  textAnimation = "none",
  subtitlePosition = "bottom",
  mediaBackgroundColor = "#c6c6c6",
  motionDurationSec,
  mediaEditable = false,
  onMediaTransformCommit,
  activeNarrationLine,
  narrationDisplayLines,
  prefetchMedia,
  coverVisible = false,
  className = "",
}: {
  settings: StoryFrameSettings
  scene: StoryScriptScene
  asset?: StorySceneAsset
  fallbackMediaUrl?: string
  isPlaying?: boolean
  /** 마스터 타임라인에서 계산한 현재 원본 영상 시각 */
  videoPlaybackTimeSec?: number
  textColor?: string
  textScale?: number
  textFontFamily?: string
  textFontWeight?: 400 | 600 | 700 | 900
  textBackgroundColor?: string
  textOutlineWidth?: number
  textOutlineColor?: string
  /** 자막이 바뀔 때마다 재생되는 등장 애니메이션 */
  textAnimation?: StoryCaptionAnimation
  /** 자막 위치 — bottom=템플릿 밴드, top/center=미디어 위 오버레이 */
  subtitlePosition?: "top" | "center" | "bottom"
  mediaBackgroundColor?: string
  motionDurationSec?: number
  mediaEditable?: boolean
  onMediaTransformCommit?: (patch: {
    mediaScale: number
    mediaOffsetX: number
    mediaOffsetY: number
  }) => void
  /** TTS 줄 인덱스 — 설정 시 해당 줄만 표시 (한 줄씩 싱크) */
  activeNarrationLine?: number
  /** 자막 표시용 의미 단위 줄 (장면 통 TTS와 분리) */
  narrationDisplayLines?: string[]
  /** 다음 클립 미디어를 미리 로드해 전환 시 검정 화면을 막음 */
  prefetchMedia?: Array<{
    url: string
    mediaType?: "image" | "video"
    trimStartSec?: number
  }>
  /** 영상 시작 표지(큰 2줄 제목) 표시 — 꺼져 있어도 MP4 캡처용으로 DOM에는 남김 */
  coverVisible?: boolean
  className?: string
}) {
  const mediaUrl = asset?.mediaUrl || fallbackMediaUrl || ""
  const [isMediaSelected, setIsMediaSelected] = useState(false)
  const [videoElement, setVideoElement] = useState<HTMLVideoElement | null>(null)
  const [videoTimeSec, setVideoTimeSec] = useState(0)
  const [mediaStageSize, setMediaStageSize] = useState({ width: 280, height: 498 })
  // 다음 미디어가 준비될 때까지 이전 프레임을 유지 (클립 전환 검정 화면 방지)
  const [paintAsset, setPaintAsset] = useState<StorySceneAsset | undefined>(asset)
  const [paintUrl, setPaintUrl] = useState(mediaUrl)
  const paintUrlRef = useRef(mediaUrl)
  const paintMetaRef = useRef({
    mediaType: (asset?.mediaType === "video" ? "video" : "image") as
      | "image"
      | "video",
    fit: (asset?.mediaFit || "cover") as "cover" | "contain",
  })
  const [paintReady, setPaintReady] = useState(Boolean(mediaUrl))
  const [mediaTransform, setMediaTransform] = useState({
    mediaScale: asset?.mediaScale ?? 1,
    mediaOffsetX: asset?.mediaOffsetX ?? 0,
    mediaOffsetY: asset?.mediaOffsetY ?? 0,
  })
  const mediaTransformRef = useRef(mediaTransform)
  const mediaStageRef = useRef<HTMLElement | null>(null)
  const wheelCommitTimerRef = useRef<number | null>(null)
  mediaTransformRef.current = mediaTransform
  paintUrlRef.current = paintUrl
  paintMetaRef.current = {
    mediaType: paintAsset?.mediaType === "video" ? "video" : "image",
    fit: paintAsset?.mediaFit || "cover",
  }

  useEffect(() => {
    const next = {
      mediaScale: asset?.mediaScale ?? 1,
      mediaOffsetX: asset?.mediaOffsetX ?? 0,
      mediaOffsetY: asset?.mediaOffsetY ?? 0,
    }
    setMediaTransform(next)
    mediaTransformRef.current = next
  }, [
    paintUrl,
    asset?.mediaScale,
    asset?.mediaOffsetX,
    asset?.mediaOffsetY,
  ])

  useEffect(() => {
    setIsMediaSelected(false)
    setVideoElement(null)
    setVideoTimeSec(paintAsset?.trimStartSec || 0)
  }, [paintUrl, paintAsset?.trimStartSec])

  useEffect(() => {
    if (!mediaUrl) {
      setPaintAsset(asset)
      setPaintUrl("")
      setPaintReady(false)
      return
    }
    // 같은 소스면 메타만 즉시 반영
    if (mediaUrl === paintUrlRef.current) {
      setPaintAsset(asset)
      setPaintUrl(mediaUrl)
      setPaintReady(true)
      return
    }

    let cancelled = false
    const warm = async () => {
      if (asset?.mediaType === "video") {
        await preloadStoryVideo(mediaUrl, asset.trimStartSec || 0)
      } else {
        await preloadStoryImage(mediaUrl)
      }
      if (cancelled) return
      // preload 끝난 뒤에만 교체 → 검정 플래시·앞뒤 이미지 겹침 방지
      setPaintAsset(asset)
      setPaintUrl(mediaUrl)
      setPaintReady(true)
    }
    void warm()
    return () => {
      cancelled = true
    }
  }, [
    mediaUrl,
    asset,
    asset?.mediaType,
    asset?.trimStartSec,
    asset?.trimEndSec,
    asset?.motionEffect,
    asset?.mediaFit,
  ])

  useEffect(() => {
    if (!prefetchMedia?.length) return
    prefetchStoryMediaUrls(prefetchMedia)
  }, [prefetchMedia])

  useEffect(() => {
    if (!paintUrl || paintAsset?.mediaType === "video") return
    // 캐시된 이미지는 onLoad가 안 올 수 있어 즉시 ready 처리
    const probe = new Image()
    probe.src = paintUrl
    if (probe.complete && probe.naturalWidth > 0) {
      setPaintReady(true)
    }
  }, [paintUrl, paintAsset?.mediaType])

  useEffect(() => {
    const stage = mediaStageRef.current
    if (!stage) return
    const update = () => {
      const rect = stage.getBoundingClientRect()
      setMediaStageSize({ width: rect.width, height: rect.height })
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(stage)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!isMediaSelected) return

    const clearSelectionOutsideMedia = (event: PointerEvent) => {
      const target = event.target
      if (target instanceof Node && !mediaStageRef.current?.contains(target)) {
        setIsMediaSelected(false)
      }
    }

    document.addEventListener("pointerdown", clearSelectionOutsideMedia)
    return () => {
      document.removeEventListener("pointerdown", clearSelectionOutsideMedia)
    }
  }, [isMediaSelected])

  useEffect(() => {
    return () => {
      if (wheelCommitTimerRef.current) {
        window.clearTimeout(wheelCommitTimerRef.current)
      }
    }
  }, [])

  const beginMediaDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (!mediaEditable || !asset?.mediaUrl || !onMediaTransformCommit) return
    event.preventDefault()
    event.stopPropagation()
    setIsMediaSelected(true)
    const rect = event.currentTarget.getBoundingClientRect()
    const startX = event.clientX
    const startY = event.clientY
    const initial = mediaTransformRef.current
    const previousCursor = document.body.style.cursor
    const previousUserSelect = document.body.style.userSelect
    document.body.style.cursor = "move"
    document.body.style.userSelect = "none"

    const onPointerMove = (moveEvent: PointerEvent) => {
      const next = {
        ...initial,
        mediaOffsetX: Math.max(
          -100,
          Math.min(100, initial.mediaOffsetX + ((moveEvent.clientX - startX) / rect.width) * 100)
        ),
        mediaOffsetY: Math.max(
          -100,
          Math.min(100, initial.mediaOffsetY + ((moveEvent.clientY - startY) / rect.height) * 100)
        ),
      }
      mediaTransformRef.current = next
      setMediaTransform(next)
    }
    const stopDrag = () => {
      document.body.style.cursor = previousCursor
      document.body.style.userSelect = previousUserSelect
      window.removeEventListener("pointermove", onPointerMove)
      window.removeEventListener("pointerup", stopDrag)
      window.removeEventListener("pointercancel", stopDrag)
      onMediaTransformCommit(mediaTransformRef.current)
    }
    window.addEventListener("pointermove", onPointerMove)
    window.addEventListener("pointerup", stopDrag)
    window.addEventListener("pointercancel", stopDrag)
  }

  const beginMediaResize = (
    event: ReactPointerEvent<HTMLSpanElement>,
    corner: "nw" | "ne" | "sw" | "se"
  ) => {
    if (!mediaEditable || !asset?.mediaUrl || !onMediaTransformCommit) return
    event.preventDefault()
    event.stopPropagation()
    setIsMediaSelected(true)
    const stage = event.currentTarget.closest<HTMLElement>(
      "[data-story-media-stage='true']"
    )
    if (!stage) return
    const rect = stage.getBoundingClientRect()
    const centerX = rect.left + rect.width / 2
    const centerY = rect.top + rect.height / 2
    const startDistance = Math.max(
      1,
      Math.hypot(event.clientX - centerX, event.clientY - centerY)
    )
    const initial = mediaTransformRef.current
    const previousCursor = document.body.style.cursor
    const previousUserSelect = document.body.style.userSelect
    const cursor = corner === "nw" || corner === "se" ? "nwse-resize" : "nesw-resize"
    document.body.style.cursor = cursor
    document.body.style.userSelect = "none"

    const onPointerMove = (moveEvent: PointerEvent) => {
      const currentDistance = Math.max(
        1,
        Math.hypot(moveEvent.clientX - centerX, moveEvent.clientY - centerY)
      )
      const next = {
        ...initial,
        mediaScale: Math.max(
          0.5,
          Math.min(3, initial.mediaScale * (currentDistance / startDistance))
        ),
      }
      mediaTransformRef.current = next
      setMediaTransform(next)
    }
    const stopResize = () => {
      document.body.style.cursor = previousCursor
      document.body.style.userSelect = previousUserSelect
      window.removeEventListener("pointermove", onPointerMove)
      window.removeEventListener("pointerup", stopResize)
      window.removeEventListener("pointercancel", stopResize)
      onMediaTransformCommit(mediaTransformRef.current)
    }
    window.addEventListener("pointermove", onPointerMove)
    window.addEventListener("pointerup", stopResize)
    window.addEventListener("pointercancel", stopResize)
  }

  const zoomMedia = (event: ReactWheelEvent<HTMLElement>) => {
    if (!mediaEditable || !asset?.mediaUrl || !onMediaTransformCommit) return
    event.preventDefault()
    event.stopPropagation()
    setIsMediaSelected(true)
    const current = mediaTransformRef.current
    const next = {
      ...current,
      mediaScale: Math.max(
        0.5,
        Math.min(3, current.mediaScale * (event.deltaY < 0 ? 1.06 : 1 / 1.06))
      ),
    }
    mediaTransformRef.current = next
    setMediaTransform(next)
    if (wheelCommitTimerRef.current) window.clearTimeout(wheelCommitTimerRef.current)
    wheelCommitTimerRef.current = window.setTimeout(() => {
      onMediaTransformCommit(mediaTransformRef.current)
    }, 180)
  }

  const narrationLines = (
    narrationDisplayLines?.length
      ? narrationDisplayLines
      : splitNarrationIntoMeaningLines(scene.narration)
  )
    .map((line) => line.replace(/\.{2,}|…+/g, "").trim())
    .filter(Boolean)
  // 이쁜쇼핑형: 항상 한 줄만 표시 (TTS 줄 인덱스 순서대로 교체)
  const lineIndex = Math.min(
    narrationLines.length - 1,
    Math.max(0, activeNarrationLine ?? 0)
  )
  const visibleLine = narrationLines[lineIndex] || narrationLines[0] || ""
  const frameTemplate = STORY_FRAME_TEMPLATES.find(
    (template) => template.id === settings.templateId
  )
  const frameVariant = frameTemplate?.variant || "search"
  const coverLines = resolveStoryCoverLines(settings)
  const primaryEffect =
    paintAsset?.motionEffect && paintAsset.motionEffect !== "none"
      ? paintAsset.motionEffect
      : ""
  const accentEffect =
    paintAsset?.motionAccentEffect && paintAsset.motionAccentEffect !== "none"
      ? paintAsset.motionAccentEffect
      : ""
  const mediaEffectClass = primaryEffect ? `story-media-${primaryEffect}` : ""
  const mediaAccentClass = accentEffect ? `story-media-${accentEffect}` : ""
  const effectDurationFor = (effect: string) =>
    effect === "shake"
      ? 0.5
      : effect === "pulse"
        ? 1
        : effect === "flash"
          ? 0.7
          : effect === "blur-in"
            ? 0.85
            : Math.max(0.8, motionDurationSec || scene.durationSec)
  const mediaEffectDurationSec = effectDurationFor(primaryEffect)
  const mediaAccentDurationSec = effectDurationFor(accentEffect)
  const captionOverlay =
    subtitlePosition === "top" || subtitlePosition === "center" || frameVariant === "fullbleed"
  const captionPanel = (
    <StoryCaptionPanel
      variant={frameVariant}
      text={visibleLine}
      textScale={textScale}
      color={captionOverlay ? "#ffffff" : textColor}
      fontFamily={textFontFamily}
      fontWeight={textFontWeight}
      backgroundColor={captionOverlay ? "transparent" : textBackgroundColor}
      outlineWidth={captionOverlay ? Math.max(textOutlineWidth || 0, 2) : textOutlineWidth}
      outlineColor={captionOverlay ? "#000000" : textOutlineColor}
      animation={textAnimation}
      overlay={captionOverlay}
    />
  )

  return (
    <div
      className={`light-keep relative flex aspect-[9/16] flex-col overflow-hidden bg-white text-black shadow-2xl ${className}`}
      style={{ containerType: "inline-size" }}
    >
      <FrameHeader settings={settings} />

      <StoryPostPanel settings={settings} variant={frameVariant} />

      {/* 기본(하단): 템플릿 자막 밴드 · top/center는 미디어 위 오버레이 */}
      {!captionOverlay ? captionPanel : null}

      <section
        ref={mediaStageRef}
        data-story-media-stage="true"
        data-story-subtitle-position={subtitlePosition}
        className={`relative min-h-0 flex-1 overflow-hidden ${
          mediaEditable && asset?.mediaUrl ? "cursor-move touch-none" : ""
        }`}
        style={{ backgroundColor: mediaBackgroundColor }}
        onPointerDown={beginMediaDrag}
        onWheel={zoomMedia}
      >
        {paintUrl ? (
          <div
            className="relative h-full w-full"
            style={{
              transform: `translate(${mediaTransform.mediaOffsetX}%, ${mediaTransform.mediaOffsetY}%) scale(${mediaTransform.mediaScale})`,
              transformOrigin: "center",
            }}
          >
            <div
              key={`${paintUrl}-${primaryEffect || "none"}-${accentEffect || "none"}`}
              className={`relative z-10 h-full w-full ${mediaEffectClass}`}
              style={{
                animationDuration: `${mediaEffectDurationSec}s`,
                animationPlayState: isPlaying ? "running" : "paused",
              }}
            >
              <div
                className={`relative h-full w-full ${mediaAccentClass}`}
                style={
                  mediaAccentClass
                    ? {
                        animationDuration: `${mediaAccentDurationSec}s`,
                        animationPlayState: isPlaying ? "running" : "paused",
                      }
                    : undefined
                }
              >
              {paintAsset?.mediaType === "video" ? (
                <FrameVideo
                  key={`${paintUrl}-${paintAsset.trimStartSec ?? 0}-${paintAsset.trimEndSec ?? "end"}`}
                  src={paintUrl}
                  playing={isPlaying && paintUrl === mediaUrl && paintReady}
                  startSec={paintAsset.trimStartSec}
                  endSec={paintAsset.trimEndSec}
                  fit={paintAsset.mediaFit}
                  syncTimeSec={videoPlaybackTimeSec}
                  onElementChange={setVideoElement}
                  onTimeChange={setVideoTimeSec}
                  onReady={() => {
                    setPaintReady(true)
                  }}
                />
              ) : (
                <img
                  src={paintUrl}
                  alt=""
                  className="h-full w-full"
                  draggable={false}
                  style={{
                    objectFit: paintAsset?.mediaFit || "cover",
                  }}
                  onLoad={() => {
                    setPaintReady(true)
                  }}
                />
              )}
              {paintAsset?.mediaType === "video"
                ? (paintAsset.videoMosaics || [])
                    .filter((mosaic) => {
                      const localTime = Math.max(
                        0,
                        videoTimeSec - (paintAsset.trimStartSec || 0)
                      )
                      return localTime >= mosaic.startSec && localTime <= mosaic.endSec
                    })
                    .map((mosaic) => (
                      <StoryVideoMosaicLayer
                        key={mosaic.id}
                        video={videoElement}
                        mosaic={mosaic}
                        stageWidth={mediaStageSize.width}
                        stageHeight={mediaStageSize.height}
                        fit={paintAsset.mediaFit || "cover"}
                        playing={isPlaying && paintUrl === mediaUrl && paintReady}
                        videoTimeSec={videoTimeSec}
                      />
                    ))
                : null}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex h-full items-center justify-center bg-[#454545]">
            <span className="flex h-[38cqw] w-[38cqw] items-center justify-center rounded-full bg-[#d2d2d2] text-white shadow-lg">
              <Video
                style={{
                  width: "22cqw",
                  height: "22cqw",
                  fill: "currentColor",
                  strokeWidth: 1.8,
                }}
              />
            </span>
          </div>
        )}
        {captionOverlay ? (
          <div
            data-story-caption-overlay="true"
            className={`pointer-events-none absolute inset-x-0 z-30 px-[4%] ${
              subtitlePosition === "top"
                ? "top-[3%]"
                : subtitlePosition === "center"
                  ? "top-1/2 -translate-y-1/2"
                  : "bottom-[7%]"
            }`}
          >
            <div className="rounded-[1.2cqw] bg-black/35 px-[3%] py-[2.5%] backdrop-blur-[1px]">
              {captionPanel}
            </div>
          </div>
        ) : null}
        {isMediaSelected && mediaEditable && asset?.mediaUrl ? (
          <div className="pointer-events-none absolute inset-1 z-20 border-[0.7cqw] border-blue-500 shadow-[0_0_0_0.45cqw_rgba(255,255,255,.85)]">
            {(
              [
                ["nw", "left-[-1.5cqw] top-[-1.5cqw] cursor-nwse-resize"],
                ["ne", "right-[-1.5cqw] top-[-1.5cqw] cursor-nesw-resize"],
                ["sw", "bottom-[-1.5cqw] left-[-1.5cqw] cursor-nesw-resize"],
                ["se", "bottom-[-1.5cqw] right-[-1.5cqw] cursor-nwse-resize"],
              ] as const
            ).map(([corner, position]) => (
              <span
                key={corner}
                onPointerDown={(event) => beginMediaResize(event, corner)}
                className={`pointer-events-auto absolute h-[3cqw] w-[3cqw] touch-none rounded-sm border-[0.45cqw] border-blue-600 bg-white ${position}`}
              />
            ))}
          </div>
        ) : null}
      </section>

      {coverLines ? (
        <StoryCoverOverlay
          lines={coverLines}
          title={settings.videoTitle}
          accentColor={frameTemplate?.coverAccent || DEFAULT_STORY_COVER_ACCENT}
          visible={coverVisible}
          band={Boolean(frameTemplate?.coverBand)}
        />
      ) : null}
    </div>
  )
}

/** 큰 글자 테두리 — html2canvas(내보내기)도 그대로 그리도록 text-shadow 8방향으로 만듦 */
function coverOutline(widthCqw: number) {
  const w = `${widthCqw}cqw`
  const n = `-${widthCqw}cqw`
  return [
    `${w} 0 0 #000`, `${n} 0 0 #000`, `0 ${w} 0 #000`, `0 ${n} 0 #000`,
    `${w} ${w} 0 #000`, `${n} ${n} 0 #000`, `${w} ${n} 0 #000`, `${n} ${w} 0 #000`,
  ].join(", ")
}

/** 썰쇼핑 채널 표지: 어두운 띠 위 흰 줄 + 강조색 줄, 아래 흰 띠에 영상 제목 */
function StoryCoverOverlay({
  lines,
  title,
  accentColor,
  visible,
  band = false,
}: {
  lines: StoryCoverLines
  title: string
  accentColor: string
  visible: boolean
  /** 검은 화면 한가운데 흰 띠에 제목 (윙스 수동 제작 인트로) */
  band?: boolean
}) {
  // 한글 1자 ≈ 1em → 띠 너비 88cqw 안에 들어가는 최대 크기 (최대 11.5cqw)
  const longest = Math.max(
    1,
    ...[lines.top, lines.accent].map((line) => line.replace(/\s/g, "").length + line.split(" ").length * 0.3)
  )
  const fontCqw = Math.min(11.5, 88 / longest)
  const lineStyle = {
    fontSize: `${fontCqw}cqw`,
    lineHeight: 1.18,
    textShadow: coverOutline(Math.max(0.45, fontCqw * 0.07)),
  }

  // 윙스 수동 제작 인트로: 화면 전체를 검게 덮고 한가운데 흰 띠에 제목을 검정으로
  if (band) {
    const bandStyle = { fontSize: `${Math.min(fontCqw, 9)}cqw`, lineHeight: 1.3 }
    return (
      <div
        data-story-cover="true"
        aria-hidden={!visible}
        className="pointer-events-none absolute inset-0 z-40 flex items-center bg-black"
        style={{ visibility: visible ? "visible" : "hidden" }}
      >
        <div className="w-full border-y-[0.5cqw] border-black bg-white px-[6%] py-[3.8cqw] text-center">
          {lines.top ? (
            <p className="font-black text-black" style={bandStyle}>
              {lines.top}
            </p>
          ) : null}
          {lines.accent ? (
            <p className="font-black text-black" style={bandStyle}>
              {lines.accent}
            </p>
          ) : null}
        </div>
      </div>
    )
  }

  return (
    <div
      data-story-cover="true"
      aria-hidden={!visible}
      className="pointer-events-none absolute inset-x-0 top-0 z-40"
      style={{ visibility: visible ? "visible" : "hidden" }}
    >
      <div
        className="flex flex-col items-center justify-center px-[5%] text-center font-black"
        // 목록에서 위 12.5%(22.2cqw)가 잘리므로 제목은 그 아래에서 시작
        style={{ minHeight: "56cqw", paddingTop: "26.5cqw", paddingBottom: "3.5cqw", background: "linear-gradient(180deg, #161616 0%, #3b3b3b 100%)" }}
      >
        {lines.top ? (
          <p className="whitespace-nowrap text-white" style={lineStyle}>
            {lines.top}
          </p>
        ) : null}
        {lines.accent ? (
          <p className="whitespace-nowrap" style={{ ...lineStyle, color: accentColor }}>
            {lines.accent}
          </p>
        ) : null}
      </div>
      <div className="bg-white px-[6%] py-[3.2cqw] text-center text-black">
        <AutoFitTitle text={title} />
      </div>
    </div>
  )
}

function StoryPostPanel({
  settings,
  variant,
}: {
  settings: StoryFrameSettings
  variant: StoryFrameVariant
}) {
  const stats = (
    <>
      <span>조회 {settings.viewCountLabel}</span>
      <span>추천 {settings.likeCountLabel}</span>
      <span>댓글 {settings.commentCountLabel}</span>
    </>
  )

  if (variant === "fullbleed") return null

  if (variant === "shop") {
    const shopStyle = STORY_FRAME_TEMPLATES.find((item) => item.id === settings.templateId)?.shop
    const postMeta = shopStyle?.postMeta
    const clockLine = shopStyle?.clockLine
    return (
      <section className={`shrink-0 bg-white px-[6%] pt-[3.2%] ${postMeta || clockLine ? "text-left" : "text-center"}`}>
        <AutoFitTitle text={settings.videoTitle} />
        {clockLine ? (
          <div className="mt-[2.6cqw] pb-[3cqw]">
            <p className="font-semibold text-[#8d8d8d]" style={{ fontSize: "3.1cqw", letterSpacing: "0.06em" }}>
              19 : 03&nbsp;&nbsp;|
            </p>
            <div className="mt-[1.5cqw] h-[0.34cqw] bg-[#8d8d8d]" />
          </div>
        ) : (
          <>
            {postMeta ? (
              <p className="mt-[1.6cqw] truncate text-[#8a8a8a]" style={{ fontSize: "2.3cqw" }}>
                {settings.authorLabel} | 조회 {settings.viewCountLabel}
              </p>
            ) : null}
            <div className="mt-[3.2%] h-[0.3cqw] bg-[#d6d6d6]" />
          </>
        )}
      </section>
    )
  }

  if (variant === "board") {
    return (
      <section className="shrink-0 border-b-[0.35cqw] border-[#293b3c] bg-white px-[7%] py-[3.5%]">
        <div className="mb-[2cqw] flex items-center justify-between text-[#0e8184]" style={{ fontSize: "2.3cqw" }}>
          <strong>오늘의 익명 사연</strong>
          <span>일상 · 인기</span>
        </div>
        <AutoFitTitle text={settings.videoTitle} />
        <div className="mt-[2.5cqw] flex items-center gap-[2cqw] text-[#586667]" style={{ fontSize: "2.3cqw" }}>
          <strong className="text-[#c5dadb]">{settings.authorLabel}</strong>
          <span className="ml-auto">조회 {settings.viewCountLabel}</span>
          <span>공감 {settings.likeCountLabel}</span>
        </div>
      </section>
    )
  }

  if (variant === "hot") {
    return (
      <section className="shrink-0 border-b-[0.5cqw] border-[#803100] bg-[#fbffff] px-[7%] py-[3.5%] text-white">
        <div className="mb-[2cqw] flex items-center gap-[1.5cqw]" style={{ fontSize: "2.4cqw" }}>
          <span className="rounded-[0.8cqw] bg-[#f59e0b] px-[1.5cqw] py-[0.6cqw] font-black text-black">POTEN</span>
          <span className="text-[#464d59]">실시간 화제</span>
        </div>
        <AutoFitTitle text={settings.videoTitle} />
        <div className="mt-[2.5cqw] flex gap-[2.5cqw] font-bold text-[#4d5868]" style={{ fontSize: "2.3cqw" }}>
          {stats}
        </div>
      </section>
    )
  }

  if (variant === "best-comment") {
    return (
      <section className="shrink-0 bg-[#1e1a18] px-[7%] py-[3.5%]">
        <div className="mb-[2cqw] flex items-center justify-between">
          <span className="rounded-full bg-[#f05a47] px-[2cqw] py-[0.7cqw] font-black text-[#181818]" style={{ fontSize: "2.3cqw" }}>
            댓글이 난리 난 글
          </span>
          <span className="text-[#935d55]" style={{ fontSize: "2.2cqw" }}>BEST</span>
        </div>
        <AutoFitTitle text={settings.videoTitle} />
        <div className="mt-[2.5cqw] flex items-center gap-[2cqw] border-t-[0.3cqw] border-[#3e2c28] pt-[2cqw] text-[#8e5c55]" style={{ fontSize: "2.3cqw" }}>
          <span>공감 ♥ {settings.likeCountLabel}</span>
          <span className="ml-auto">댓글 {settings.commentCountLabel}</span>
        </div>
      </section>
    )
  }

  if (variant === "chat") {
    return (
      <section className="shrink-0 bg-[#374752] px-[7%] py-[3.5%] text-center">
        <span className="inline-block rounded-full bg-black/15 px-[2.5cqw] py-[0.8cqw] text-white" style={{ fontSize: "2.2cqw" }}>
          오늘
        </span>
        <div className="mt-[2cqw] rounded-[2cqw] bg-white/85 px-[4cqw] py-[2.5cqw] text-left shadow-sm">
          <div className="mb-[1.5cqw] flex items-center gap-[1.5cqw] text-[#6c7a85]" style={{ fontSize: "2.2cqw" }}>
            <span className="h-[4cqw] w-[4cqw] rounded-full bg-[#d3b800]" />
            <strong>{settings.authorLabel}</strong>
            <span className="ml-auto">방금</span>
          </div>
          <AutoFitTitle text={settings.videoTitle} />
        </div>
      </section>
    )
  }

  if (variant === "office") {
    return (
      <section className="shrink-0 bg-[#212223] px-[6%] py-[3.5%]">
        <div className="rounded-[1.5cqw] bg-white px-[4cqw] py-[3cqw] shadow-[0_0.5cqw_2cqw_rgba(20,35,70,0.028)]">
          <div className="mb-[2cqw] flex items-center gap-[1.5cqw]" style={{ fontSize: "2.3cqw" }}>
            <span className="flex h-[5cqw] w-[5cqw] items-center justify-center rounded-full bg-[#5a95ff] font-black text-[#181818]">B</span>
            <span>
              <strong className="block">회사원 · 익명</strong>
              <span className="text-[#52555a]">방금 전</span>
            </span>
          </div>
          <AutoFitTitle text={settings.videoTitle} />
          <div className="mt-[2.5cqw] flex gap-[2.5cqw] text-[#5f6269]" style={{ fontSize: "2.2cqw" }}>{stats}</div>
        </div>
      </section>
    )
  }

  if (variant === "breaking") {
    return (
      <section className="shrink-0 border-b-[1cqw] border-[#d33135] bg-white px-[6%] py-[3.5%]">
        <div className="mb-[2cqw] flex items-center gap-[2cqw]">
          <span className="bg-[#c9252d] px-[2cqw] py-[0.8cqw] font-black text-[#181818]" style={{ fontSize: "2.5cqw" }}>단독</span>
          <span className="font-bold text-[#6e6e6e]" style={{ fontSize: "2.3cqw" }}>지금 가장 뜨거운 이야기</span>
        </div>
        <AutoFitTitle text={settings.videoTitle} />
        <div className="mt-[2.5cqw] flex justify-between text-[#636363]" style={{ fontSize: "2.2cqw" }}>
          <span>{settings.authorLabel} 제보</span>
          <span>조회 {settings.viewCountLabel}</span>
        </div>
      </section>
    )
  }

  if (variant === "webtoon") {
    return (
      <section
        className="shrink-0 border-b-[0.7cqw] border-black px-[6%] py-[3.5%]"
        style={{ backgroundColor: "#fffdf3", backgroundImage: "radial-gradient(#d5cce8 0.8cqw, transparent 0.8cqw)", backgroundSize: "4cqw 4cqw" }}
      >
        <div className="rotate-[-0.5deg] border-[0.7cqw] border-black bg-white px-[4cqw] py-[3cqw] shadow-[1.5cqw_1.5cqw_0_#f5c842]">
          <div className="mb-[1.5cqw] font-black text-[#1158e1]" style={{ fontSize: "2.4cqw" }}>EP. 오늘의 황당한 썰</div>
          <AutoFitTitle text={settings.videoTitle} />
        </div>
      </section>
    )
  }

  if (variant === "diary") {
    return (
      <section
        className="shrink-0 border-b-[0.35cqw] border-[#5b4d33] px-[8%] py-[4%]"
        style={{ backgroundColor: "#f8f0df", backgroundImage: "repeating-linear-gradient(transparent, transparent 5.5cqw, rgba(126,105,72,.12) 5.8cqw)" }}
      >
        <div className="mb-[2cqw] flex justify-between font-bold text-[#7d6a4d]" style={{ fontFamily: "'Noto Serif KR', serif", fontSize: "2.3cqw" }}>
          <span>{settings.authorLabel}의 기록</span>
          <span>오늘, 맑음</span>
        </div>
        <div style={{ fontFamily: "'Noto Serif KR', serif" }}>
          <AutoFitTitle text={settings.videoTitle} />
        </div>
        <div className="mt-[2.5cqw] text-right text-[#715e40]" style={{ fontSize: "2.2cqw" }}>조회 {settings.viewCountLabel}</div>
      </section>
    )
  }

  return (
    <section className="shrink-0 border-b-[0.4cqw] border-black bg-white px-[8%] py-[3%]">
      <AutoFitTitle text={settings.videoTitle} />
      <div className="mt-[3%] flex items-center gap-[1.2cqw] truncate font-bold text-[#575757]" style={{ fontSize: "2.4cqw" }}>
        {settings.templateId === "channel-red" ? (
          <>
            <span>조회수 {settings.viewCountLabel}</span>
            <span>| 좋아요 {settings.likeCountLabel}</span>
            <span className="ml-auto border border-[#494949] px-[1.5cqw] py-[0.5cqw] text-[#bd3a3b]">댓글 {settings.commentCountLabel}</span>
          </>
        ) : (
          <>
            {settings.templateId === "channel-pill" || settings.templateId === "channel-minimal" ? <span>{settings.authorLabel} |</span> : null}
            <span>조회수 {settings.viewCountLabel}</span>
            {settings.templateId !== "channel-minimal" ? <span>| 좋아요 {settings.likeCountLabel}</span> : null}
          </>
        )}
      </div>
    </section>
  )
}

function StoryCaptionPanel({
  variant,
  text,
  textScale,
  color,
  fontFamily,
  fontWeight,
  backgroundColor,
  outlineWidth,
  outlineColor,
  animation,
  overlay = false,
}: {
  variant: StoryFrameVariant
  text: string
  textScale: number
  color: string
  fontFamily: string
  fontWeight: 400 | 600 | 700 | 900
  backgroundColor: string
  outlineWidth: number
  outlineColor: string
  animation: StoryCaptionAnimation
  /** 미디어 위 오버레이 — 템플릿 밴드 스타일 없이 텍스트만 */
  overlay?: boolean
}) {
  const darkBackground = variant === "hot" || variant === "breaking"
  const effectiveColor = darkBackground && color === "#000000" ? "#ffffff" : color
  const caption = (
    <AutoFitCaption
      text={text}
      textScale={textScale}
      color={effectiveColor}
      fontFamily={variant === "diary" ? "'Noto Serif KR', serif" : fontFamily}
      fontWeight={fontWeight}
      backgroundColor={backgroundColor}
      outlineWidth={outlineWidth}
      outlineColor={outlineColor}
      animation={animation}
    />
  )

  if (overlay) {
    return <div className="w-full">{caption}</div>
  }

  if (variant === "shop") {
    return <section className="flex min-h-[24cqw] shrink-0 items-center justify-center bg-white px-[7%] py-[4%]">{caption}</section>
  }
  if (variant === "board") {
    return <section className="flex shrink-0 items-center border-l-[2cqw] border-[#006d70] bg-[#172020] px-[6%] py-[4%]">{caption}</section>
  }
  if (variant === "hot") {
    return <section className="flex shrink-0 items-center border-b-[0.35cqw] border-[#dbe3f1] bg-[#eff5ff] px-[7%] py-[4%]">{caption}</section>
  }
  if (variant === "best-comment") {
    return (
      <section className="shrink-0 bg-[#281f1c] px-[6%] py-[3.5%]">
        <div className="rounded-[2cqw] border-[0.35cqw] border-[#653429] bg-white px-[3cqw] py-[2.5cqw] shadow-sm">
          <div className="mb-[1cqw] font-black text-[#ad0d01]" style={{ fontSize: "2.2cqw" }}>베스트 댓글</div>
          {caption}
        </div>
      </section>
    )
  }
  if (variant === "chat") {
    return (
      <section className="flex shrink-0 items-start gap-[2cqw] bg-[#374752] px-[6%] py-[3.5%]">
        <span className="flex h-[7cqw] w-[7cqw] shrink-0 items-center justify-center rounded-full bg-white font-black" style={{ fontSize: "3cqw" }}>나</span>
        <div className="relative min-w-0 flex-1 rounded-[1.8cqw] bg-white px-[2cqw] py-[2.5cqw] shadow-sm">
          {caption}
          <span className="absolute -left-[1.2cqw] top-[2cqw] h-0 w-0 border-y-[1.2cqw] border-r-[1.8cqw] border-y-transparent border-r-white" />
        </div>
      </section>
    )
  }
  if (variant === "office") {
    return (
      <section className="shrink-0 bg-[#212223] px-[6%] py-[3.5%]">
        <div className="rounded-[1.5cqw] border-l-[1.2cqw] border-[#194eb7] bg-white px-[3cqw] py-[2.5cqw] shadow-sm">{caption}</div>
      </section>
    )
  }
  if (variant === "breaking") {
    return (
      <section className="flex shrink-0 items-center bg-[#c9252d] px-[5%] py-[3.5%]">
        <span className="mr-[2cqw] shrink-0 border-r border-white/40 pr-[2cqw] font-black text-white" style={{ fontSize: "2.5cqw" }}>핵심</span>
        {caption}
      </section>
    )
  }
  if (variant === "webtoon") {
    return (
      <section className="shrink-0 bg-[#1b1913] px-[6%] py-[3.5%]">
        <div className="rounded-[45%] border-[0.7cqw] border-black bg-white px-[5cqw] py-[3cqw] shadow-[1cqw_1cqw_0_#8b5cf6]">{caption}</div>
      </section>
    )
  }
  if (variant === "diary") {
    return (
      <section className="shrink-0 bg-[#282215] px-[7%] py-[4%]">
        <div className="border-y-[0.3cqw] border-[#55472a] py-[2.5cqw]">{caption}</div>
      </section>
    )
  }
  return <section className="flex shrink-0 items-center justify-center bg-white px-[7%] py-[3.5%]">{caption}</section>
}

function AutoFitTitle({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null)
  const [fontCqw, setFontCqw] = useState(5.0)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return

    const fit = () => {
      const max = 5.0
      const min = 2.4
      let size = max
      el.style.fontSize = `${size}cqw`
      el.style.whiteSpace = "nowrap"

      // 컨테이너 너비에 맞을 때까지 글자 크기를 줄입니다.
      let guard = 0
      while (el.scrollWidth > el.clientWidth + 1 && size > min && guard < 80) {
        size = Math.max(min, size - 0.12)
        el.style.fontSize = `${size}cqw`
        guard += 1
      }
      setFontCqw(Number(size.toFixed(2)))
    }

    fit()
    const parent = el.parentElement
    if (!parent) return
    const observer = new ResizeObserver(() => fit())
    observer.observe(parent)
    return () => observer.disconnect()
  }, [text])

  return (
    <p
      ref={ref}
      className="w-full overflow-hidden whitespace-nowrap font-black leading-none"
      style={{ fontSize: `${fontCqw}cqw` }}
      title={text}
    >
      {text}
    </p>
  )
}

/** 자막 한 줄 — truncate(...) 없이 글자 크기만 줄여 전체가 보이게 */
function AutoFitCaption({
  text,
  textScale = 1,
  color,
  fontFamily,
  fontWeight,
  backgroundColor,
  outlineWidth,
  outlineColor,
  animation,
}: {
  text: string
  textScale?: number
  color: string
  fontFamily: string
  fontWeight: 400 | 600 | 700 | 900
  backgroundColor: string
  outlineWidth: number
  outlineColor: string
  animation: StoryCaptionAnimation
}) {
  const motion = useCaptionMotionFrame(animation, text)
  const segments = captionSegments(animation, text, motion)
  const ref = useRef<HTMLParagraphElement>(null)
  const [fontCqw, setFontCqw] = useState(5.2 * textScale)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return

    const fit = () => {
      const max = 5.2 * textScale
      const min = 2.8 * Math.min(1, textScale)
      let size = max
      el.style.fontSize = `${size}cqw`
      el.style.whiteSpace = "nowrap"

      if (el.scrollWidth > el.clientWidth + 1) {
        let low = min
        let high = max
        // 선형 반복 대신 이진 탐색으로 레이아웃 측정 횟수를 줄입니다.
        for (let index = 0; index < 7; index += 1) {
          const middle = (low + high) / 2
          el.style.fontSize = `${middle}cqw`
          if (el.scrollWidth <= el.clientWidth + 1) low = middle
          else high = middle
        }
        size = low
        el.style.fontSize = `${size}cqw`
      }
      setFontCqw(Number(size.toFixed(2)))
    }

    fit()
    const parent = el.parentElement
    if (!parent) return
    const observer = new ResizeObserver(() => fit())
    observer.observe(parent)
    return () => observer.disconnect()
  }, [text, textScale])

  return (
    <p
      ref={ref}
      key={text}
      className="w-full overflow-hidden whitespace-nowrap text-center leading-none tracking-tight"
      style={{ fontSize: `${fontCqw}cqw`, color, fontFamily, fontWeight }}
      title={text}
      data-story-caption-text="true"
    >
      <span
        className="inline-block rounded-[1.2cqw] px-[1.5cqw] py-[0.8cqw]"
        style={{
          backgroundColor,
          WebkitTextStroke:
            outlineWidth > 0 ? `${outlineWidth * 0.12}cqw ${outlineColor}` : undefined,
          paintOrder: "stroke fill",
          opacity: motion.opacity,
          transform: `translateY(${motion.offsetEm}em) scale(${motion.scale})`,
        }}
      >
        {segments.map((segment, index) => (
          <span
            key={index}
            style={
              segment.hidden
                ? { opacity: 0 }
                : segment.keyword && motion.highlight > 0
                  ? {
                      color: CAPTION_KEYWORD_TEXT,
                      backgroundImage: `linear-gradient(${CAPTION_KEYWORD_BG}, ${CAPTION_KEYWORD_BG})`,
                      backgroundRepeat: "no-repeat",
                      backgroundSize: `${motion.highlight * 100}% 100%`,
                    }
                  : undefined
            }
          >
            {segment.text}
          </span>
        ))}
      </span>
    </p>
  )
}

/** 자막이 바뀔 때만 애니메이션 길이만큼 프레임을 돌리고, 끝나면 멈춤 */
function useCaptionMotionFrame(animation: StoryCaptionAnimation, text: string) {
  const [localSec, setLocalSec] = useState(Number.POSITIVE_INFINITY)

  // 페인트 전에 0초로 되돌려야 새 자막이 한 프레임 완성된 채로 번쩍이지 않음
  useLayoutEffect(() => {
    const durationSec = captionMotionDurationSec(animation, text)
    if (!durationSec) {
      setLocalSec(Number.POSITIVE_INFINITY)
      return
    }
    const startedAt = performance.now()
    let frameId = 0
    const tick = (now: number) => {
      const sec = (now - startedAt) / 1000
      setLocalSec(sec)
      if (sec < durationSec) frameId = requestAnimationFrame(tick)
    }
    setLocalSec(0)
    frameId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frameId)
  }, [animation, text])

  return captionMotionAt(animation, text, localSec)
}

function FrameVideo({
  src,
  playing,
  startSec = 0,
  endSec,
  fit = "cover",
  syncTimeSec,
  onElementChange,
  onTimeChange,
  onReady,
}: {
  src: string
  playing: boolean
  startSec?: number
  endSec?: number
  fit?: "cover" | "contain"
  syncTimeSec?: number
  onElementChange?: (video: HTMLVideoElement | null) => void
  onTimeChange?: (timeSec: number) => void
  onReady?: () => void
}) {
  const ref = useRef<HTMLVideoElement>(null)
  const [ready, setReady] = useState(true)
  const onReadyRef = useRef(onReady)
  onReadyRef.current = onReady

  useEffect(() => {
    // 이전 프레임이 유지된 상태에서 교체되므로, 로드 전에도 숨기지 않음
    setReady(true)
    onElementChange?.(ref.current)
    return () => onElementChange?.(null)
  }, [onElementChange, src])

  useEffect(() => {
    const video = ref.current
    if (!video) return
    if (playing && ready) void video.play().catch(() => undefined)
    else video.pause()
  }, [playing, src, startSec, endSec, ready])

  useEffect(() => {
    const video = ref.current
    if (
      !video ||
      !ready ||
      syncTimeSec == null ||
      !Number.isFinite(syncTimeSec)
    ) {
      return
    }
    const upper = endSec != null ? Math.max(startSec, endSec - 0.02) : syncTimeSec
    const target = Math.max(startSec, Math.min(syncTimeSec, upper))
    if (Math.abs(video.currentTime - target) <= (playing ? 0.25 : 0.06)) return
    try {
      video.currentTime = target
      onTimeChange?.(target)
    } catch {
      /* metadata 준비 전에는 loadedmetadata에서 다시 맞춥니다. */
    }
  }, [endSec, onTimeChange, playing, ready, startSec, syncTimeSec])

  const markReady = () => {
    setReady(true)
    onReadyRef.current?.()
  }

  return (
    <video
      ref={ref}
      src={src}
      muted
      playsInline
      preload="auto"
      className="h-full w-full"
      style={{ objectFit: fit, opacity: 1 }}
      onLoadedData={(event) => {
        const video = event.currentTarget
        const target = Math.max(0, startSec)
        if (target > 0.04 && Math.abs(video.currentTime - target) > 0.08) {
          const onSeeked = () => {
            video.removeEventListener("seeked", onSeeked)
            markReady()
            onTimeChange?.(video.currentTime)
            if (playing) void video.play().catch(() => undefined)
          }
          video.addEventListener("seeked", onSeeked)
          video.currentTime = target
        } else {
          markReady()
          onTimeChange?.(video.currentTime || target)
          if (playing) void video.play().catch(() => undefined)
        }
      }}
      onLoadedMetadata={(event) => {
        event.currentTarget.currentTime = Math.max(0, startSec)
        onTimeChange?.(Math.max(0, startSec))
      }}
      onTimeUpdate={(event) => {
        if (endSec != null && event.currentTarget.currentTime >= endSec) {
          event.currentTarget.currentTime = Math.max(0, startSec)
          onTimeChange?.(Math.max(0, startSec))
          if (playing) void event.currentTarget.play().catch(() => undefined)
          else event.currentTarget.pause()
          return
        }
        onTimeChange?.(event.currentTarget.currentTime)
      }}
      onEnded={(event) => {
        event.currentTarget.currentTime = Math.max(0, startSec)
        onTimeChange?.(Math.max(0, startSec))
        if (playing) void event.currentTarget.play().catch(() => undefined)
      }}
    />
  )
}

function FrameHeader({ settings }: { settings: StoryFrameSettings }) {
  const commonIconStyle = { width: "6.5cqw", height: "6.5cqw", strokeWidth: 3 }
  const template = STORY_FRAME_TEMPLATES.find((item) => item.id === settings.templateId)
  const background = template?.color || "#f7cf68"
  const foreground = template?.foreground || "#000000"
  const variant = template?.variant || "search"
  const channelName = (
    <strong className="truncate px-[3%]" style={{ fontSize: "6.5cqw" }}>
      {settings.channelName}
    </strong>
  )

  if (variant === "fullbleed") {
    return <FullBleedTitleBand settings={settings} accentColor={template?.coverAccent} />
  }

  return (
    <header
      className={`relative flex shrink-0 items-center justify-between px-[5%] py-[3.5%] ${
        template?.shop?.layout === "wings-note" ? "border-b-[0.55cqw] border-black" : ""
      }`}
      style={{ backgroundColor: background, color: foreground }}
    >
      {variant === "shop" ? (
        <ShopHeaderContent name={settings.channelName} shop={template?.shop} iconStyle={commonIconStyle} />
      ) : variant === "search" ? (
        <>
          <ArrowLeft style={commonIconStyle} />
          <ChannelPill name={settings.channelName} />
          <Menu style={commonIconStyle} />
        </>
      ) : variant === "pill" ? (
        <>
          <span className="w-[8cqw]" />
          <ChannelPill name={settings.channelName} />
          <span className="w-[8cqw]" />
        </>
      ) : variant === "minimal" ? (
        <>
          <ArrowLeft style={commonIconStyle} />
          {channelName}
          <EllipsisVertical style={commonIconStyle} />
        </>
      ) : variant === "star" ? (
        <>
          <Menu style={commonIconStyle} />
          {channelName}
          <Star style={{ ...commonIconStyle, fill: "currentColor" }} />
        </>
      ) : variant === "community" ? (
        <>
          <UserRound style={commonIconStyle} />
          {channelName}
          <Menu style={commonIconStyle} />
        </>
      ) : variant === "knowledge" ? (
        <>
          <Search style={{ ...commonIconStyle, color: "#777" }} />
          {channelName}
          <Menu style={{ ...commonIconStyle, color: "#777" }} />
        </>
      ) : variant === "dark" ? (
        <>
          <Menu style={commonIconStyle} />
          <span className="flex min-w-0 items-center gap-[2cqw]">
            <span className="h-[2cqw] w-[2cqw] rounded-full bg-red-500" />
            {channelName}
          </span>
          <Search style={commonIconStyle} />
        </>
      ) : variant === "story" ? (
        <>
          <Sparkles style={commonIconStyle} />
          <ChannelPill name={settings.channelName} />
          <Bell style={commonIconStyle} />
        </>
      ) : variant === "magazine" ? (
        <>
          <strong
            className="rounded-[1.2cqw] border-[0.45cqw] border-current px-[1.5cqw] py-[0.7cqw]"
            style={{ fontSize: "3.4cqw" }}
          >
            STORY
          </strong>
          {channelName}
          <Menu style={commonIconStyle} />
        </>
      ) : variant === "profile" ? (
        <>
          <span className="flex h-[8cqw] w-[8cqw] items-center justify-center rounded-full bg-white/70">
            <UserRound style={{ width: "5cqw", height: "5cqw", strokeWidth: 2.7 }} />
          </span>
          {channelName}
          <Bell style={commonIconStyle} />
        </>
      ) : variant === "emotion" ? (
        <>
          <Sparkles style={commonIconStyle} />
          {channelName}
          <Heart style={{ ...commonIconStyle, fill: "currentColor" }} />
        </>
      ) : variant === "cinema" ? (
        <>
          <Home style={commonIconStyle} />
          <span className="truncate px-[3%] font-black tracking-[0.08em]" style={{ fontSize: "5.5cqw" }}>
            {settings.channelName}
          </span>
          <Bookmark style={{ ...commonIconStyle, fill: "currentColor" }} />
        </>
      ) : variant === "heart" ? (
        <>
          <Heart style={{ ...commonIconStyle, fill: "currentColor" }} />
          {channelName}
          <MessageCircle style={commonIconStyle} />
        </>
      ) : variant === "essay" ? (
        <>
          <ArrowLeft style={commonIconStyle} />
          <span
            className="truncate px-[3%] font-bold"
            style={{ fontFamily: "'Noto Serif KR', serif", fontSize: "6.2cqw" }}
          >
            {settings.channelName}
          </span>
          <EllipsisVertical style={commonIconStyle} />
        </>
      ) : variant === "review" ? (
        <>
          <MessageCircle style={{ ...commonIconStyle, fill: "rgba(255,255,255,.18)" }} />
          {channelName}
          <Star style={{ ...commonIconStyle, fill: "currentColor" }} />
        </>
      ) : variant === "board" ? (
        <>
          <Users style={commonIconStyle} />
          <span className="truncate px-[3%] font-black" style={{ fontSize: "6cqw" }}>
            {settings.channelName}
          </span>
          <Menu style={commonIconStyle} />
        </>
      ) : variant === "hot" ? (
        <>
          <Flame style={{ ...commonIconStyle, fill: "#ffb020", color: "#ffb020" }} />
          <span className="flex min-w-0 flex-col px-[2%] leading-none">
            <strong className="truncate" style={{ fontSize: "5.5cqw" }}>
              {settings.channelName}
            </strong>
            <span className="mt-[1cqw] font-bold text-blue-100" style={{ fontSize: "2.3cqw" }}>
              실시간 인기글
            </span>
          </span>
          <Search style={commonIconStyle} />
        </>
      ) : variant === "best-comment" ? (
        <>
          <Trophy style={{ ...commonIconStyle, fill: "rgba(255,255,255,.22)" }} />
          <span className="truncate px-[3%] font-black" style={{ fontSize: "5.8cqw" }}>
            베스트 · {settings.channelName}
          </span>
          <MessageCircle style={commonIconStyle} />
        </>
      ) : variant === "chat" ? (
        <>
          <ArrowLeft style={commonIconStyle} />
          <span className="flex min-w-0 flex-col items-center leading-none">
            <strong className="truncate" style={{ fontSize: "5.8cqw" }}>
              {settings.channelName}
            </strong>
            <span className="mt-[1cqw] text-[#8f8130]" style={{ fontSize: "2.2cqw" }}>
              대화 중
            </span>
          </span>
          <Send style={commonIconStyle} />
        </>
      ) : variant === "office" ? (
        <>
          <Briefcase style={{ ...commonIconStyle, fill: "rgba(255,255,255,.2)" }} />
          <span className="flex min-w-0 items-center gap-[2cqw]">
            {channelName}
            <span
              className="shrink-0 rounded-full border border-white/60 px-[1.3cqw] py-[0.5cqw] font-black"
              style={{ fontSize: "2.2cqw" }}
            >
              익명
            </span>
          </span>
          <Bell style={commonIconStyle} />
        </>
      ) : variant === "breaking" ? (
        <>
          <Newspaper style={commonIconStyle} />
          <span className="flex min-w-0 items-center gap-[2cqw]">
            <span
              className="shrink-0 bg-white px-[1.4cqw] py-[0.6cqw] font-black text-[#d33135]"
              style={{ fontSize: "2.5cqw" }}
            >
              속보
            </span>
            <strong className="truncate" style={{ fontSize: "5.3cqw" }}>
              {settings.channelName}
            </strong>
          </span>
          <Menu style={commonIconStyle} />
        </>
      ) : variant === "webtoon" ? (
        <>
          <MessageCircle style={{ ...commonIconStyle, fill: "white", color: "white" }} />
          <strong
            className="-rotate-1 truncate rounded-[1.5cqw] border-[0.5cqw] border-white bg-black/15 px-[3cqw] py-[1.2cqw]"
            style={{ fontSize: "5.5cqw" }}
          >
            {settings.channelName}
          </strong>
          <Sparkles style={commonIconStyle} />
        </>
      ) : variant === "diary" ? (
        <>
          <PenLine style={commonIconStyle} />
          <span
            className="truncate px-[3%] font-bold"
            style={{ fontFamily: "'Noto Serif KR', serif", fontSize: "5.8cqw" }}
          >
            오늘의 기록 · {settings.channelName}
          </span>
          <Bookmark style={commonIconStyle} />
        </>
      ) : (
        <>
          <Zap style={{ ...commonIconStyle, fill: "currentColor" }} />
          <span className="-skew-x-6 truncate px-[3%] font-black" style={{ fontSize: "6.5cqw" }}>
            {settings.channelName}
          </span>
          <Search style={commonIconStyle} />
        </>
      )}
    </header>
  )
}

function ShopHeaderContent({
  name,
  shop,
  iconStyle,
}: {
  name: string
  shop?: ShopHeaderStyle
  iconStyle: { width: string; height: string; strokeWidth: number }
}) {
  const Icon = shop?.icon
  const icon = Icon ? (
    shop?.iconBadgeColor ? (
      <span
        className="flex h-[9cqw] w-[9cqw] shrink-0 items-center justify-center rounded-full"
        style={{ backgroundColor: shop.iconBadgeColor, color: "#1a1a1a" }}
      >
        <Icon style={{ width: "6cqw", height: "6cqw", strokeWidth: 2.4 }} />
      </span>
    ) : (
      <Icon style={{ width: "6.5cqw", height: "6.5cqw", strokeWidth: 2.6 }} />
    )
  ) : null
  const nameText = (
    <strong
      className="truncate"
      style={{ fontSize: `${shop?.nameSizeCqw ?? 6.2}cqw`, fontFamily: shop?.nameFont }}
    >
      {name}
    </strong>
  )
  const adTag = shop?.adTag ? (
    <span
      className="absolute right-[2.5%] top-[8%] rounded-[0.6cqw] border border-current px-[1cqw] font-bold opacity-60"
      style={{ fontSize: "2.2cqw" }}
    >
      광고
    </span>
  ) : null

  if (shop?.layout === "wings-note") {
    const noteIconStyle = { width: "7cqw", height: "7cqw", strokeWidth: 2.3 }
    return (
      <>
        <Menu style={noteIconStyle} />
        <span className="flex-1" />
        {Icon ? <Icon style={noteIconStyle} /> : null}
      </>
    )
  }

  if (shop?.layout === "menu-search") {
    return (
      <>
        <Menu style={iconStyle} />
        <span className="flex min-w-0 flex-1 items-center justify-center gap-[2cqw]">
          {icon}
          {nameText}
        </span>
        <Search style={iconStyle} />
        {adTag}
      </>
    )
  }

  return (
    <span className="flex min-w-0 flex-1 items-center justify-center gap-[2cqw] py-[0.6cqw]">
      {shop?.iconSide === "right" ? null : icon}
      {nameText}
      {shop?.iconSide === "right" ? icon : null}
      {adTag}
    </span>
  )
}

/** 풀화면 자막형: 헤더 대신 검은 띠에 흰 줄 + 강조색 줄 제목 */
function FullBleedTitleBand({
  settings,
  accentColor,
}: {
  settings: StoryFrameSettings
  accentColor?: string
}) {
  const lines = resolveStoryCoverLines({ ...settings, coverEnabled: true })
  return (
    <header className="flex shrink-0 flex-col items-center justify-center gap-[1.2cqw] bg-[#111111] px-[5%] py-[4.5%] text-center font-black leading-tight">
      {lines?.top ? (
        <p className="w-full truncate text-white" style={{ fontSize: "4.6cqw" }}>
          {lines.top}
        </p>
      ) : null}
      <p
        className="w-full truncate"
        style={{ fontSize: "5.6cqw", color: accentColor || DEFAULT_STORY_COVER_ACCENT }}
      >
        {lines?.accent || settings.videoTitle}
      </p>
    </header>
  )
}

function ChannelPill({ name }: { name: string }) {
  return (
    <div className="flex min-w-0 flex-1 items-center justify-center gap-[3%] rounded-full border-[0.7cqw] border-black bg-white px-[6%] py-[2.5%]">
      <strong className="truncate" style={{ fontSize: "6cqw" }}>
        {name}
      </strong>
      <Search className="shrink-0" style={{ width: "6cqw", height: "6cqw", strokeWidth: 3 }} />
    </div>
  )
}
