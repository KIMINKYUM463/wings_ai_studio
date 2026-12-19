import type { Beat, Clip } from './types';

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

type AutoClip = Pick<Clip, 'textBoxes' | 'hasBurnedText' | 'offProduct' | 'excluded' | 'autoOut'> & Partial<Pick<Clip, 'shotType' | 'description'>>;

/** 설명서·경고 카드·인증 서류처럼 글자를 읽어야 하는 화면 (글자 면적이 작아도 영상 소재로 못 쓴다) */
const DOC_RE = /(설명서|안내\s?(카드|문구|서)|경고\s?(카드|문구|안내)|주의\s?(문구|사항)|인증\s?(서|서류|마크 목록)|서류|스펙\s?표|성분표|사양표|글자판|문서)/;
export function isTextScreen(c: Partial<Pick<Clip, 'shotType' | 'description'>>): boolean {
  return c.shotType === '텍스트화면' || DOC_RE.test(c.description ?? '');
}

/** 새로 분석한 장면을 자동으로 뺄지: 다른 상품이거나 글자가 너무 많으면 뺀다 */
export function autoOutReason(c: AutoClip): Clip['autoOut'] {
  if (c.offProduct) return 'product';
  if (textArea(c) > HEAVY_TEXT || isTextScreen(c)) return 'text';
  return undefined;
}

/** 쓸 장면이 min 개보다 적으면 자동으로 뺀 장면 중 글자 적은 것부터 되살린다 (다른 상품은 마지막). 사람이 뺀 장면은 건드리지 않는다 */
export function keepMinimum<T extends AutoClip>(clips: T[], min = 6): void {
  let short = min - clips.filter((c) => !c.excluded).length;
  if (short <= 0) return;
  // 다른 상품 장면은 되살리지 않는다 (엉뚱한 상품이 영상에 섞이는 것보다 '영상 더 담기' 안내가 낫다)
  // 설명서·경고 카드 같은 글자 화면은 맨 나중에
  const cost = (c: T) => textArea(c) + (isTextScreen(c) ? 1 : 0);
  const back = clips.filter((c) => c.excluded && c.autoOut === 'text').sort((a, b) => cost(a) - cost(b));
  for (const c of back) {
    if (short-- <= 0) break;
    c.excluded = false;
    c.autoOut = undefined;
  }
}

/** 대본 문장마다 쓸 수 있는 장면을 붙인다: 없는 장면·연속 같은 장면·3번째 '인물' 장면은 덜 쓴 장면으로 바꾼다 */
const MAX_TALK_BEATS = 2;
export function ensureBeatClips(beats: Beat[], usable: Clip[]): Beat[] {
  if (!usable.length) return beats;
  const usableById = new Map(usable.map((c) => [c.id, c]));
  const useCount = new Map<string, number>();
  let prevClipId: string | null = null;
  // 사람이 말만 하는 장면은 2번까지 (테스트: TOP3 썰에서 진행자 화면이 5번 나옴)
  const isTalk = (id: string | null) => !!id && usableById.get(id)?.shotType === '인물';
  const canSwapTalk = usable.some((c) => c.shotType !== '인물');
  let talks = 0;

  return beats.map((beat) => {
    const valid = beat.clipId && usableById.has(beat.clipId) ? beat.clipId : null;
    const repeatedBackToBack = valid !== null && valid === prevClipId && usable.length >= 2;
    const tooManyTalks = isTalk(valid) && talks >= MAX_TALK_BEATS && canSwapTalk;
    if (valid && !repeatedBackToBack && !tooManyTalks) {
      useCount.set(valid, (useCount.get(valid) ?? 0) + 1);
      prevClipId = valid;
      if (isTalk(valid)) talks++;
      return beat;
    }
    const candidate = [...usable]
      .filter((c) => c.id !== prevClipId || usable.length === 1)
      .filter((c) => !(talks >= MAX_TALK_BEATS && canSwapTalk && c.shotType === '인물'))
      .sort((a, b) => (useCount.get(a.id) ?? 0) - (useCount.get(b.id) ?? 0) || textArea(a) - textArea(b) || b.quality - a.quality)[0] ?? usable[0]!;
    useCount.set(candidate.id, (useCount.get(candidate.id) ?? 0) + 1);
    prevClipId = candidate.id;
    if (isTalk(candidate.id)) talks++;
    return { ...beat, clipId: candidate.id };
  });
}

/** 마무리 '없음'인데 AI가 끝에 댓글·링크 안내를 붙였으면 뺀다 (테스트: 구조의 cta 비트를 그대로 씀) */
const ASK_RE = /(댓글|링크|프로필|구매처|구독|팔로우|좋아요)/;
export function dropAskBeats<T extends { text: string }>(beats: T[]): T[] {
  const out = [...beats];
  while (out.length > 1 && ASK_RE.test(out[out.length - 1].text)) out.pop();
  return out;
}
