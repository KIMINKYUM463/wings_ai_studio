/**
 * 템플릿의 영상 자리 비율 바꾸기 (1080x1920 기준).
 * - default: 템플릿 그대로
 * - square: 1:1 정사각
 * - fill: 영상 자리 아래 끝을 화면 아래까지 늘림 (보드형이면 약 2:3)
 * 영상 아래에 빈 공간이 있는 템플릿(게시판·스토리 ver1 등)에만 적용한다.
 */
export type VideoFit = 'default' | 'square' | 'fill';
export const VIDEO_FITS: VideoFit[] = ['default', 'square', 'fill'];

const H = 1920;

export function canFitVideo(video: { y: number; h: number }): boolean {
  return video.y > 0 && video.y + video.h < H - 4;
}

type FitLayer = { kind: string; slot?: unknown; x?: number; y?: number; w?: number; h?: number };
type Fittable = { video: { x: number; y: number; w: number; h: number }; layers?: FitLayer[] };

/** 이 아래에 있는 고정 글자는 뺀다 (영상 내내 화면 하단에 떠 있게 되므로) */
const BOTTOM_Y = 1500;
/** 여행 템플릿에 사용자가 직접 적은 지역·가격·기간은 남긴다 */
const KEEP_SLOTS = new Set<unknown>(['location', 'price', 'period']);

/** 하단 고정 글자(코멘트·구매 안내·고정 문구)와, 그 글자만 담고 있던 띠를 뺀다 */
function dropBottomText<L extends FitLayer>(layers: L[], videoBottom: number): L[] {
  const isBottom = (l: L) => l.kind === 'text' && l.y! >= BOTTOM_Y && !KEEP_SLOTS.has(l.slot);
  const gone = layers.filter(isBottom);
  const inside = (r: L, l: L) => l.x! >= r.x! && l.x! <= r.x! + r.w! && l.y! >= r.y! && l.y! <= r.y! + r.h!;
  // 폴라로이드 틀처럼 영상 바깥을 두르는 부분 폭 rect 는 디자인이라 남긴다
  const emptied = (r: L) => (r.kind === 'rect' || r.kind === 'rrect') && r.y! >= BOTTOM_Y && (r.w! >= 1080 || r.y! < videoBottom) && gone.some((l) => inside(r, l));
  const strips = layers.filter(emptied);
  // 빠지는 띠 안에 놓인 작은 상자(NEWS 라벨 등)도 같이 뺀다
  const onStrip = (l: L) => l.kind !== 'text' && strips.some((r) => inside(r, l) && l.x! + (l.w ?? 0) <= r.x! + r.w! && l.y! + (l.h ?? 0) <= r.y! + r.h!);
  return layers.filter((l) => !isBottom(l) && !emptied(l) && !onStrip(l));
}

export function applyVideoFit<T extends Fittable>(t: T, fit?: string): T {
  const base = t.layers ? { ...t, layers: dropBottomText(t.layers, t.video.y + t.video.h) } : t;
  if (!fit || fit === 'default' || !canFitVideo(t.video)) return base;
  const room = H - t.video.y;
  const h = fit === 'square' ? Math.min(t.video.w, room) : fit === 'fill' ? room : t.video.h;
  return { ...base, video: { ...t.video, h } };
}
