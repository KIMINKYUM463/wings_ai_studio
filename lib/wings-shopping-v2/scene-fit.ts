import type { Beat, Clip } from './types';

/** 장면 길이(초) */
export const sceneLen = (c: Clip) => c.end - c.start;

/** 완성 영상에서 문장 끝에 붙는 숨 고르기 여유(초, trimSpeechSilence 의 apad) */
const VOICE_TAIL = 0.1;

/** 장면이 문장 음성보다 짧은가. 여유까지 덮어야 문장 끝에 다음 화면이 번쩍이지 않는다 */
export const isShortScene = (c: Clip | undefined, voiceSec: number | undefined) =>
  !!c && voiceSec !== undefined && sceneLen(c) < voiceSec + VOICE_TAIL - 1e-6;

/** 음성보다 장면이 짧은 문장들 */
export const shortBeats = (beats: Beat[], clips: Clip[]) => {
  const byId = new Map(clips.map((c) => [c.id, c]));
  return beats.filter((b) => b.clipId && isShortScene(byId.get(b.clipId), b.tts?.duration));
};

/**
 * 음성보다 짧은 장면을, 그 문장에 어울린다고 AI 가 추천한 장면 중 음성보다 긴 것으로 바꾼다.
 * 사람이 고른 장면(picked)·직접 만든 AI 영상은 두고, 추천 중에 긴 장면이 없으면 엉뚱한 장면을 넣지 않고 그대로 둔다.
 * 바꿀 문장만 { 문장 id → 장면 id } 로 돌려준다.
 */
export function fitLongScenes(
  beats: Beat[],
  clips: Clip[],
  recs: Record<string, { clipId: string }[]>,
  picked: ReadonlySet<string>,
  opts: { sameSource?: boolean } = {},
): Map<string, string> {
  const byId = new Map(clips.map((c) => [c.id, c]));
  const now = beats.map((b) => b.clipId);
  const changes = new Map<string, string>();
  beats.forEach((b, i) => {
    const cur = b.clipId ? byId.get(b.clipId) : undefined;
    if (!cur || picked.has(b.id) || cur.aiGenerated || !isShortScene(cur, b.tts?.duration)) return;
    const options = (recs[b.id] ?? []).map((r) => byId.get(r.clipId)).filter((c): c is Clip =>
      !!c && !c.excluded && !isShortScene(c, b.tts!.duration)
      && c.id !== now[i - 1] && c.id !== now[i + 1]
      && (!opts.sameSource || c.sourceId === cur.sourceId));
    // 추천 순서가 우선이고, 이미 다른 문장이 쓰는 장면은 뒤로 미룬다
    const pick = options.find((c) => !now.includes(c.id)) ?? options[0];
    if (!pick) return;
    now[i] = pick.id;
    changes.set(b.id, pick.id);
  });
  return changes;
}
