'use client';
import { useEffect, useRef, useState } from 'react';
import { flipStyle, mediaUrl, patchProject } from '@/lib/wings-shopping-v2/client';
import { innerCuts, MIN_CLIP_LEN } from '@/lib/wings-shopping-v2/clip-edit';
import { LOOK_COLORS, LOOK_COLOR_LABEL, LOOK_ZOOMS, type ClipLook } from '@/lib/wings-shopping-v2/clip-look';
import type { Clip, Project } from '@/lib/wings-shopping-v2/types';

/** 막대에 장면 앞뒤로 더 보여 주는 길이(초): 조금 늘리는 것도 가능하게 */
const MARGIN = 3;
const STEP = 0.05;
const f1 = (x: number) => x.toFixed(1);

/** 분할 컷 자르기·나누기: 장면의 시작·끝을 막대로 정하거나, 지금 위치에서 두 장면으로 나눈다 */
export default function ClipTrimModal({ project, clip, onClose, onSaved }: {
  project: Project; clip: Clip; onClose: () => void; onSaved: (p: Project) => void;
}) {
  const source = project.sources.find((s) => s.id === clip.sourceId);
  const srcDur = source?.duration ?? clip.end;
  const lo = Math.max(0, clip.start - MARGIN);
  const hi = Math.min(srcDur, clip.end + MARGIN);
  const [start, setStart] = useState(clip.start);
  const [end, setEnd] = useState(clip.end);
  const [t, setT] = useState(clip.start);
  const [playing, setPlaying] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [look, setLook] = useState<ClipLook>(clip.look ?? {});
  const video = useRef<HTMLVideoElement>(null);
  const range = useRef({ start, end });
  range.current = { start, end };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  /** 고른 구간 안에서만 되풀이 재생 */
  const onTime = () => {
    const v = video.current;
    if (!v) return;
    if (v.currentTime >= range.current.end || v.currentTime < range.current.start - 0.3) v.currentTime = range.current.start;
    setT(v.currentTime);
  };
  const seek = (x: number) => { if (video.current) video.current.currentTime = x; setT(x); };
  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused) { void v.play(); setPlaying(true); } else { v.pause(); setPlaying(false); }
  };
  const setS = (x: number) => { const s = Math.min(x, end - MIN_CLIP_LEN); setStart(s); seek(s); };
  const setE = (x: number) => { const e = Math.max(x, start + MIN_CLIP_LEN); setEnd(e); seek(Math.max(start, e - 1)); };

  const save = async (body: unknown) => {
    setBusy(true);
    setError(null);
    try {
      onSaved(await patchProject(project.id, body));
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  /** 장면 느낌은 누르는 즉시 저장 (창은 그대로) */
  const applyLook = async (next: ClipLook) => {
    setLook(next);
    setError(null);
    try {
      onSaved(await patchProject(project.id, { clipLook: { clipId: clip.id, look: next } }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const pct = (x: number) => `${((x - lo) / (hi - lo)) * 100}%`;
  const len = end - start;
  const canSplit = t - start >= MIN_CLIP_LEN && end - t >= MIN_CLIP_LEN;
  const hidden = innerCuts(clip, source?.cuts);
  const changed = Math.abs(start - clip.start) > 0.01 || Math.abs(end - clip.end) > 0.01;

  if (!source?.file) return null;
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/60 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="clip-trim-title" onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-[760px] flex-col overflow-hidden rounded-3xl bg-panel shadow-2xl md:flex-row">
        <div className="relative grid shrink-0 place-items-center bg-[#0e1016] md:w-[300px]">
          <video ref={video} src={mediaUrl(project.id, source.file)} autoPlay muted playsInline
            className="max-h-[52vh] w-full object-contain md:max-h-[80vh]" style={flipStyle({ flip: clip.flip, look })}
            onLoadedMetadata={(e) => { e.currentTarget.currentTime = clip.start; }} onTimeUpdate={onTime} onClick={toggle} />
          <button type="button" onClick={toggle} className="absolute bottom-3 left-3 rounded-full bg-black/70 px-3 py-1.5 text-xs font-bold text-white">
            {playing ? '일시정지' : '재생'}
          </button>
          <span className="absolute bottom-3 right-3 rounded-md bg-black/70 px-2 py-1 text-xs font-semibold tabular-nums text-white">{f1(t)}초</span>
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-5 overflow-y-auto p-6">
          <div>
            <h2 id="clip-trim-title" className="text-xl font-bold text-text">장면 편집</h2>
            <p className="mt-1 text-sm text-muted">쓰고 싶은 부분만 남기고, 색감·확대로 장면 느낌을 바꿀 수 있어요.</p>
          </div>

          {/* 장면 구간 막대: 파란 부분이 쓰는 구간, 세로선이 지금 위치 */}
          <div>
            <div className="relative h-12 cursor-pointer rounded-xl bg-panel-2" onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              seek(Math.min(end, Math.max(start, lo + ((e.clientX - r.left) / r.width) * (hi - lo))));
            }}>
              <div className="absolute inset-y-0 rounded-xl bg-[color-mix(in_srgb,var(--amber)_22%,white)] ring-2 ring-[var(--amber)]" style={{ left: pct(start), width: `calc(${pct(end)} - ${pct(start)})` }} />
              {hidden.map((c) => (
                <div key={c} aria-hidden className="pointer-events-none absolute inset-y-1 w-0 border-l-2 border-dashed border-[#e5484d]" style={{ left: pct(c) }} />
              ))}
              <div className="pointer-events-none absolute inset-y-[-4px] w-[3px] -translate-x-1/2 rounded-full bg-[#e5484d]" style={{ left: pct(t) }} />
            </div>
            <div className="mt-1 flex justify-between text-[11px] tabular-nums text-muted"><span>{f1(lo)}초</span><span>{f1(hi)}초</span></div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-semibold text-text">
              시작 <span className="tabular-nums text-[var(--amber)]">{f1(start)}초</span>
              <input type="range" min={lo} max={hi} step={STEP} value={start} onChange={(e) => setS(Number(e.target.value))} className="mt-2 w-full accent-[var(--amber)]" />
              <button type="button" className="btn btn-ghost mt-2 w-full !py-1.5 text-xs" onClick={() => setS(t)}>지금 위치를 시작으로</button>
            </label>
            <label className="block text-sm font-semibold text-text">
              끝 <span className="tabular-nums text-[var(--amber)]">{f1(end)}초</span>
              <input type="range" min={lo} max={hi} step={STEP} value={end} onChange={(e) => setE(Number(e.target.value))} className="mt-2 w-full accent-[var(--amber)]" />
              <button type="button" className="btn btn-ghost mt-2 w-full !py-1.5 text-xs" onClick={() => setE(t)}>지금 위치를 끝으로</button>
            </label>
          </div>

          <p className="text-sm text-text">
            장면 길이 <b className="tabular-nums">{f1(clip.end - clip.start)}초</b>
            {changed && <> → <b className="tabular-nums text-[var(--amber)]">{f1(len)}초</b></>}
          </p>

          <div className="rounded-2xl border border-line p-4">
            <p className="text-sm font-semibold text-text">장면 느낌 <span className="font-normal text-muted">· 원본과 똑같아 보이지 않게 (중복 방지)</span></p>
            <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="색감">
              {LOOK_COLORS.map((c) => (
                <button key={c} type="button" aria-pressed={(look.color ?? 'none') === c} onClick={() => void applyLook({ ...look, color: c })}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${(look.color ?? 'none') === c ? 'bg-[var(--amber)] text-white' : 'border border-line text-muted hover:text-text'}`}>{LOOK_COLOR_LABEL[c]}</button>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5" role="group" aria-label="확대">
              <span className="mr-1 text-xs text-muted">확대</span>
              {LOOK_ZOOMS.map((z) => (
                <button key={z} type="button" aria-pressed={Math.abs((look.zoom ?? 1) - z) < 0.001} onClick={() => void applyLook({ ...look, zoom: z })}
                  className={`rounded-full px-3 py-1 text-xs font-semibold tabular-nums transition ${Math.abs((look.zoom ?? 1) - z) < 0.001 ? 'bg-[var(--amber)] text-white' : 'border border-line text-muted hover:text-text'}`}>{z === 1 ? '원본' : `${Math.round(z * 100)}%`}</button>
              ))}
            </div>
          </div>

          {hidden.length > 0 && (
            <div className="rounded-2xl bg-[#e5484d]/10 p-4">
              <p className="text-sm font-semibold text-[#c9363b]">이 장면 안에서 화면이 {hidden.length}번 바뀌어요</p>
              <p className="mt-1 text-xs text-muted">막대의 빨간 점선이 바뀌는 곳이에요. 그대로 두면 한 문장 안에서 화면이 짧게 바뀔 수 있어요. 눌러서 그 자리에서 나누세요.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {hidden.map((c) => (
                  <span key={c} className="flex items-center gap-1">
                    <button type="button" className="btn btn-ghost !px-2.5 !py-1 text-xs" onClick={() => { seek(Math.max(start, c - 0.6)); }}>{f1(c)}초 보기</button>
                    <button type="button" className="btn btn-primary !px-2.5 !py-1 text-xs" disabled={busy || changed || c - start < MIN_CLIP_LEN || end - c < MIN_CLIP_LEN}
                      title={c - start < MIN_CLIP_LEN || end - c < MIN_CLIP_LEN ? `앞뒤 모두 ${MIN_CLIP_LEN}초 이상이어야 나눌 수 있어요. 자르기로 끝을 ${f1(c)}초로 줄여 보세요` : undefined}
                      onClick={() => save({ clipSplit: { clipId: clip.id, at: c } })}>여기서 나누기</button>
                    {end - c < MIN_CLIP_LEN && <button type="button" className="btn btn-ghost !px-2.5 !py-1 text-xs" onClick={() => setE(c - 0.05)}>끝을 여기로</button>}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-line p-4">
            <p className="text-sm font-semibold text-text">두 장면으로 나누기</p>
            <p className="mt-1 text-xs text-muted">재생을 멈추고 나눌 곳(지금 위치)을 고른 뒤 누르세요. 앞뒤 모두 {MIN_CLIP_LEN}초 이상이어야 해요.</p>
            <button type="button" className="btn btn-ghost mt-3 !py-2 text-sm" disabled={busy || changed || !canSplit}
              title={changed ? '자른 것을 먼저 저장해 주세요' : undefined}
              onClick={() => save({ clipSplit: { clipId: clip.id, at: t } })}>
              {f1(t)}초에서 나누기
            </button>
          </div>

          {error && <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
          <div className="mt-auto flex justify-end gap-2">
            <button type="button" className="btn btn-ghost" onClick={onClose}>취소</button>
            <button type="button" className="btn btn-primary" disabled={busy || !changed} onClick={() => save({ clipTrim: { clipId: clip.id, start, end } })}>
              {busy ? '저장 중...' : '자른 장면 저장'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
