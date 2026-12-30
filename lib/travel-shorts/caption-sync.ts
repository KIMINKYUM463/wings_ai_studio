/** 자막 조각이 실제로 말해지는 시각을 목소리 파형에서 찾음 (순수 함수) */

const FRAME_SEC = 0.01
/** 가장 큰 소리보다 이만큼(dB) 작으면 숨 고르는 틈 */
const GAP_DB = 26
/** 쉼표에서 쉰 틈의 최소 길이. 자음 사이의 짧은 틈(0.11초까지)과 헷갈리지 않게 */
const MIN_GAP_FRAMES = 13

/** 읽는 데 걸리는 길이 어림: 한글·한자 한 자 = 1, 숫자는 길게(13만 → 십삼만), 라틴 글자는 짧게 */
export const spokenLength = (s: string) =>
  [...s].reduce((n, c) => n + (/[0-9]/.test(c) ? 1.6 : /[a-zà-ɏ]/i.test(c) ? 0.45 : /[\p{L}]/u.test(c) ? 1 : 0), 0)

/** 문장이 끝난 자리인지. 대본에는 온점이 없으므로 끝맺는 말로도 앎 (필요·중요·수요 는 아님) */
export const endsSentence = (s: string) => /(?:[.!?…~。！？]|[^필중수]요|죠|니다)\s*$/.test(s)

/** 한국어 대본·자막에서 온점을 뺌. 문장이 바뀌는 자리는 줄바꿈으로 (4.5km 같은 숫자는 그대로) */
export const noPeriods = (line: string) =>
  !/[가-힣]/.test(line) || !line.includes(".")
    ? line
    : line
        .replace(/\.{2,}/g, " ")
        .replace(/\.(?=["'”’」』)])/g, "")
        .replace(/\.(?![0-9A-Za-z])\s*|(?<=[가-힣])\.\s*/g, "\n")
        .split("\n")
        .map((row) => row.replace(/ {2,}/g, " ").trim())
        .filter(Boolean)
        .join("\n")

/** 조각 사이마다 쉼표를(문장 끝에는 온점을) 넣어 읽힘 → 조각이 바뀌는 자리마다 들리는 틈이 생겨 정확한 시각을 찾을 수 있음 */
export const speechText = (chunks: string[]) =>
  chunks.map((c, i) => (/[.,!?…~。、！？]$/.test(c) ? c : /[가-힣]$/.test(c) && endsSentence(c) ? `${c}.` : i === chunks.length - 1 ? c : `${c},`)).join(" ")

/** 둘째 조각부터 말이 시작되는 시각(초). 조각 수만큼 뚜렷한 틈이 없으면 null */
export function captionStarts(samples: Float32Array, sampleRate: number, chunks: string[]): number[] | null {
  if (chunks.length < 2) return []
  const size = Math.round(FRAME_SEC * sampleRate)
  const db: number[] = []
  for (let i = 0; i + size <= samples.length; i += size) {
    let sum = 0
    for (let k = i; k < i + size; k += 1) sum += samples[k]! * samples[k]!
    db.push(10 * Math.log10(sum / size + 1e-9))
  }
  const quiet = db.reduce((a, b) => Math.max(a, b), -90) - GAP_DB
  const first = db.findIndex((v) => v >= quiet)
  const last = db.length - 1 - [...db].reverse().findIndex((v) => v >= quiet)
  if (first < 0) return null
  const gaps: Array<{ from: number; to: number }> = []
  for (let i = first, from = -1; i <= last; i += 1) {
    if (db[i]! < quiet) from = from < 0 ? i : from
    else if (from >= 0) {
      if (i - from >= MIN_GAP_FRAMES) gaps.push({ from, to: i })
      from = -1
    }
  }
  const need = chunks.length - 1
  if (gaps.length < need) return null
  // 조각 길이에서 어림한 자리와 가깝고 오래 쉰 틈들을 차례대로 고름
  const lengths = chunks.map(spokenLength)
  const perUnit = (last - first) / Math.max(1, lengths.reduce((a, b) => a + b, 0))
  let best = gaps.map((g) => ({ cost: fit(g.from - first, lengths[0]! * perUnit) - rest(g), path: [g] }))
  for (let k = 1; k < need; k += 1) {
    best = gaps.map((g, j) => {
      const prev = best.slice(0, j).map((b, i) => ({ b, cost: b.cost + fit(g.from - gaps[i]!.to, lengths[k]! * perUnit) }))
      if (!prev.length) return { cost: Infinity, path: [g] }
      const min = prev.reduce((x, y) => (y.cost < x.cost ? y : x))
      return { cost: min.cost - rest(g), path: [...min.b.path, g] }
    })
  }
  const end = best.map((b) => b.cost + fit(last - b.path[b.path.length - 1]!.to, lengths[need]! * perUnit))
  const at = end.indexOf(Math.min(...end))
  if (!Number.isFinite(end[at]!)) return null
  return best[at]!.path.map((g) => g.to * FRAME_SEC)
}

/** 쉼을 못 찾았을 때 글자 수로 어림한 시각(초). 조각마다 다시 읽히면 음성 요청 횟수가 몇 배로 늘어남 */
export function guessStarts(durationSec: number, chunks: string[]): number[] {
  const lengths = chunks.map((c) => Math.max(1, spokenLength(c)))
  const total = lengths.reduce((a, b) => a + b, 0)
  let at = 0
  return lengths.slice(0, -1).map((n) => (at += (n / total) * durationSec))
}

const fit = (got: number, want: number) => (Math.abs(got - want) / Math.max(20, want)) * 2
const rest = (g: { from: number; to: number }) => Math.min(20, g.to - g.from) / 10
