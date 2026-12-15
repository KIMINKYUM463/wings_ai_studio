/** 쿠팡 트래블 숙소 페이지 → 숙소 정보·사진 */

import type { TravelPhotoRole } from "@/lib/travel-shorts/types"

/** 쿠팡은 클라우드 서버(Vercel·엔진 서버)의 접속을 막음 → 화면에서 사용자가 연 페이지를 붙여넣게 안내 */
export const COUPANG_BLOCKED = "쿠팡이 우리 서버의 접속을 막아 자동으로 가져오지 못했어요."

// 쿠팡 트래블 숙소 링크는 trip.coupang.com 과 travel.coupang.com 두 주소로 다 나온다
const ALLOWED_HOSTS = ["coupang.com", "link.coupang.com", "trip.coupang.com", "travel.coupang.com", "www.coupang.com"]
/** 앞쪽에 골고루 놓을 장수. 나머지 사진도 뒤에 모두 붙임 */
const MAX_PHOTOS = 8

export type CoupangTravelImport = {
  finalUrl: string
  placeName: string
  region: string
  highlights: string
  photos: Array<{ url: string; role: TravelPhotoRole; note: string }>
  /** 상세페이지에 붙은 긴 안내 그림. 안에 든 사진은 화면에서 잘라 씀 (detail-cut) */
  detailImages?: string[]
  /** 숙박이 아니라 입장권 */
  ticket?: boolean
  /** 예: 1박 129,000원~ (날짜마다 달라질 수 있음) */
  priceText?: string
}

function hostAllowed(raw: string): boolean {
  try {
    const { protocol, hostname } = new URL(raw)
    return protocol === "https:" && ALLOWED_HOSTS.includes(hostname.toLowerCase())
  } catch {
    return false
  }
}

const PROVINCE_SHORT: Array<[RegExp, string]> = [
  [/^서울/, "서울"],
  [/^부산/, "부산"],
  [/^대구/, "대구"],
  [/^인천/, "인천"],
  [/^광주/, "광주"],
  [/^대전/, "대전"],
  [/^울산/, "울산"],
  [/^세종/, "세종"],
  [/^제주/, "제주"],
  [/^경기/, "경기"],
  [/^강원/, "강원"],
  [/^충청북|^충북/, "충북"],
  [/^충청남|^충남/, "충남"],
  [/^전라북|^전북/, "전북"],
  [/^전라남|^전남/, "전남"],
  [/^경상북|^경북/, "경북"],
  [/^경상남|^경남/, "경남"],
]

/** "전라북도 부안군 변산면 ..." → "전북 부안" */
export function regionFromAddress(address: string): string {
  const [first = "", second = ""] = address.trim().split(/\s+/)
  const province = PROVINCE_SHORT.find(([re]) => re.test(first))?.[1]
  if (!province) return [first, second].filter(Boolean).join(" ")
  const city = second.replace(/(특별자치시|특별자치도|시|군|구)$/, "")
  const isMetro = ["서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종"].includes(province)
  return isMetro || !city ? province : `${province} ${city}`
}

/** "소노벨 변산 (구 대명리조트 변산/...)" → "소노벨 변산" */
function shortPlaceName(name: string): string {
  return name.replace(/\s*[([（][^)\]）]*[)\]）]\s*/g, " ").replace(/^\[[^\]]+\]\s*/, "").trim() || name.trim()
}

function roleForGroup(type: string, name: string): TravelPhotoRole {
  const key = `${type} ${name}`.toLowerCase()
  if (/pool|spa|수영장|풀장|자쿠지|스파|워터파크|온천|노천탕/.test(key)) return "water"
  if (/view|전경|외관|외부|뷰|오션|야경/.test(key)) return "hero"
  if (/room|객실|침실|욕실/.test(key)) return "room"
  if (/dining|restaurant|food|식당|레스토랑|조식|다이닝|카페/.test(key)) return "food"
  if (/around|주변|관광|landmark/.test(key)) return "around"
  return "unique"
}

/** 썸네일·크롭 경로를 잘리지 않은 큰 이미지로 */
function fullImageUrl(path: string): string {
  const idx = path.indexOf("/image/travelSeller/")
  if (idx >= 0) return `https://thumbnail.coupangcdn.com/thumbnails/remote/1200x1200ex${path.slice(idx)}`
  return path.startsWith("//") ? `https:${path}` : path
}

type RawImage = { originImagePath?: string; description?: string }
type RawGroup = { type?: string; name?: string; images?: RawImage[] }

/** 객실 사진이 대부분인 숙소가 많아, 비슷한 컷이 이어지지 않게 역할별 상한을 둠 */
const ROLE_CAP: Partial<Record<TravelPhotoRole, number>> = { room: 3, food: 2 }
const MIN_PHOTOS = 5

export function pickPhotos(groups: RawGroup[]): CoupangTravelImport["photos"] {
  const capped = pickPhotosWithCap(groups, ROLE_CAP)
  const first = capped.length >= MIN_PHOTOS ? capped : pickPhotosWithCap(groups, {})
  const seen = new Set(first.map((p) => p.url))
  const rest = [...groups]
    .sort((a, b) => Number(a.type === "all") - Number(b.type === "all"))
    .flatMap((g) =>
      (g.images ?? []).map((img) => ({
        url: img.originImagePath ? fullImageUrl(img.originImagePath) : "",
        role: g.type === "all" ? ("unique" as TravelPhotoRole) : roleForGroup(g.type ?? "", g.name ?? ""),
        note: (img.description ?? "").trim().slice(0, 40),
      }))
    )
    .filter((p) => p.url && !seen.has(p.url) && seen.add(p.url))
  return [...first, ...rest]
}

/** 전경 → 부대시설 → 객실 순으로 그룹을 돌아가며, 같은 설명(같은 객실 타입)은 한 장씩만 */
function pickPhotosWithCap(
  groups: RawGroup[],
  cap: Partial<Record<TravelPhotoRole, number>>
): CoupangTravelImport["photos"] {
  const specific = groups.filter((g) => g.type !== "all" && g.images?.length)
  const pools = (specific.length ? specific : groups).map((g) => ({
    role: g.type === "all" ? ("unique" as TravelPhotoRole) : roleForGroup(g.type ?? "", g.name ?? ""),
    images: [...(g.images ?? [])],
  }))
  const order: TravelPhotoRole[] = ["hero", "unique", "room", "food", "around"]
  pools.sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role))

  const picked: CoupangTravelImport["photos"] = []
  const seenPath = new Set<string>()
  const seenNote = new Set<string>()
  let progressed = true
  while (picked.length < MAX_PHOTOS && progressed) {
    progressed = false
    for (const pool of pools) {
      const limit = cap[pool.role]
      if (limit !== undefined && picked.filter((p) => p.role === pool.role).length >= limit) continue
      while (pool.images.length) {
        const img = pool.images.shift()!
        const path = img.originImagePath ?? ""
        const note = (img.description ?? "").trim()
        if (!path || seenPath.has(path)) continue
        if (note && seenNote.has(note) && pool.images.length) continue
        seenPath.add(path)
        if (note) seenNote.add(note)
        picked.push({ url: fullImageUrl(path), role: pool.role, note: note.slice(0, 40) })
        progressed = true
        break
      }
      if (picked.length >= MAX_PHOTOS) break
    }
  }
  return picked
}

type RawProduct = {
  /** ACCOMMODATION | TICKET ... */
  productType?: string
  productName?: string
  location?: { address?: string }
  imageGroups?: RawGroup[]
  facilities?: Array<{ title?: string; facilities?: Array<{ description?: string }> }>
  introductions?: Array<{ themes?: string[]; description?: string }>
  productReview?: { ratingAverage?: number; ratingCount?: number }
  bestReview?: {
    reviewContent?: { title?: string }
    attachmentInfo?: { attachments?: Array<{ originPath?: string; attachmentType?: string; blinded?: boolean }> }
  }
  content?: { content?: string }
  representativeVendorItem?: { price?: Record<string, unknown> }
}

/** 상세페이지 HTML 안의 쿠팡 그림 주소 */
function detailImageUrls(content: unknown): string[] {
  if (typeof content !== "string") return []
  const urls = [...content.matchAll(/<img[^>]+src=["']((?:https:)?\/\/[\w.-]+\.coupangcdn\.com\/[^"']+)["']/gi)].map((m) => m[1]!.replace(/^\/\//, "https://"))
  return [...new Set(urls)].slice(0, 20)
}

function buildHighlights(product: RawProduct): string {
  const lines: string[] = []
  const facilityGroup =
    product.facilities?.find((f) => f.title?.includes("인기")) ??
    product.facilities?.find((f) => f.title === "편의시설")
  const facilityNames = (facilityGroup?.facilities ?? [])
    .map((f) => f.description ?? "")
    .filter((d) => d && !/주차|엘리베이터|WIFI|인터넷/i.test(d))
  if (facilityNames.length) lines.push(`편의시설: ${facilityNames.slice(0, 6).join(", ")}`)

  const themes = product.introductions?.[0]?.themes ?? []
  if (themes.length) lines.push(`어울리는 여행: ${themes.slice(0, 5).join(", ")}`)

  const review = product.productReview
  if (review?.ratingAverage && review?.ratingCount) {
    lines.push(`쿠팡 평점 ${Number(review.ratingAverage).toFixed(1)} (후기 ${review.ratingCount}개)`)
  }
  const bestTitle = product.bestReview?.reviewContent?.title
  if (bestTitle) lines.push(`실제 후기 한마디: "${bestTitle.slice(0, 40)}"`)

  const intro = (product.introductions?.[0]?.description ?? "")
    .replace(/\s+/g, " ")
    .trim()
  if (intro) lines.push(`소개: ${intro.slice(0, 160)}`)
  return lines.join("\n")
}

export async function fetchCoupangTravelProduct(rawUrl: string): Promise<CoupangTravelImport> {
  const url = rawUrl.trim()
  if (!hostAllowed(url)) throw new Error("쿠팡 링크(https://...coupang.com)를 넣어 주세요.")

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
  const finalUrl = res.url || url
  if (!hostAllowed(finalUrl)) throw new Error("쿠팡 페이지로 연결되지 않는 링크입니다.")
  if (res.status === 403) throw new Error(COUPANG_BLOCKED)
  if (!res.ok) {
    throw new Error(
      `쿠팡 페이지를 열지 못했습니다. (${res.status}) 쿠팡 트래블 숙소·티켓 상세 링크(trip.coupang.com/tp/products/...)인지 확인해 주세요.`
    )
  }

  return parseCoupangTravelHtml(await res.text(), finalUrl)
}

/** 숙소 페이지 소스 → 정보·사진 주소. 서버가 연 페이지와 사용자가 붙여넣은 페이지가 같이 씀 */
export function parseCoupangTravelHtml(html: string, finalUrl: string): CoupangTravelImport {
  const id = finalUrl.match(/\/products\/(\d+)/)?.[1]
  if (id && !html.includes(id)) throw new Error("고른 숙소와 다른 페이지예요. 「숙소 페이지 열기」로 연 화면에서 복사해 주세요.")
  const json = html.match(/<script[^>]*id="travel-detail-product-data"[^>]*>([\s\S]*?)<\/script>/)?.[1]
  if (!json) {
    throw new Error("쿠팡 트래블 숙소 페이지가 아니에요. 숙소 상세 링크인지, 붙여넣었다면 Ctrl+U 로 연 창에서 복사했는지 확인해 주세요.")
  }
  const data = JSON.parse(json) as { product?: RawProduct; productBasis?: { productName?: string } }
  const product = data.product ?? {}
  const fullName = String(product.productName ?? data.productBasis?.productName ?? "")
  const photos = pickPhotos(product.imageGroups ?? [])
  // 베스트 후기에 손님이 올린 사진 (실제 투숙 컷이라 신뢰도가 높음) — 최대 2장
  let reviews = 0
  for (const a of (product.bestReview?.attachmentInfo?.attachments ?? []).slice(0, 6)) {
    if (reviews >= 2) break
    if (a.attachmentType !== "IMAGE" || a.blinded || !a.originPath) continue
    const url = a.originPath.startsWith("//") ? `https:${a.originPath}` : a.originPath
    if (!photos.some((p) => p.url === url)) photos.splice(MAX_PHOTOS + reviews++, 0, { url, role: "unique", note: "실제 후기 사진" })
  }
  if (!fullName && !photos.length) throw new Error("숙소 정보를 찾지 못했습니다.")
  const pr = product.representativeVendorItem?.price ?? {}
  const won = [pr.unitPrice, pr.salePrice, pr.previewFinalUnitPrice].find((v): v is number => typeof v === "number" && v > 0)

  return {
    finalUrl,
    placeName: shortPlaceName(fullName),
    region: regionFromAddress(String(product.location?.address ?? "")),
    highlights: buildHighlights(product),
    photos,
    detailImages: detailImageUrls(product.content?.content),
    ticket: product.productType === "TICKET",
    priceText: won ? `1박 ${Math.round(won).toLocaleString("ko-KR")}원~` : "",
  }
}
