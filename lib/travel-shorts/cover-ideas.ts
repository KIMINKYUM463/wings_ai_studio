/**
 * 썸네일 문구 추천. 근거: 2026-12-13 숙소 지도 인기 릴스 상위 54개 썸네일을 직접 봄(열린 48개).
 * 두 줄 문구가 거의 전부였고 질문·의심형 20, 가격형 10, 해외 비교형 8 (docs/travel-shorts-thumbnail-2026-12.md)
 */
export type CoverIdea = { kind: string; lines: [string, string] }

export const COVER_IDEAS_SYSTEM = `너는 한국 숙소 릴스의 썸네일 문구 작가다. 조회수 상위 릴스 썸네일에서 실제로 쓰는 방식으로 두 줄 문구를 쓴다.
방식(서로 다른 방식으로 6개):
- 의심: 믿기 어렵다는 질문. 예 「수영장이 / 어디까지 이어져요..?」 「여기가 진짜 / 호텔이라고..?」
- 해외비교: 한국 같지 않다는 말. 예 「일본 안 가도 되는 / 온천 숙소」 「여기 한국 맞아? / 바다 앞 한옥마을」
- 가격: 가격이 놀랍다는 말. 예 「양 옆이 계곡인데 / 1박 8만원대..?!」 (가격 칸에 값이 있을 때만)
- 유일한장면: 여기서만 되는 구체적인 장면. 예 「거실에서 낚시하는 / 말도 안 되는 펜션」 「객실 사이로 / 계곡이 흐르는 곳」
- 반전: 종류와 다른 수준. 예 「호텔인 줄 알았던 / 숲속 글램핑」
규칙:
- 예시 문장을 베끼지 말고 이 숙소 이야기로 쓴다.
- 주어진 정보에 있는 사실만 쓴다. 없는 시설·숫자·가격·순위·「유일」「최초」를 지어내지 않는다. 「숙소에 안 맞는 방식」은 건너뛰고 다른 방식을 하나 더 쓴다.
- 한 줄은 공백 빼고 4~12자. 두 줄을 이어 읽으면 무슨 숙소인지 알 수 있어야 한다.
- 숙소 이름은 쓰지 않는다. 힐링·감성·완벽 같은 흐린 말 금지. 이모지 금지.
JSON만 출력: {"ideas":[{"kind":"의심","lines":["윗줄","아랫줄"]}]}`

const PRICE = /\d[\d,.]*\s*(만|천)?\s*원|만\s*원|반값|특가|할인|무료|공짜/

/** 모델 답 → 쓸 수 있는 문구만. 가격을 안 넣었는데 가격을 말하면 버림 */
export function parseCoverIdeas(raw: unknown, o: { hasPrice: boolean; placeName: string }): CoverIdea[] {
  const list = (raw as { ideas?: unknown })?.ideas
  if (!Array.isArray(list)) return []
  const name = o.placeName.replace(/\s/g, "")
  const seen = new Set<string>()
  return list.flatMap((x): CoverIdea[] => {
    const lines = Array.isArray(x?.lines) ? x.lines.filter((l: unknown): l is string => typeof l === "string").flatMap((l: string) => l.split("/")).map((l: string) => l.trim()) : []
    const [a, b] = lines
    if (lines.length !== 2 || !a || !b) return []
    const joined = `${a}${b}`.replace(/\s/g, "")
    if ([a, b].some((l) => l.replace(/\s/g, "").length > 14)) return []
    if (!o.hasPrice && PRICE.test(`${a} ${b}`)) return []
    if (name.length >= 2 && joined.includes(name)) return []
    if (seen.has(joined)) return []
    seen.add(joined)
    return [{ kind: typeof x.kind === "string" ? x.kind.slice(0, 8) : "", lines: [a, b] }]
  }).slice(0, 6)
}
