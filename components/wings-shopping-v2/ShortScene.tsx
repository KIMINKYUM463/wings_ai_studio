'use client';
import { useState } from 'react';
import { isShortScene, sceneLen, shortBeats } from '@/lib/wings-shopping-v2/scene-fit';
import type { Beat, Clip, Source } from '@/lib/wings-shopping-v2/types';
import ClipPickerModal from './ClipPickerModal';
import type { SceneFit } from './useSceneFit';

/** 문장 목록 위 안내: 장면이 짧은 문장 수와 한 번에 바꾸기 */
export function ShortSceneBanner({ beats, clips, fit }: { beats: Beat[]; clips: Clip[]; fit?: SceneFit }) {
  const count = shortBeats(beats, clips).length;
  if (!fit || (!count && !fit.running && !fit.message)) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber/40 bg-amber/10 px-3 py-2 text-sm" role="status">
      <span className="min-w-0 flex-1 text-text">
        {fit.running ? '대본에 어울리면서 목소리보다 긴 장면을 찾는 중이에요...'
          : <>
            {fit.message}{fit.message && count > 0 && ' '}
            {count > 0 && <><b>장면이 목소리보다 짧은 문장이 {count}개 있어요.</b>{fit.tried && ' 직접 고른 장면이거나 어울리는 긴 장면을 찾지 못한 문장이에요. 아래 「긴 장면 고르기」에서 골라 주세요.'}</>}
          </>}
      </span>
      {count > 0 && !fit.tried && (
        <button type="button" className="btn btn-primary !py-1.5 text-sm" disabled={fit.running} onClick={() => void fit.run()}>
          {fit.running ? '찾는 중...' : '긴 장면으로 자동 변경'}
        </button>
      )}
    </div>
  );
}

/** 문장 하나 안내: 장면이 짧으면 긴 장면만 모아 고르게 한다 */
export function ShortSceneNotice({ projectId, beat, clip, clips, sources, disabled, onPick }: {
  projectId: string; beat: { id?: string; text: string; tts?: Beat['tts'] }; clip?: Clip; clips: Clip[]; sources: Source[]; disabled?: boolean; onPick: (clipId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const need = beat.tts?.duration;
  const short = isShortScene(clip, need);
  if (!short && !open) return null;
  return (
    <div className="mt-2" onClick={(e) => e.stopPropagation()}>
      {short && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber/10 px-2.5 py-1.5 text-xs text-text">
          <span className="min-w-0 flex-1"><b>이 문장은 장면이 짧아요</b> · 목소리 {need!.toFixed(1)}초, 장면 {sceneLen(clip!).toFixed(1)}초</span>
          <button type="button" className="rounded-full border border-amber bg-white px-3 py-1 font-bold text-amber hover:bg-amber/10 disabled:opacity-50" disabled={disabled} onClick={() => setOpen(true)}>긴 장면 고르기</button>
        </div>
      )}
      {open && (
        <ClipPickerModal projectId={projectId} beatId={beat.id} clips={clips} sources={sources} value={clip?.id} sentence={beat.text} need={need} longFirst
          onPick={onPick} onClose={() => setOpen(false)} />
      )}
    </div>
  );
}
