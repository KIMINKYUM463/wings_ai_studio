/** 숙소 페이지에 사진이 많을 때(최대 80장 넘음) 앞쪽은 객실만 이어짐 → 전체를 번호 붙은 한 장으로 모아 AI 가 골고루 고름 */

/** n 개 중 k 개를 처음부터 끝까지 고르게 */
export function spreadIndexes(n: number, k: number): number[] {
  if (n <= k) return Array.from({ length: n }, (_, i) => i)
  return Array.from({ length: k }, (_, i) => Math.floor((i * n) / k))
}

/** AI 답(1부터 세는 번호) → 0부터 세는 번호 k 개. 모자라면 고르게 뽑은 것으로 채우되, 쓰면 안 된다고 한 사진(bad)은 넣지 않음 */
export function parsePhotoPicks(raw: unknown, n: number, k: number): number[] {
  const { picks, bad } = (raw ?? {}) as { picks?: unknown; bad?: unknown }
  const indexes = (list: unknown) => (Array.isArray(list) ? list : []).map((x) => Number(x) - 1).filter((i) => Number.isInteger(i) && i >= 0 && i < n)
  const banned = new Set(indexes(bad))
  const rest = spreadIndexes(n, n).filter((i) => !banned.has(i))
  const fill = [...spreadIndexes(n, k), ...rest].filter((i) => !banned.has(i))
  return [...new Set([...indexes(picks).filter((i) => !banned.has(i)), ...fill])].slice(0, Math.min(n, k))
}

/** 영상에 쓰면 안 되는 사진: 할인·광고 글씨, 알아볼 수 있는 얼굴, 볼 것 없는 곳(변기·주차장·빈 복도) */
export type PhotoSkip = "text" | "face" | "dull"
const SKIP_FIRST: PhotoSkip[] = ["text", "face", "dull"]

/** 안 쓸 사진을 뺌. 장면이 너무 적어지지 않게 min 장은 남김 (나쁜 순서대로 뺌) */
export function dropSkipped<T extends { id: string; video?: unknown }>(photos: T[], skip: Map<string, string | undefined>, min = 5): T[] {
  const out = [...photos]
  for (const why of SKIP_FIRST)
    for (const p of photos)
      // 직접 찍어 올린 영상은 사용자가 고른 것이라 그대로 둠
      if (skip.get(p.id) === why && !p.video && out.length > min) out.splice(out.indexOf(p), 1)
  return out
}

/** 숙소 페이지는 1000px 짜리를 쓰지만 같은 서버에 큰 원본이 있음. 세로 영상은 높이 1920 이 필요해서 큰 것을 받음 */
export function largePhotoUrl(url: string): string {
  // 쿠팡 미리보기 주소는 다시 압축한 것이고 세로 사진은 위아래가 잘려 있음 → 뒤에 붙은 원본 주소로
  const coupang = url.match(/^https:\/\/[\w.-]+\.coupangcdn\.com\/.*\/remote\/[^/]+(\/image\/.+)$/)
  if (coupang) return `https://image.coupangcdn.com${coupang[1]}`
  return url.replace(
    /^(https:\/\/(?:i\.travelapi\.com|images\.trvl-media\.com)\/lodging\/[^?]+?)(?:_[a-z])?\.jpg(?:\?.*)?$/i,
    "$1.jpg?impolicy=resizecrop&rw=3000&ra=fit"
  )
}

export const PHOTO_PICK_PROMPT = (n: number, k: number) => `번호(1~${n})가 붙은 숙소 사진을 한 장에 모은 그림이다. 여행 릴스에 쓸 사진 ${k}장을 고른다.
고르는 순서대로 앞에 쓴다:
1. 수영장·온천·스파·자쿠지·물놀이: 서로 다른 장소나 각도로 2~3장
2. 바깥 전경·바다나 산 전망·야경: 2장
3. 그 숙소만의 시설이나 공간(라운지·루프탑·체험·테라스): 2장
4. 객실: 창밖 풍경이나 특별한 구조가 보이는 것으로 2장까지
5. 레스토랑·카페 공간: 1장
규칙: 같은 장소를 거의 같은 각도로 찍은 사진은 하나만. 음식만 크게 찍은 사진은 뺀다. 해당하는 사진이 없으면 다른 항목으로 채워 정확히 ${k}장.
bad: 절대 쓰지 않을 사진의 번호를 모두 적는다. 할인·가격·이벤트·안내 글씨나 큰 로고가 박힌 사진, 배너·지도·평면도, 사람 얼굴을 알아볼 수 있는 사진(멀리 있거나 뒷모습이면 괜찮다), 변기가 보이는 화장실, 주차장, 빈 복도·엘리베이터. 간판이나 건물에 원래 붙어 있는 글씨는 괜찮다. bad 에 적은 번호는 picks 에 넣지 않는다.
JSON만 출력: {"picks":[번호, ...],"bad":[번호, ...]}`

/** 9:16 로 자를 때 사진에서 남는 가로 구간 (사진 너비를 1로). 세로 사진이면 전체. drawPhoto 와 같은 계산 */
export function cropWindow(aspect: number, focusX = 0.5): { left: number; width: number } {
  const width = Math.min(1, 9 / 16 / aspect)
  return { width, left: Math.min(1 - width, Math.max(0, focusX - width / 2)) }
}

/** 숙소에서 받은 객실명 같은 사실만 앞에 남기고 AI 설명은 새것으로 바꿈 (다시 분석할 때마다 길어지지 않게) */
export function mergePhotoNote(p: { id: string; note?: string }, seen: string): string | undefined {
  if (!seen) return p.note
  const fact = p.id.startsWith("cp-") ? (p.note ?? "").split(" · ")[0]!.trim() : ""
  return fact && fact !== "대표 사진" && !seen.includes(fact) ? `${fact} · ${seen}` : seen
}
