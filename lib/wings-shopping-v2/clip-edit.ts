import type { Clip } from './types';

/** 직접 자르거나 나눈 장면의 최소 길이(초) */
export const MIN_CLIP_LEN = 0.5;
const ms = (x: number) => Math.round(x * 1000) / 1000;

/** 장면 시작·끝을 바꾼다 (원본 0~srcDur 안으로 맞춤). 안 되면 한국어 안내 문자열 */
export function trimClip(clips: Clip[], clipId: string, start: number, end: number, srcDur: number): Clip[] | string {
  const c = clips.find((x) => x.id === clipId);
  if (!c) return '장면을 찾을 수 없어요';
  if (!Number.isFinite(start) || !Number.isFinite(end)) return '시작·끝 시각이 올바르지 않아요';
  const s = ms(Math.max(0, start));
  const e = ms(Math.min(srcDur > 0 ? srcDur : end, end));
  if (e - s < MIN_CLIP_LEN - 1e-9) return `장면은 ${MIN_CLIP_LEN}초보다 길어야 해요`;
  return clips.map((x) => (x.id === clipId ? { ...x, start: s, end: e } : x));
}

/** 장면을 at 초에서 둘로 나눈다. 뒤쪽은 newId, 설명·글자 위치는 복사. 안 되면 한국어 안내 문자열 */
export function splitClip(clips: Clip[], clipId: string, at: number, newId: string): Clip[] | string {
  const i = clips.findIndex((x) => x.id === clipId);
  const c = clips[i];
  if (!c) return '장면을 찾을 수 없어요';
  const t = ms(at);
  if (!Number.isFinite(t) || t - c.start < MIN_CLIP_LEN || c.end - t < MIN_CLIP_LEN) return `양쪽 모두 ${MIN_CLIP_LEN}초 이상이 되는 곳에서 나눠 주세요`;
  const tail: Clip = { ...c, id: newId, start: t, textBoxes: c.textBoxes?.map((b) => [...b]) };
  return [...clips.slice(0, i), { ...c, end: t }, tail, ...clips.slice(i + 1)];
}

/** 장면 안에 숨어 있는 화면 바뀜(장면 나누기에서 합쳐진 컷). 양 끝 0.15초 안쪽은 장면 경계로 본다 */
export function innerCuts(clip: Pick<Clip, 'start' | 'end'>, cuts: number[] | undefined): number[] {
  return (cuts ?? []).filter((t) => t > clip.start + 0.15 && t < clip.end - 0.15);
}
