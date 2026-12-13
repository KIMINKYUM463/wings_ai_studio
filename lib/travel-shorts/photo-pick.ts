/** 숙소 페이지에 사진이 많을 때(최대 80장 넘음) 앞쪽은 객실만 이어짐 → 전체를 번호 붙은 한 장으로 모아 AI 가 골고루 고름 */

/** n 개 중 k 개를 처음부터 끝까지 고르게 */
export function spreadIndexes(n: number, k: number): number[] {
  if (n <= k) return Array.from({ length: n }, (_, i) => i)
  return Array.from({ length: k }, (_, i) => Math.floor((i * n) / k))
}

/** AI 답(1부터 세는 번호) → 0부터 세는 번호 k 개. 모자라면 고르게 뽑은 것으로 채움 */
export function parsePhotoPicks(raw: unknown, n: number, k: number): number[] {
  const list = (raw as { picks?: unknown })?.picks
  const picked = [...new Set((Array.isArray(list) ? list : []).map((x) => Number(x) - 1))].filter((i) => Number.isInteger(i) && i >= 0 && i < n)
  return [...new Set([...picked, ...spreadIndexes(n, k)])].slice(0, Math.min(n, k))
}

/** 숙소 페이지는 1000px 짜리를 쓰지만 같은 서버에 큰 원본이 있음. 세로 영상은 높이 1920 이 필요해서 큰 것을 받음 */
export function largePhotoUrl(url: string): string {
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
규칙: 같은 장소를 거의 같은 각도로 찍은 사진은 하나만. 화장실, 사람 얼굴 클로즈업, 음식만 크게 찍은 사진, 빈 복도, 글자 이미지는 뺀다. 해당하는 사진이 없으면 다른 항목으로 채워 정확히 ${k}장.
JSON만 출력: {"picks":[번호, ...]}`
