/** 버전2 프로젝트 보관 규칙. 화면과 서버가 같이 쓴다 (서버 전용 기능을 불러오지 말 것) */
export const V2_RETENTION_DAYS = 7;

/** 이 시각 전에는 아무것도 지우지 않는다: 안내를 먼저 보여 주고 완성 영상을 내려받을 시간을 준다 */
export const V2_PURGE_STARTS_AT = '2026-12-30T00:00:00+09:00';

export const V2_RETENTION_NOTICE = '프로젝트는 마지막으로 연 날부터 7일 동안만 보관돼요. 완성 영상은 미리 내려받아 주세요.';

const DAY = 24 * 60 * 60 * 1000;

/** 마지막으로 쓴 시각 → 지워지는 시각 (ms) */
export function v2ExpiresAt(lastUsedAt: number): number {
  return Math.max(lastUsedAt + V2_RETENTION_DAYS * DAY, Date.parse(V2_PURGE_STARTS_AT));
}
