'use client';
import { useRef, useState } from 'react';
import { mediaUrl, patchProject } from '@/lib/wings-shopping-v2/client';
import type { MosaicMode, Project } from '@/lib/wings-shopping-v2/types';
import { MOSAIC_MODES, mosaicModeOf } from './SourcesStep';

/** ① 버튼 이름: 글자 지우기 방식마다 하는 일이 다르다 */
export function cleanButtonLabel(mode: MosaicMode, state: 'idle' | 'running' | 'done'): string {
  const [idle, running, done] =
    mode === 'none' ? ['① 장면 잇기', '장면 잇는 중...', '✓ 장면 이음']
    : mode === 'manual' ? ['① 지우기 전 영상 만들기', '영상 만드는 중...', '✓ 지우기 전 영상 준비됨']
    : ['① 자막 제거', '자막 지우는 중...', '✓ 자막 제거됨'];
  return state === 'running' ? running : state === 'done' ? done : idle;
}

/** 자막 지운 영상 주소 (직접 지우기로 바꿔 끼우면 새로 받게) */
export const cleanVideoSrc = (p: Project) => `${mediaUrl(p.id, 'clean/video.mp4')}?v=${p.clean?.at ?? 0}-${p.clean?.uploadedAt ?? 0}`;

/** AI 자동편집 머리: 글자 지우기 방식 고르기 + 직접 지우기(받기 → Vmake 사이트 → 올리기) */
export default function CleanModePanel({ project, setProject, busy }: { project: Project; setProject: (p: Project) => void; busy: boolean }) {
  const mode = mosaicModeOf(project);
  const clean = project.cleanFresh ? project.clean : undefined;
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const choose = async (m: MosaicMode) => {
    setError(null);
    try { setProject(await patchProject(project.id, { mosaicMode: m })); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  const send = async (method: 'POST' | 'DELETE', file?: File) => {
    setUploading(true);
    setError(null);
    let body: FormData | undefined;
    if (file) { body = new FormData(); body.append('file', file); }
    const res = await fetch(`/api/wings-shopping-v2/projects/${project.id}/clean-upload`, { method, body }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    if (res?.ok) setProject(data as Project);
    else setError((data as { error?: string }).error ?? '올리지 못했어요. 잠시 뒤 다시 해 주세요');
    setUploading(false);
  };
  const rawFile = clean?.uploadedAt ? 'clean/original.mp4' : 'clean/video.mp4';

  return (
    <div className="w-full space-y-3">
      <label className="flex flex-wrap items-center gap-2 text-sm text-text">
        <span className="font-semibold">원본 글자</span>
        <select value={mode} disabled={busy} onChange={(e) => void choose(e.target.value as MosaicMode)}
          className="rounded-xl border border-line bg-white px-3 py-1.5 text-sm font-semibold">
          {MOSAIC_MODES.map((m) => <option key={m.id} value={m.id}>{m.name} · {m.tag}</option>)}
        </select>
        <span className="text-xs text-muted">{MOSAIC_MODES.find((m) => m.id === mode)?.sub}</span>
      </label>

      {mode === 'manual' && (
        <ol className="grid gap-2 rounded-2xl border border-line bg-panel-2/60 p-3 text-sm sm:grid-cols-3">
          <li className="flex flex-col gap-2 rounded-xl bg-white p-3">
            <span className="font-bold text-text">1. 지우기 전 영상 받기</span>
            <span className="text-xs text-muted">위의 「① 지우기 전 영상 만들기」를 누르면 받을 수 있어요. 소리·자막 없이 장면만 이은 영상이에요.</span>
            {clean
              ? <a className="btn btn-ghost !py-1.5 text-xs" href={`${mediaUrl(project.id, rawFile)}?download`} download={`${project.name || 'video'}_지우기전.mp4`}>지우기 전 영상 받기</a>
              : <span className="text-xs font-semibold text-muted">아직 없어요</span>}
          </li>
          <li className="flex flex-col gap-2 rounded-xl bg-white p-3">
            <span className="font-bold text-text">2. Vmake 사이트에서 지우기</span>
            <span className="text-xs text-muted">받은 영상을 자르지 말고 그대로 올려 자막을 지운 뒤 mp4 로 받으세요.</span>
            <a className="btn btn-ghost !py-1.5 text-xs" href="https://vmake.ai/" target="_blank" rel="noreferrer">Vmake 사이트 열기</a>
          </li>
          <li className="flex flex-col gap-2 rounded-xl bg-white p-3">
            <span className="font-bold text-text">3. 지운 영상 올리기</span>
            <span className="text-xs text-muted">
              {clean?.uploadedAt ? `✓ 올린 영상을 쓰고 있어요 (${new Date(clean.uploadedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}). 이제 렌더링을 누르세요.` : '올리면 그 영상에 목소리·자막·템플릿을 입혀 렌더링해요.'}
            </span>
            <input ref={input} type="file" accept="video/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void send('POST', f); }} />
            <button type="button" className="btn btn-primary !py-1.5 text-xs" disabled={!clean || uploading || busy} onClick={() => input.current?.click()}>
              {uploading ? '올리는 중...' : clean?.uploadedAt ? '다시 올리기' : '지운 영상 올리기'}
            </button>
            {clean?.uploadedAt && (
              <button type="button" className="text-xs font-semibold text-muted underline" disabled={uploading || busy} onClick={() => void send('DELETE')}>올린 영상 빼고 되돌리기</button>
            )}
          </li>
        </ol>
      )}
      {mode === 'manual' && <p className="text-xs text-muted">장면·대본·음성을 바꾸면 영상을 다시 만들어 받아서 지워야 해요.</p>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  );
}
