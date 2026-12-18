/**
 * 장면 느낌 바꾸기(중복 방지): 색감·확대. 원본 영상과 똑같아 보이지 않게 장면마다 다르게 준다.
 * 렌더(ffmpeg 필터)와 미리보기(CSS)가 같은 값을 쓴다.
 */
export const LOOK_COLORS = ['none', 'warm', 'cool', 'bright', 'vivid', 'soft'] as const;
export type LookColor = (typeof LOOK_COLORS)[number];
export const LOOK_COLOR_LABEL: Record<LookColor, string> = {
  none: '원본', warm: '따뜻하게', cool: '시원하게', bright: '밝게', vivid: '선명하게', soft: '부드럽게',
};
export const LOOK_ZOOMS = [1, 1.08, 1.15, 1.25] as const;
export type ClipLook = { color?: LookColor; zoom?: number };

const FFMPEG_COLOR: Record<LookColor, string> = {
  none: '',
  warm: 'colorbalance=rs=0.07:gs=0.01:bs=-0.07:rm=0.05:bm=-0.05',
  cool: 'colorbalance=rs=-0.06:bs=0.07:rm=-0.03:bm=0.05',
  bright: 'eq=brightness=0.05:contrast=1.05:saturation=1.08',
  vivid: 'eq=contrast=1.1:saturation=1.3',
  soft: 'eq=contrast=0.93:saturation=0.85:brightness=0.03',
};
const CSS_COLOR: Record<LookColor, string> = {
  none: '',
  warm: 'sepia(0.18) saturate(1.12)',
  cool: 'hue-rotate(-10deg) saturate(1.05) brightness(1.02)',
  bright: 'brightness(1.1) contrast(1.05) saturate(1.08)',
  vivid: 'contrast(1.1) saturate(1.3)',
  soft: 'contrast(0.93) saturate(0.85) brightness(1.04)',
};

export function isLookColor(v: unknown): v is LookColor {
  return typeof v === 'string' && (LOOK_COLORS as readonly string[]).includes(v);
}
const zoomOf = (l?: ClipLook) => Math.min(1.5, Math.max(1, l?.zoom ?? 1));
export const hasLook = (l?: ClipLook) => !!l && ((l.color && l.color !== 'none') || zoomOf(l) > 1.001);

/** w×h 로 맞춘 화면 뒤에 붙이는 ffmpeg 필터 (없으면 빈 문자열). 확대는 가운데 기준, 크기는 그대로 */
export function lookFilter(l: ClipLook | undefined, w: number, h: number): string {
  if (!hasLook(l)) return '';
  const z = zoomOf(l);
  const even = (x: number) => Math.round(x / 2) * 2;
  return [
    ...(z > 1.001 ? [`scale=${even(w * z)}:${even(h * z)}`, `crop=${w}:${h}`] : []),
    ...(FFMPEG_COLOR[l!.color ?? 'none'] ? [FFMPEG_COLOR[l!.color ?? 'none']] : []),
  ].join(',');
}

/** 미리보기용 CSS (좌우반전 포함) */
export function lookStyle(clip?: { flip?: boolean; look?: ClipLook } | null): { transform?: string; filter?: string } | undefined {
  if (!clip || (!clip.flip && !hasLook(clip.look))) return undefined;
  const z = zoomOf(clip.look);
  const t = [z > 1.001 ? `scale(${z})` : '', clip.flip ? 'scaleX(-1)' : ''].filter(Boolean).join(' ');
  const f = CSS_COLOR[clip.look?.color ?? 'none'];
  return { ...(t ? { transform: t } : {}), ...(f ? { filter: f } : {}) };
}

/** 장면마다 다른 느낌을 골고루 나눠 준다 (중복 방지 한 번에 적용). 같은 원본의 이웃 장면끼리 겹치지 않게 순서대로 돌린다 */
export function autoLooks(ids: string[]): Record<string, ClipLook> {
  const colors = LOOK_COLORS.filter((c) => c !== 'none');
  const zooms = [1.08, 1.15, 1.12, 1.2];
  return Object.fromEntries(ids.map((id, i) => [id, { color: colors[i % colors.length], zoom: zooms[i % zooms.length] }]));
}
