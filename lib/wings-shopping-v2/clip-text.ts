import type { Clip } from './types';

/** 장면 화면에서 박힌 글자(중국어 자막·문구·로고)가 덮는 비율 0~1. textBoxes 는 0~1000 [ymin,xmin,ymax,xmax] */
export function textArea(c: Pick<Clip, 'textBoxes' | 'hasBurnedText'>): number {
  const boxes = c.textBoxes ?? [];
  if (!boxes.length) return c.hasBurnedText ? 0.03 : 0;
  return Math.min(1, boxes.reduce((s, [y0, x0, y1, x1]) => s + Math.max(0, y1 - y0) * Math.max(0, x1 - x0), 0) / 1e6);
}

/** 워터마크 정도(2% 이하)만 있는 장면은 '글자 거의 없음'으로 본다 */
export const LITTLE_TEXT = 0.02;

/** 대본에 쓸 장면: 글자 거의 없는 장면이 6개 이상이면 그것만, 아니면 글자 적은 순으로 절반(최소 6개) */
export function lowTextPool<T extends Pick<Clip, 'textBoxes' | 'hasBurnedText'>>(clips: T[]): T[] {
  const little = clips.filter((c) => textArea(c) <= LITTLE_TEXT);
  if (little.length >= 6 || clips.length <= 6) return little.length >= 6 ? little : clips;
  return [...clips].sort((a, b) => textArea(a) - textArea(b)).slice(0, Math.max(6, Math.ceil(clips.length / 2)));
}

/** 모자이크로 덮어도 티가 나는 글자 양 (테스트: 15% 넘는 장면은 화면 대부분이 모자이크) */
export const HEAVY_TEXT = 0.15;

type AutoClip = Pick<Clip, 'textBoxes' | 'hasBurnedText' | 'offProduct' | 'excluded' | 'autoOut'>;

/** 새로 분석한 장면을 자동으로 뺄지: 다른 상품이거나 글자가 너무 많으면 뺀다 */
export function autoOutReason(c: AutoClip): Clip['autoOut'] {
  if (c.offProduct) return 'product';
  if (textArea(c) > HEAVY_TEXT) return 'text';
  return undefined;
}

/** 쓸 장면이 min 개보다 적으면 자동으로 뺀 장면 중 글자 적은 것부터 되살린다 (다른 상품은 마지막). 사람이 뺀 장면은 건드리지 않는다 */
export function keepMinimum<T extends AutoClip>(clips: T[], min = 6): void {
  let short = min - clips.filter((c) => !c.excluded).length;
  if (short <= 0) return;
  // 다른 상품 장면은 되살리지 않는다 (엉뚱한 상품이 영상에 섞이는 것보다 '영상 더 담기' 안내가 낫다)
  const back = clips.filter((c) => c.excluded && c.autoOut === 'text').sort((a, b) => textArea(a) - textArea(b));
  for (const c of back) {
    if (short-- <= 0) break;
    c.excluded = false;
    c.autoOut = undefined;
  }
}
