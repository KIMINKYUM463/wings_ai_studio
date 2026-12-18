'use client';
import { useEffect, useRef, useState } from 'react';
import { flipStyle, mediaUrl, patchProject } from '@/lib/wings-shopping-v2/client';
import { CUT_INSET } from '@/lib/wings-shopping-v2/beat-plan';
import type { Beat, Project } from '@/lib/wings-shopping-v2/types';
import { mosaicModeOf } from './SourcesStep';

const f1 = (x: number) => x.toFixed(1);
const NUDGE = 0.5;

/**
 * 타임라인 「구간 조정」: 문장이 고른 장면 안에서 어느 부분을 쓸지 막대로 옮긴다.
 * 길이는 목소리가 정하므로 시작 위치만 바꾼다 (beat.clipOffset). 렌더와 같은 규칙으로 장면 안쪽으로 맞춘다.
 */
export default function BeatRangeEditor({ project, beat, index, dur, skip = 0, setProject, onPlay }: {
  /** 앞 문장이 이 장면을 일찍 시작해 먼저 쓴 길이(초). 렌더도 그만큼 건너뛰고 이어 쓴다 */
  project: Project; beat: Beat; index: number; dur: number; skip?: number; setProject: (p: Project) => void; onPlay: () => void;
}) {
  const clip = project.clips.find((c) => c.id === beat.clipId);
  const source = clip && project.sources.find((s) => s.id === clip.sourceId);
  const saved = beat.clipOffset ?? 0;
  const [off, setOff] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => setOff(beat.clipOffset ?? 0), [beat.id, beat.clipOffset]);

  if (!clip || !source?.file) return null;
  // 렌더(planBeatParts)와 같은 범위: 감지된 컷 경계는 비켜 쓴다
  const srcEnd = (source.duration ?? clip.end) - 0.05;
  const lo = clip.start > 0 ? clip.start + CUT_INSET : clip.start;
  const hi = Math.max(lo, clip.end < srcEnd ? clip.end - CUT_INSET : srcEnd);
  const room = hi - lo - dur - skip;
  // planBeatParts 와 같은 계산: [lead, lead+skip+dur] 를 장면 안에 두고 앞 skip 초는 앞 문장 몫
  const lead = Math.max(lo, Math.min(clip.start + off, hi - dur - skip));
  const from = lead + skip;
  const maxOff = Math.max(0, hi - dur - skip - clip.start);
  const pct = (x: number) => `${((x - clip.start) / Math.max(0.01, clip.end - clip.start)) * 100}%`;
  const dirty = Math.abs(off - saved) > 0.01;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      setProject(await patchProject(project.id, { beatOffset: { beatId: beat.id, offset: lead <= lo + 1e-3 ? 0 : Math.max(0, lead - clip.start) } }));
      onPlay();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label={`${index + 1}번 문장 구간 조정`} className="flex flex-wrap items-start gap-4 border-t border-line px-5 py-4">
      <div className="relative aspect-[9/16] w-[84px] shrink-0 overflow-hidden rounded-xl bg-black">
        <video ref={video} key={`${source.file}-${from}`} src={`${mediaUrl(project.id, source.file)}#t=${from},${from + dur}`} autoPlay muted playsInline
          className="h-full w-full object-cover" style={flipStyle(clip)}
          onTimeUpdate={(e) => { if (e.currentTarget.currentTime >= Math.min(hi, from + dur)) e.currentTarget.currentTime = from; }} />
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        <p className="text-sm font-bold text-text">
          {index + 1}번 문장 화면 구간
          <span className="ml-2 text-xs font-normal tabular-nums text-muted">장면 {f1(clip.end - clip.start)}초 중 {f1(Math.min(dur, hi - lo - skip))}초 사용 · {f1(from)}–{f1(Math.min(hi, from + dur))}초</span>
        </p>
        {room <= 0.05 ? (
          <p className="text-xs text-muted">장면이 목소리({f1(dur)}초)보다 짧거나 같아서 옮길 수 없어요. 위 장면 탭에서 더 긴 장면을 고르거나, 영상 선택 단계에서 장면을 늘려 주세요.</p>
        ) : (
          <>
            {/* 장면 전체 막대: 파란 상자가 이 문장에 쓰는 부분 */}
            <div className="relative h-9 rounded-lg bg-panel-2 ring-1 ring-line">
              <div className="absolute inset-y-0 rounded-lg bg-[color-mix(in_srgb,var(--amber)_22%,white)] ring-2 ring-[var(--amber)]" style={{ left: pct(from), width: `calc(${pct(from + dur)} - ${pct(from)})` }} />
            </div>
            <input type="range" min={0} max={maxOff} step={0.05} value={Math.min(off, maxOff)} onChange={(e) => setOff(Number(e.target.value))}
              aria-label={`${index + 1}번 문장 화면 시작 위치`} className="w-full accent-[var(--amber)]" />
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn btn-ghost !px-2.5 !py-1 text-xs" onClick={() => setOff((o) => Math.max(0, Math.min(o, maxOff) - NUDGE))}>◀ {NUDGE}초 앞</button>
              <button type="button" className="btn btn-ghost !px-2.5 !py-1 text-xs" onClick={() => setOff((o) => Math.min(maxOff, o + NUDGE))}>{NUDGE}초 뒤 ▶</button>
              <button type="button" className="btn btn-ghost !px-2.5 !py-1 text-xs" onClick={() => setOff(0)}>장면 처음부터</button>
              <span className="flex-1" />
              {dirty && <button type="button" className="btn btn-ghost !py-1 text-xs" onClick={() => setOff(saved)}>되돌리기</button>}
              <button type="button" className="btn btn-primary !py-1.5 text-xs" disabled={!dirty || busy} onClick={save}>{busy ? '저장 중...' : '이 구간으로 저장'}</button>
            </div>
            {dirty && mosaicModeOf(project) === 'vmake' && <p className="text-xs text-amber">유료 지우기를 고른 경우, 바꾼 문장만 다시 지우면서 그만큼 요금이 들어요.</p>}
          </>
        )}
        {error && <p role="alert" className="text-xs text-danger">{error}</p>}
      </div>
    </section>
  );
}
