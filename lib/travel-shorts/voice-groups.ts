/**
 * 장면마다 따로 읽으면 문장이 토막 나고 장면 사이가 비어 들림 → 한 문장을 이루는 장면들은 한 번에 읽고,
 * 글자 수 비율로 장면 시각만 나눔. 길이를 직접 고른 장면은 그 뒤를 채워야 해서 따로 읽음
 */
export function voiceGroups(scenes: Array<{ line: string; sec?: number }>): number[][] {
  const groups: number[][] = []
  scenes.forEach((s, i) => {
    const prev = scenes[i - 1]
    const apart = !prev || /[.?!…~。！？][\s"'”’]*$/.test(prev.line) || prev.sec || s.sec
    if (apart) groups.push([i])
    else groups[groups.length - 1]!.push(i)
  })
  return groups
}

/** 문장 길이를 장면별 글자 수로 나눔 */
export function splitByChars(lines: string[], total: number): number[] {
  const chars = lines.map((l) => Math.max(1, l.replace(/[^\p{L}\p{N}]/gu, "").length))
  const sum = chars.reduce((a, b) => a + b, 0)
  return chars.map((c) => (total * c) / sum)
}
