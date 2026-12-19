'use client';
import { useEffect } from 'react';
import { flipStyle, frameUrl, mediaUrl } from '@/lib/wings-shopping-v2/client';
import type { Clip } from '@/lib/wings-shopping-v2/types';

/** 장면 크게 보기: 그 장면 구간만 되풀이 재생. onChange 가 있으면 '장면 바꾸기' 버튼도 */
export default function ClipModal({ projectId, clip, file, onClose, onChange }: { projectId: string; clip: Clip; file?: string; onClose: () => void; onChange?: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose} role="dialog" aria-modal aria-label="장면 크게 보기">
      <div className="w-full max-w-[420px] rounded-2xl bg-panel p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-start gap-3">
          <p className="min-w-0 flex-1 text-sm text-text">{clip.description}<span className="ml-2 tabular-nums text-muted">{clip.start.toFixed(1)}–{clip.end.toFixed(1)}초</span></p>
          {onChange && <button className="btn btn-primary !px-2.5 !py-1 text-sm" onClick={onChange}>장면 바꾸기</button>}
          <button className="btn btn-ghost !px-2.5 !py-1 text-sm" onClick={onClose}>닫기</button>
        </div>
        {file ? (
          <video src={`${mediaUrl(projectId, file)}#t=${clip.start},${clip.end}`} autoPlay muted playsInline controls style={flipStyle(clip)}
            className="mx-auto aspect-[9/16] max-h-[75vh] w-full rounded-xl bg-black object-contain"
            onTimeUpdate={(e) => { if (e.currentTarget.currentTime >= clip.end - 0.04) e.currentTarget.currentTime = clip.start; }} />
        ) : (
          <img src={frameUrl(projectId, clip.id)} alt="" style={flipStyle(clip)} className="mx-auto aspect-[9/16] max-h-[75vh] rounded-xl bg-black object-contain" />
        )}
      </div>
    </div>
  );
}
