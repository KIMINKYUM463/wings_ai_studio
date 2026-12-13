/** 자막의 핵심 단어 색, 시설 운영 조건 안내, 낮 → 밤 사진 순서 (순수 함수) */

import type { TravelLangId } from "./langs.ts"
import type { TravelPhoto, TravelScene } from "./types.ts"

/** 사람들이 숙소를 고르는 이유가 되는 말 — 긴 말이 앞에 와야 통째로 잡힘 */
const KEYWORD =
  /(?:(?:야외|실내|개별|전용|프라이빗|무제한) ?)?(?:인피니티풀|온수풀|키즈풀|수영장|워터파크|워터슬라이드|미끄럼틀|풀빌라|노천탕|온천탕|온천풀|온천|스파(?!게티)|자쿠지|사우나|찜질방|바[비베]큐장?|불멍|모닥불|캠프파이어|벽난로|노을|일몰|일출|야경|오션뷰|마운틴뷰|시티뷰|바다|통창|테라스|루프탑|라운지|정원|조식|뷔페|와인|눈썰매장?|스키장|키즈카페|독채|복층|신축)/

/** 자막 한 줄에서 색을 입힐 곳 [시작, 끝]. 여러 군데면 눈이 흩어져서 한 줄에 하나만 */
export function keywordSpan(row: string): [number, number] | null {
  const m = KEYWORD.exec(row)
  return m ? [m.index, m.index + m[0].length] : null
}

const FACILITIES = [/수영장|풀장|온수풀|인피니티풀|키즈풀|온천풀|물놀이|미끄럼틀|워터/, /썰매|스키/, /노천탕|온천탕|자쿠지|스파/]
const CONDITION = /운영|개장|오픈|한정|에만|이용|기간/
const YEAR_ROUND = /사계절|연중|온수|실내/

/**
 * 숙소 정보에 「수영장은 여름에만 운영」처럼 적혀 있고 장면이 그 시설이면 화면에 붙일 안내.
 * 후기는 다녀온 때를 말하는 것이라 보지 않음
 */
export function seasonNote(highlights: string, scene: string): string | undefined {
  for (const part of highlights.split(/\n/).filter((l) => !/후기/.test(l)).flatMap((l) => l.split(/[.,·!]/))) {
    const months = /(\d{1,2})월?\s*[~\-–]\s*(\d{1,2})월/.exec(part)
    const season = /여름|하절기/.test(part) ? "여름 시즌 운영" : /겨울|동절기/.test(part) ? "겨울 시즌 운영" : /시즌/.test(part) ? "시즌에만 운영" : ""
    if ((!months && !season) || /사계절|연중/.test(part)) continue
    if (!CONDITION.test(part) && !/\([^)]*(?:여름|겨울|시즌|월)[^)]*\)/.test(part)) continue
    if (!FACILITIES.some((f) => f.test(part) && f.test(scene))) continue
    // 여름 야외 수영장 안내가 사계절 온수풀·실내 수영장 장면에 붙지 않게
    if (YEAR_ROUND.test(scene) && !YEAR_ROUND.test(part)) continue
    return months ? `${months[1]}~${months[2]}월 운영` : season
  }
  return undefined
}

const SEASON_WORDS: Record<TravelLangId, [summer: string, winter: string, seasonal: string]> = {
  en: ["Summer only", "Winter only", "Seasonal"],
  ja: ["夏季のみ営業", "冬季のみ営業", "季節限定"],
  "zh-TW": ["僅夏季開放", "僅冬季開放", "季節性開放"],
  es: ["Solo en verano", "Solo en invierno", "Solo en temporada"],
  vi: ["Chỉ mở mùa hè", "Chỉ mở mùa đông", "Mở theo mùa"],
  id: ["Hanya musim panas", "Hanya musim dingin", "Hanya musim tertentu"],
}

/** 외국어 버전의 안내. 계절 안내가 아닌 직접 쓴 글은 한국어가 남지 않게 뺌 */
export function localSeasonNote(badge: string | undefined, lang: TravelLangId): string | undefined {
  const [summer, winter, seasonal] = SEASON_WORDS[lang]
  if (!badge) return undefined
  return /여름/.test(badge) ? summer : /겨울/.test(badge) ? winter : /시즌|\d월/.test(badge) ? seasonal : undefined
}

const TIME_RANK = { day: 0, sunset: 1, night: 2 }

/** 첫 사진(가장 눈길 끄는 컷)은 그대로, 나머지는 낮 → 노을 → 밤. 같은 때끼리는 원래 순서 */
export function dayToNight<T extends Pick<TravelPhoto, "time">>(photos: T[]): T[] {
  const rank = (p: T) => TIME_RANK[p.time ?? "day"]
  return [...photos.slice(0, 1), ...photos.slice(1).sort((a, b) => rank(a) - rank(b))]
}

/**
 * 밤 장면까지 온 뒤 「꼭 가 보세요」 같은 마무리 말에서 낮 사진으로 되돌아가면, 밤 사진을 그대로 이어서 보여 줌.
 * 마무리 말이 시설을 말하면 그 사진이 필요하니 그대로 둠
 */
export function endAtNight(scenes: TravelScene[], timeOf: (photoId: string) => TravelPhoto["time"]): TravelScene[] {
  const [prev, last] = scenes.slice(-2)
  const late = prev && ["sunset", "night"].includes(timeOf(prev.photoId) ?? "")
  if (!last || !late || timeOf(last.photoId) !== "day" || keywordSpan(last.line)) return scenes
  return [...scenes.slice(0, -2), { ...prev, line: `${prev.line.trim()} ${last.line.trim()}`.trim() }]
}

/** 대본·사진 맞추기 AI 에 주는 사진 이름. 노을·밤이면 표시를 붙임 */
export const photoLabel = (p: Pick<TravelPhoto, "note" | "time">): string =>
  p.note && p.time === "night" ? `${p.note} (밤)` : p.note && p.time === "sunset" ? `${p.note} (노을)` : p.note ?? ""
