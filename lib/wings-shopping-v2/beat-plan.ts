import type { SegmentPiece } from './sync';
import type { Clip } from './types';

/** 이보다 짧은 화면은 번쩍이는 컷처럼 보이므로 쓰지 않는다(초) */
const MIN_SPAN = 0.6;
/** 다른 장면을 새로 끼워야 할 때 최소 길이(초) */
const MIN_INSERT = 1;
/** 원본 맨 끝은 프레임이 모자랄 수 있어 쓰지 않는다(초) */
const TAIL = 0.05;
/** 감지된 컷 경계에서 안쪽으로 비켜 쓰는 길이(초). 앞뒤 컷의 프레임이 한 장 번쩍이는 것을 막는다 */
export const CUT_INSET = 0.05;
const EPS = 1e-6;

export type Span = [number, number];
/** 원본에서 쓸 수 있는 화면: 끝 시각과, 건너뛸 검은 화면 구간 */
export type Footage = { end: number; black?: Span[] };
/** 문장(beat)에 쓰는 화면 조각. 한 문장이 여러 조각일 수 있다 */
export type BeatPart = SegmentPiece & { beat: number; clipId: string };

/** [from, to] 에서 검은 화면을 뺀 구간들 */
function visibleSpans(from: number, to: number, black: Span[] = []): Span[] {
  const out: Span[] = [];
  let at = from;
  for (const [a, b] of [...black].sort((x, y) => x[0] - y[0])) {
    if (b <= at || a >= to) continue;
    if (a > at) out.push([at, a]);
    at = Math.max(at, b);
  }
  if (to > at) out.push([at, to]);
  return out;
}

/**
 * 문장 길이(음성 길이)만큼 움직이는 화면을 1배속으로 채운다. 화면을 멈추거나 느리게 하지 않고 검은 화면은 건너뛴다.
 * 고른 장면(clip = 원본에서 감지된 컷 하나)의 범위 밖은 쓰지 않는다. 넘어가면 옆 컷이 잠깐 끼어 깜빡여 보인다.
 * 1) 고른 장면의 clipOffset 지점부터 쓴다. 장면 끝에 걸리면 시작점을 장면 안에서 앞으로 당긴다.
 * 2) 장면이 문장보다 짧으면 다음 문장의 장면을 모자란 만큼 일찍 시작한다. 안 되면 앞 문장의 장면을 더 이어 쓴다.
 *    → 전환 횟수가 문장 수보다 늘지 않아 정신없지 않다.
 * 3) 앞뒤 장면도 여유가 없으면 다른 장면(덜 쓴 장면 먼저)을 1초 이상 끼운다.
 * 4) 다른 장면도 없으면 같은 원본을 컷 너머로 이어 쓰고, 그래도 모자라면 처음부터 다시 쓴다.
 * 조각 길이의 합은 문장마다 durations[i] 와 같다. 편집기 미리보기·개별 저장·서버 렌더가 같은 규칙을 쓴다.
 */
export function planBeatParts(
  beats: { clipId: string | null; clipOffset?: number }[],
  clips: Clip[],
  durations: number[],
  footageOf: (sourceId: string) => Footage | undefined,
): BeatPart[] {
  const byId = new Map(clips.map((c) => [c.id, c]));
  const uses = new Map<string, number>();
  for (const b of beats) if (b.clipId) uses.set(b.clipId, (uses.get(b.clipId) ?? 0) + 1);

  const spansOf = (f: Footage, from: number, to: number, min: number) =>
    visibleSpans(from, Math.min(to, f.end - TAIL), f.black).filter(([s, e]) => e - s >= min - EPS);
  const total = (spans: Span[]) => spans.reduce((a, [s, e]) => a + e - s, 0);

  /** 장면 c 에서 쓸 수 있는 범위 [lo, hi]: 감지된 컷 경계는 CUT_INSET 만큼 비켜 쓴다 (원본 맨 처음·끝은 컷이 아니므로 그대로) */
  const rangeOf = (c: Clip, f: Footage): Span => {
    const end = f.end - TAIL;
    const lo = c.start > EPS ? c.start + CUT_INSET : c.start;
    const hi = c.end < end - EPS ? c.end - CUT_INSET : end;
    return [lo, Math.max(lo, hi)];
  };

  /** 장면 c 안에서 want 초를 쓸 구간들 (모자라면 장면 전체). offset: 장면 시작에서 얼마나 뒤부터 쓸지 */
  const footageFrom = (c: Clip, f: Footage, want: number, offset = 0): Span[] => {
    const min = Math.min(MIN_SPAN, want);
    const [lo, hi] = rangeOf(c, f);
    const from = Math.max(lo, Math.min(c.start + Math.max(0, offset), hi - want));
    const spans = spansOf(f, from, hi, min);
    return total(spans) >= want - EPS ? spans : spansOf(f, lo, hi, min);
  };

  /** 다른 장면이 없을 때만: 같은 원본을 컷 너머로 이어 쓴다. 원본 끝에 걸리면 시작점을 앞으로 당긴다 */
  const spillFrom = (c: Clip, f: Footage, want: number): Span[] => {
    const min = Math.min(MIN_SPAN, want);
    let from = c.start;
    let lack = want - total(spansOf(f, from, f.end, min));
    for (const [s, e] of visibleSpans(0, Math.min(c.start, f.end - TAIL), f.black).reverse()) {
      if (lack <= EPS) break;
      from = e - Math.min(e - s, lack);
      lack -= e - from;
    }
    return spansOf(f, from, f.end, min);
  };

  const out: BeatPart[] = [];
  /** 앞 문장이 빌려 쓴 시간: 이 문장의 장면은 그만큼 먼저 시작했다 */
  let lead = 0;
  beats.forEach((b, beat) => {
    const c = b.clipId ? byId.get(b.clipId) : undefined;
    const f = c && footageOf(c.sourceId);
    const d = durations[beat] ?? 0;
    const skip = lead;
    lead = 0;
    if (!c || !f || d <= 0) return;

    const push = (clip: Clip, s: number, len: number) =>
      out.push({ beat, clipId: clip.id, sourceId: clip.sourceId, start: s, end: s + len, speed: 1, freezeAfter: 0 });
    /** 구간들에서 앞 skipSec 초를 건너뛰고 want 초를 쓴다. 쓴 길이를 돌려준다 */
    const use = (clip: Clip, spans: Span[], want: number, skipSec = 0): number => {
      let left = want;
      for (const [s, e] of spans) {
        const jump = Math.min(skipSec, e - s);
        skipSec -= jump;
        const len = Math.min(e - s - jump, left);
        if (len > EPS) push(clip, s + jump, len);
        left -= Math.max(0, len);
        if (left <= EPS) break;
      }
      return want - left;
    };

    const own = footageFrom(c, f, d + skip, b.clipOffset);
    const lack = d + skip - total(own);
    if (lack <= EPS) {
      use(c, own, d, skip);
      return;
    }

    if (own.length) {
      // 다음 문장의 장면을 일찍 시작한다
      const next = beats[beat + 1];
      const nc = next?.clipId && next.clipId !== c.id ? byId.get(next.clipId) : undefined;
      const nf = nc && footageOf(nc.sourceId);
      const nd = durations[beat + 1] ?? 0;
      if (nc && nf && nd > 0) {
        const spans = footageFrom(nc, nf, nd + lack, next.clipOffset);
        if (total(spans) >= nd + lack - EPS) {
          use(c, own, d);
          use(nc, spans, lack);
          lead = lack;
          return;
        }
      }
      // 앞 문장의 장면을 더 이어 쓴다
      const last = out[out.length - 1];
      const lc = last && last.beat === beat - 1 && last.clipId !== c.id ? byId.get(last.clipId) : undefined;
      const lf = lc && footageOf(lc.sourceId);
      if (last && lc && lf) {
        const spans = spansOf(lf, last.end, rangeOf(lc, lf)[1], Math.min(MIN_SPAN, lack));
        if (total(spans) >= lack - EPS) {
          use(lc, spans, lack);
          use(c, own, d);
          return;
        }
      }
    }

    // 앞뒤 장면에 여유가 없으면 다른 장면을 끼운다
    const others = clips
      .filter((x) => !x.excluded && x.id !== c.id && !own.some(([s, e]) => x.sourceId === c.sourceId && x.start < e && x.end > s))
      .map((clip) => {
        const of = footageOf(clip.sourceId);
        const span = of ? spansOf(of, ...rangeOf(clip, of), Math.min(MIN_SPAN, d)).sort((p, q) => q[1] - q[0] - (p[1] - p[0]))[0] : undefined;
        return { clip, span };
      })
      .filter((x): x is { clip: Clip; span: Span } => !!x.span);
    let left = d;
    const add = (clip: Clip, [s, e]: Span) => {
      let len = Math.min(e - s, left);
      const rest = left - len;
      // 남는 길이가 너무 짧으면 이 조각을 줄여 다음 조각이 번쩍이지 않게 한다
      if (rest > EPS && rest < MIN_INSERT && len - (MIN_INSERT - rest) >= MIN_INSERT) len -= MIN_INSERT - rest;
      push(clip, s, len);
      left -= len;
    };
    if (!others.length) {
      // 끼울 다른 장면이 없으면 같은 원본을 컷 너머로 이어 쓴다 (되풀이보다 자연스럽다)
      const spill = spillFrom(c, f, d);
      if (total(spill) >= d - EPS) {
        use(c, spill, d);
        return;
      }
    }
    for (const span of own) if (left > EPS) add(c, span);
    const score = (x: { clip: Clip; span: Span }) =>
      (uses.get(x.clip.id) ?? 0) * 4 + (x.clip.hasBurnedText ? 1 : 0) + (x.span[1] - x.span[0] < left ? 2 : 0) +
      // 사람이 말만 하는 장면은 상품 장면을 한 번 더 쓰는 것보다 뒤로
      (x.clip.shotType === '인물' ? 5 : 0) +
      (x.clip.lookMatch === false ? 4 : 0);
    // 아주 짧은 원본뿐이면 짧은 구간이라도 되풀이한다 (멈추는 것보다 낫다)
    const loop = own.length ? own : spansOf(f, 0, f.end, 0.2);
    while (left > EPS) {
      if (others.length) {
        const pick = others.reduce((a, x) => (score(x) < score(a) ? x : a));
        add(pick.clip, pick.span);
        uses.set(pick.clip.id, (uses.get(pick.clip.id) ?? 0) + 1);
      } else if (loop.length) {
        for (const span of loop) if (left > EPS) add(c, span);
      } else {
        // 쓸 수 있는 화면이 하나도 없으면(전부 검은 원본) 고른 장면을 그대로 둔다
        const s = Math.max(0, Math.min(c.start, f.end - left));
        const e = Math.max(s + 0.05, Math.min(f.end, s + left));
        out.push({ beat, clipId: c.id, sourceId: c.sourceId, start: s, end: e, speed: 1, freezeAfter: Math.max(0, left - (e - s)) });
        left = 0;
      }
    }
  });
  return out;
}

/** 화면이 실제로 바뀌는 시각들 (같은 원본에서 바로 이어지는 곳은 제외) — 전환 효과음·전환 모션용. 렌더·미리보기 공용 */
export function switchTimesOf(parts: BeatPart[]): number[] {
  const out: number[] = [];
  let acc = 0;
  for (let k = 0; k < parts.length - 1; k++) {
    const a = parts[k]!;
    const b = parts[k + 1]!;
    acc += (a.end - a.start) / (a.speed || 1) + a.freezeAfter;
    if ((a.beat !== b.beat || a.clipId !== b.clipId) && (a.sourceId !== b.sourceId || Math.abs(a.end - b.start) > 0.08)) out.push(acc);
  }
  return out;
}

/**
 * 이미 지워 둔 Vmake 조각(piece_<원본>_<시작>_<길이>.mp4) 중 [start, start+d] 를 덮는 것을 찾는다.
 * 시작점이 조금 달라도(컷 경계 0.05초 비킴·구간 조정) 같은 장면을 다시 과금하지 않게 한다.
 */
export function coveringPatch(saved: string[], sourceId: string, start: number, d: number): { f: string; at: number } | null {
  const head = `piece_${sourceId}_`;
  for (const f of saved) {
    if (!f.startsWith(head) || !f.endsWith('.mp4')) continue;
    const [s0, len] = f.slice(head.length, -4).split('_').map(Number);
    if (!Number.isFinite(s0) || !Number.isFinite(len)) continue;
    if (s0 <= start + 0.005 && s0 + len >= start + d - 0.02) return { f, at: Math.max(0, start - s0) };
  }
  return null;
}
