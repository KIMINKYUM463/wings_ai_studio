/**
 * 첫 화면 표지·썸네일 모양 변형 ('top' 표지: 위 띠 + 큰 2줄 제목 + 아래 문장 줄).
 * 같은 구성에서 띠 색·투명도·구분선·강조색만 바꾼다. 썸네일 스튜디오와 영상 렌더가 같이 쓴다.
 */
export type CoverVariant = {
  id: string;
  name: string;
  description: string;
  /** 위 띠 (위쪽 절반, 아래쪽 절반) */
  band: [string, string];
  /** 0 불투명 ~ 1 투명 */
  bandAlpha?: number;
  /** 띠 아래쪽 가로 줄 */
  rule?: string;
  strip: string;
  stripText: string;
  /** 문장 줄 아래 굵은 줄 */
  stripRule?: string;
  /** 지정하면 템플릿 강조색 대신 이 색 */
  accent?: string;
  topText?: string;
  outline?: boolean;
  /** 문장 줄을 위→아래 그라데이션으로 (지정하면 strip 대신) */
  stripGradient?: [string, string];
  /** stripRule 두께(px, 기본 8) */
  stripRuleH?: number;
  /** 제목 외곽선 두께 = 글자 크기 × 이 값 (기본 0.07). 얇게 하고 그림자로 깊이를 주면 고급스러워 보인다 */
  outlineRatio?: number;
  /** 제목 그림자 거리(px) */
  shadow?: number;
  /** 제목 글꼴 패밀리 (fonts.ts family) */
  font?: string;
  /** 제목 자간(px, 음수면 촘촘) */
  spacing?: number;
};

/** 고급형 '다큐 띠' 표지 (인기 쇼핑 썰 채널 문법: 숯색 그라데이션 띠 + 얇은 외곽선·그림자 + 좁은 굵은 고딕 + 그라데이션 문장 줄) */
const doc = (id: string, name: string, description: string, accent: string, extra: Partial<CoverVariant> = {}): CoverVariant => ({
  id, name, description, band: ['#141414', '#3a3a3a'], accent,
  strip: '#ffffff', stripGradient: ['#ffffff', '#e4e4e4'], stripText: '#111111', stripRule: '#2a2a2a', stripRuleH: 3,
  outlineRatio: 0.035, shadow: 4, spacing: -1, ...extra,
});

export const COVER_VARIANTS: CoverVariant[] = [
  { id: 'dark', name: '다크 띠', description: '짙은 회색 띠 + 강조색 둘째 줄 (기본)', band: ['#1a1a1a', '#2e2e2e'], strip: '#ffffff', stripText: '#000000' },
  { id: 'smoke', name: '반투명 띠', description: '영상이 비치는 반투명 띠 + 흰 구분선', band: ['#202020', '#202020'], bandAlpha: 0.38, rule: '#ffffff', strip: '#ffffff', stripText: '#000000', accent: '#20e3ff' },
  { id: 'black', name: '블랙 박스', description: '완전 검정 띠 + 노랑 강조', band: ['#000000', '#000000'], strip: '#ffffff', stripText: '#000000', stripRule: '#000000', accent: '#ffe14d' },
  { id: 'neon', name: '네온 그린', description: '검정 띠 + 형광 연두 강조', band: ['#0b0b0b', '#141414'], strip: '#ffffff', stripText: '#000000', accent: '#8dff3c' },
  { id: 'red', name: '레드 경고', description: '검정 띠 + 빨강 강조, 경고·폭로형', band: ['#111111', '#1c1c1c'], rule: '#ff3b30', strip: '#ffffff', stripText: '#000000', accent: '#ff4d3d' },
  doc('doc-cyan', '다큐 띠 · 시안', '숯색 그라데이션 띠 + 시안 강조 + 그림자 (고급형 썰 기본)', '#22e0ff'),
  doc('doc-lime', '다큐 띠 · 연두', '숯색 그라데이션 띠 + 형광 연두 강조, 신기한 발명품형', '#8cff3c'),
  doc('doc-red', '다큐 띠 · 빨강', '숯색 그라데이션 띠 + 빨강 강조, 반전·경고형', '#ff3b30'),
  doc('doc-gold', '다큐 띠 · 골드', '숯색 그라데이션 띠 + 골드 강조, 프리미엄 살림템', '#ffc93c'),
  doc('doc-gray', '다큐 띠 · 회색 줄', '숯색 띠 + 시안 강조 + 연회색 문장 줄 (차분한 정보형)', '#22e0ff', { strip: '#d9d9d9', stripGradient: ['#e6e6e6', '#cdcdcd'] }),
  { id: 'night', name: '나이트 문장', description: '반투명 띠 + 검정 문장 줄 (흰 글씨)', band: ['#000000', '#000000'], bandAlpha: 0.3, strip: '#111111', stripText: '#ffffff', accent: '#ffe14d' },
];

export const coverVariant = (id?: string): CoverVariant => COVER_VARIANTS.find((v) => v.id === id) ?? COVER_VARIANTS[0];

/**
 * 표지 제목 띠 높이와 제목 묶음의 가운데 위치 (1080×1920 기준 px).
 * 인스타·틱톡 프로필 목록이 위 240px 을 잘라내므로 제목은 그 아래에 둔다.
 */
export const COVER_BAND_H = 700;
export const COVER_TITLE_CENTER_Y = 453;
/** 표지 두 줄 제목의 줄 간격 (글자 크기 대비) */
export const COVER_LINE_HEIGHT = 1;
