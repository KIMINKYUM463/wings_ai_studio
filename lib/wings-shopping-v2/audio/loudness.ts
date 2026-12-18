/** 완성 영상 소리 크기 목표 (유튜브·틱톡 기준) */
export const TARGET_LUFS = -14;

/** loudnorm 측정 결과(stderr)에서 목표까지 올리거나 내릴 dB. 읽지 못하거나 무음이면 0 */
export function gainToTarget(stderr: string, target = TARGET_LUFS): number {
  const m = /"input_i"\s*:\s*"(-?[\d.]+)"/.exec(stderr);
  const i = m ? Number(m[1]) : NaN;
  if (!Number.isFinite(i) || i < -60) return 0;
  return Math.max(-20, Math.min(20, target - i));
}
