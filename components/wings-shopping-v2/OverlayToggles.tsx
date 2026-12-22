'use client';
import { useState } from 'react';
import { patchProject } from '@/lib/wings-shopping-v2/client';
import { overlayChoices } from '@/lib/wings-shopping-v2/publish/disclosure';
import type { Project } from '@/lib/wings-shopping-v2/types';

/** 영상 화면에 넣을 안내 문구를 하나씩 넣기/빼기 */
export default function OverlayToggles({ project, setProject }: { project: Project; setProject: (p: Project) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const on = overlayChoices(project);
  const rows = [
    { key: 'showBanner', on: on.banner, title: '초반 광고·쿠팡 파트너스 문구', hint: '첫 3초 동안 아래쪽에 나오는 안내 문구' },
    { key: 'onScreen', on: on.tag, title: '오른쪽 위 [광고] 표시', hint: "영상 내내 나오는 작은 표시. AI 영상이 있으면 'AI 생성 영상 포함'도 함께 나옵니다." },
    { key: 'showCta', on: on.cta, title: '후반 상세 정보·구매 링크 안내', hint: "마지막에 나오는 '상세 정보 · 구매 링크 확인', '지금 댓글 확인하기' 버튼 모양 문구" },
  ];
  const toggle = async (key: string, value: boolean) => {
    setBusy(true);
    setError(null);
    try {
      setProject(await patchProject(project.id, { publish: { [key]: value } }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-line bg-panel px-5 py-4">
      <p className="text-xs text-muted">&apos;빼기&apos;로 바꾸고 영상을 만들면 그 문구 없이 나옵니다.</p>
      {rows.map((r) => (
        <div key={r.key} className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-text">{r.title}</p>
            <p className="text-xs text-muted">{r.hint}</p>
          </div>
          <button type="button" role="switch" aria-checked={r.on} aria-label={r.title} disabled={busy} onClick={() => toggle(r.key, !r.on)}
            className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-bold ${r.on ? 'bg-amber text-amber-ink' : 'border border-line text-muted'}`}>
            {r.on ? '넣기' : '빼기'}
          </button>
        </div>
      ))}
      {!on.banner && !on.tag && <p className="text-xs text-danger">제휴·협찬 영상은 광고라는 표시가 있어야 합니다. 둘 중 하나는 켜 두는 것이 안전합니다.</p>}
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}
