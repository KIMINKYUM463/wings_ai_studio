/** 쿠팡 외 숙소·여행 페이지 → 숙소 정보·사진 (서버 전용). schema.org JSON-LD 와 OG 태그를 읽는다 */

import { parseStayPage } from "@/lib/travel-shorts/stay-page"
import type { TravelPhotoRole, TravelPlatform } from "@/lib/travel-shorts/types"
import { TRAVEL_MAX_PHOTOS } from "@/lib/travel-shorts/types"
import { regionFromAddress, type CoupangTravelImport } from "@/lib/travel-shorts/coupang-travel"

export type TravelImport = CoupangTravelImport & { platform: TravelPlatform; priceText: string }

const PLATFORM_HOSTS: Array<[RegExp, TravelPlatform]> = [
  [/(^|\.)coupang\.com$/, "coupang-travel"],
  [/(^|\.)yeogi\.com$|(^|\.)goodchoice\.kr$/, "yeogi"],
  [/(^|\.)yanolja\.com$/, "yanolja"],
  [/(^|\.)agoda\.(com|co\.kr)$/, "agoda"],
  [/(^|\.)myrealtrip\.com$/, "myrealtrip"],
  [/(^|\.)klook\.com$/, "klook"],
]

export function detectTravelPlatform(url: string): TravelPlatform {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "")
    return PLATFORM_HOSTS.find(([re]) => re.test(host))?.[1] ?? "other"
  } catch {
    return "other"
  }
}

const PRIVATE_HOST =
  /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?$|\[?f[cd][0-9a-f]{2}:|metadata\.google)/i

/** 서버가 대신 여는 주소는 공개 http(s) 만 (내부망 요청 차단) */
export function assertPublicHttpUrl(raw: string): URL {
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    throw new Error("올바른 링크가 아니에요.")
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("http(s) 링크만 넣을 수 있어요.")
  if (PRIVATE_HOST.test(url.hostname)) throw new Error("내부 네트워크 주소는 가져올 수 없어요.")
  return url
}

type Ld = Record<string, unknown>
const LODGING = /Hotel|LodgingBusiness|Resort|BedAndBreakfast|Hostel|Motel|VacationRental|Campground|Product|TouristTrip|TouristAttraction|Accommodation/i

const flatten = (node: unknown): Ld[] =>
  Array.isArray(node)
    ? node.flatMap(flatten)
    : node && typeof node === "object"
      ? [node as Ld, ...((node as Ld)["@graph"] ? flatten((node as Ld)["@graph"]) : [])]
      : []

const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "")
const decode = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">")

function images(v: unknown): string[] {
  if (!v) return []
  if (typeof v === "string") return [v]
  if (Array.isArray(v)) return v.flatMap(images)
  if (typeof v === "object") return images((v as Ld).url ?? (v as Ld).contentUrl)
  return []
}

function meta(html: string, key: string): string {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]*>`, "i")
  const tag = html.match(re)?.[0]
  return tag ? decode(tag.match(/content=["']([^"']*)["']/i)?.[1] ?? "").trim() : ""
}

function price(offers: unknown, range: unknown): string {
  const list = Array.isArray(offers) ? offers : offers ? [offers] : []
  for (const o of list as Ld[]) {
    const n = Number(str(o.lowPrice ?? o.price).replace(/[^\d.]/g, ""))
    if (n > 0) {
      const cur = str(o.priceCurrency).toUpperCase()
      return cur && cur !== "KRW" ? `${cur} ${n.toLocaleString()}~` : `1박 ${Math.round(n).toLocaleString("ko-KR")}원~`
    }
  }
  const won = str(range).match(/([\d,]{4,})\s*원/)?.[1]
  return won ? `1박 ${won}원~` : str(range)
}

/** 순서대로 사진 역할을 정해 준다 (첫 장은 대표 컷). AI 분류 단계에서 다시 고친다 */
const ROLE_CYCLE: TravelPhotoRole[] = ["hero", "room", "unique", "room", "food", "unique", "around", "unique"]

export function parseGenericTravelHtml(html: string, pageUrl: string): TravelImport {
  const nodes = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].flatMap((m) => {
    try {
      return flatten(JSON.parse(m[1]))
    } catch {
      return []
    }
  })
  const lodging = nodes.find((n) => LODGING.test(String(n["@type"] ?? "")))
  const rawTitle = str(lodging?.name) || meta(html, "og:title") || decode(html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? "").trim()
  const placeName = rawTitle.split(/\s[|\-–]\s/)[0].replace(/\s*[([].*?[)\]]\s*/g, " ").trim().slice(0, 60)

  const addr = lodging?.address
  const address =
    addr && typeof addr === "object"
      ? [str((addr as Ld).addressRegion), str((addr as Ld).addressLocality), str((addr as Ld).streetAddress)].filter(Boolean).join(" ")
      : str(addr)
  const rating = lodging?.aggregateRating as Ld | undefined
  const ratingText = rating?.ratingValue ? `평점 ${Number(str(rating.ratingValue)).toFixed(1)}${rating.reviewCount ? ` (후기 ${str(rating.reviewCount)}개)` : ""}` : ""
  const description = (str(lodging?.description) || meta(html, "og:description")).replace(/\s+/g, " ").slice(0, 200)
  // "○○의 후기, 가격을 확인하고 … 예약하세요" 같은 사이트 광고 문구는 숙소 정보가 아님
  const intro = /예약하세요|가격을 확인/.test(description) ? "" : description
  const page = parseStayPage(html)
  const korean = address.replace(/^대한민국\s*/, "")

  const urls = [...page.photos, ...images(lodging?.image), meta(html, "og:image"), meta(html, "og:image:secure_url"), meta(html, "twitter:image")]
    .filter(Boolean) // 빈 값은 new URL("", pageUrl) 이 페이지 주소가 되어 사진으로 섞임
    .map((u) => {
      try {
        const abs = new URL(u, pageUrl)
        return abs.protocol === "https:" || abs.protocol === "http:" ? abs.toString() : ""
      } catch {
        return ""
      }
    })
    .filter(Boolean)
  // 크기만 다른 같은 사진(?width=...)은 한 장으로
  const photoKey = (u: string) => (/\.(jpe?g|png|webp|avif)\?/i.test(u) ? u.split("?")[0] : u)
  const photos = urls
    .filter((u, i) => urls.findIndex((v) => photoKey(v) === photoKey(u)) === i)
    .slice(0, TRAVEL_MAX_PHOTOS)
    .map((url, i) => ({ url, role: ROLE_CYCLE[i % ROLE_CYCLE.length], note: "" }))

  return {
    finalUrl: pageUrl,
    placeName,
    region: page.city && !/^[가-힣]/.test(korean) ? page.city : regionFromAddress(korean),
    highlights: [ratingText, ...page.facilities, page.review && `후기 요약: ${page.review}`, intro && `소개: ${intro}`].filter(Boolean).join("\n"),
    photos,
    platform: detectTravelPlatform(pageUrl),
    priceText: lodging ? price(lodging.offers, lodging.priceRange) : "",
  }
}

export async function fetchGenericTravelProduct(rawUrl: string): Promise<TravelImport> {
  const url = assertPublicHttpUrl(rawUrl)
  const res = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml",
      "Accept-Language": "ko-KR,ko;q=0.9",
    },
    redirect: "follow",
    signal: AbortSignal.timeout(16_000),
  })
  assertPublicHttpUrl(res.url || url.toString())
  if (res.status === 403 || res.status === 429) {
    throw new Error("이 사이트는 자동으로 가져오는 걸 막아 뒀어요. 쿠팡 트래블이나 마이리얼트립 링크를 넣거나, 다음 단계에서 사진을 직접 올려 주세요.")
  }
  if (!res.ok) throw new Error(`숙소 페이지를 열지 못했어요 (${res.status}). 숙소 상세 페이지 링크인지 확인해 주세요.`)
  const data = parseGenericTravelHtml(await res.text(), res.url || url.toString())
  if (!data.placeName || !data.photos.length) {
    throw new Error("이 페이지에서 숙소 정보를 찾지 못했어요. 숙소 상세 페이지 링크를 넣어 주세요.")
  }
  return data
}
