'use client';
import { useEffect, useRef, useState } from 'react';
import { exportClips, type ClipExportProgress, type ClipExportResult } from '@/lib/wings-shopping-v2/clip-export';
import type { Clip, Project } from '@/lib/wings-shopping-v2/types';

type State =
  | { kind: 'running'; progress: ClipExportProgress }
  | { kind: 'done'; result: ClipExportResult }
  | { kind: 'error'; message: string };

/**
 * 장면 저장 + 저장 중 안내 창 (썰·리믹스 공용).
 * mosaic: 글자 자리를 모자이크해서 저장할지 (「모자이크」를 골랐을 때만)
 */
export function useClipSaver(project: Project, mosaic: boolean) {
  const [state, setState] = useState<State | null>(null);
  const [textNotice, setTextNotice] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const open = state !== null;
  const running = state?.kind === 'running';

  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
  }, [open]);
  useEffect(() => () => abort.current?.abort(), []);
  // 저장 중에 창을 닫으면 처음부터 다시 해야 하므로 한 번 물어본다
  useEffect(() => {
    if (!running) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [running]);

  const save = async (clips: Clip[]) => {
    if (!clips.length || running) return;
    const ctl = new AbortController();
    abort.current = ctl;
    setTextNotice(!mosaic && clips.some((c) => c.textBoxes?.length));
    setState({ kind: 'running', progress: { current: 1, total: clips.length, message: '저장을 준비하는 중...', fraction: 0 } });
    try {
      const result = await exportClips(project, clips, {
        mosaic,
        signal: ctl.signal,
        onProgress: (progress) => { if (!ctl.signal.aborted) setState({ kind: 'running', progress }); },
      });
      if (!ctl.signal.aborted) setState({ kind: 'done', result });
    } catch (e) {
      if (!ctl.signal.aborted) setState({ kind: 'error', message: e instanceof Error ? e.message : '저장하지 못했어요' });
    }
  };
  const close = () => { abort.current?.abort(); setState(null); };

  const pct = state?.kind === 'running' ? Math.round(state.progress.fraction * 100) : 0;
  const saveDialog = open && (
    <dialog ref={dialog} aria-labelledby="clip-saver-title" onCancel={(e) => { e.preventDefault(); if (!running) close(); }}
      onKeyDown={(e) => { if (e.key === 'Escape') e.stopPropagation(); /* 바깥 작업 창(리믹스)까지 닫히지 않게 */ }}
      className="m-auto w-[min(440px,calc(100vw-32px))] rounded-3xl border border-line bg-panel p-7 text-text shadow-2xl backdrop:bg-black/50">
      {state.kind === 'running' && (
        <>
          <h2 id="clip-saver-title" className="text-xl font-bold">장면을 저장하고 있어요</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            {state.progress.total > 1 && '장면이 많으면 시간이 걸릴 수 있어요. '}저장이 끝날 때까지 이 화면을 닫지 말고 기다려 주세요.
          </p>
          <div className="mt-5 flex items-baseline justify-between gap-3 text-sm" role="status">
            <span>{state.progress.message}</span>
            <span className="shrink-0 font-bold tabular-nums">{state.progress.current} / {state.progress.total}개</span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-panel-2" role="progressbar" aria-label="저장 진행률" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
            <div className="h-full rounded-full bg-[var(--amber)] transition-[width] duration-300" style={{ width: `${Math.max(3, pct)}%` }} />
          </div>
        </>
      )}
      {state.kind === 'done' && (
        <>
          <h2 id="clip-saver-title" className="text-xl font-bold">{state.result.saved ? `장면 ${state.result.saved}개를 저장했어요` : '장면을 저장하지 못했어요'}</h2>
          {state.result.saved > 0 && <p className="mt-2 text-sm text-muted">다운로드 폴더에서 {state.result.saved > 1 ? '압축파일(ZIP)' : '영상 파일(MP4)'}을 확인해 주세요.</p>}
          {state.result.failed.length > 0 && (
            <div className="mt-4 text-sm text-danger" role="alert">
              <p>저장하지 못한 장면 {state.result.failed.length}개</p>
              <ul className="mt-1 max-h-32 overflow-y-auto text-xs">{state.result.failed.map((f) => <li key={f}>{f}</li>)}</ul>
            </div>
          )}
        </>
      )}
      {state.kind === 'error' && (
        <>
          <h2 id="clip-saver-title" className="text-xl font-bold">장면을 저장하지 못했어요</h2>
          <p className="mt-2 text-sm text-danger" role="alert">{state.message}</p>
        </>
      )}
      {textNotice && state.kind !== 'error' && <p className="mt-4 rounded-xl bg-panel-2 px-4 py-3 text-xs leading-relaxed text-text">글자 지우기는 완성 영상에만 적용돼요. 여기서 저장한 장면에는 원본 글자가 그대로 남아요.</p>}
      <p className="mt-4 text-xs leading-relaxed text-muted">원본 영상의 저작권은 원작자에게 있어요. 사용 권한을 확인한 뒤 이용해 주세요.</p>
      <div className="mt-6 flex justify-end">
        <button type="button" className={`btn ${running ? 'btn-ghost' : 'btn-primary'}`} onClick={close}>{running ? '저장 취소' : '확인'}</button>
      </div>
    </dialog>
  );

  return { save, saveDialog };
}

/** 장면 카드 아래의 개별 저장 버튼 */
export function ClipSaveButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} title="이 장면만 영상 파일로 저장"
      className="shrink-0 rounded-full border border-line px-2 py-0.5 text-[10px] font-semibold text-muted transition hover:text-text">
      저장
    </button>
  );
}
