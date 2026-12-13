/** 마이리얼트립 숙소 페이지: JSON-LD 에는 사진이 3장뿐이라 페이지 데이터(__NEXT_DATA__)와 편의 시설 칸을 더 읽는다 */
export type StayPageExtras = { photos: string[]; city: string; facilities: string[]; review: string }

const PLAIN = /프런트|프론트|WiFi|와이파이|엘리베이터|흡연|금연|객실 수|더보기/i

function findStay(node: unknown): Record<string, any> | null {
  if (!node || typeof node !== "object") return null
  const n = node as Record<string, any>
  if (Array.isArray(n.header?.images)) return n
  for (const v of Object.values(n)) {
    const hit = findStay(v)
    if (hit) return hit
  }
  return null
}

export function parseStayPage(html: string): StayPageExtras {
  const out: StayPageExtras = { photos: [], city: "", facilities: [], review: "" }
  const raw = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1]
  if (raw) {
    try {
      const stay = findStay(JSON.parse(raw))
      out.photos = (stay?.header.images ?? []).filter((u: unknown): u is string => typeof u === "string" && u.startsWith("http"))
      const city = stay?.metaInfo?.region?.metaCityName
      out.city = typeof city === "string" ? city.trim() : ""
      const review = raw.match(/"representReviewComment":("(?:[^"\\]|\\.)*")/)?.[1]
      if (review) out.review = String(JSON.parse(review)).replace(/\s+/g, " ").trim().slice(0, 160)
    } catch {
      // 페이지 모양이 바뀌면 JSON-LD 로만 채움
    }
  }
  const block = html.match(/편의 시설<\/h2>([\s\S]*?)객실 선택<\/h2>/)?.[1]
  if (block) {
    out.facilities = [...block.replace(/<style[\s\S]*?<\/style>/g, "").matchAll(/>([^<>]{2,40})</g)]
      .map((m) => m[1].trim().replace(/\s*\(요금 별도\)/, " (유료)"))
      .filter((t, i, a) => t && !PLAIN.test(t) && a.indexOf(t) === i)
      .slice(0, 8)
  }
  return out
}
