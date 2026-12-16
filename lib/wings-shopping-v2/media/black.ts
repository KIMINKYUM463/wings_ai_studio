/** 화면의 98% 이상이 거의 검정이면 장면 전환용 검은 화면으로 본다 (어두운 장면은 남김) */
export const BLACK_DETECT = 'blackdetect=d=0.03:pic_th=0.98:pix_th=0.06';

/** blackdetect 로그에서 검은 구간(초)을 읽는다 */
export function parseBlackSpans(log: string): [number, number][] {
  return [...log.matchAll(/black_start:\s*([\d.]+)\s+black_end:\s*([\d.]+)/g)].map((m) => [parseFloat(m[1]!), parseFloat(m[2]!)]);
}
