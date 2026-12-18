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
