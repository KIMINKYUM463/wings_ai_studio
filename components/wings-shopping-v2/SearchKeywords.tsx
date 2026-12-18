'use client';
import { useState } from 'react';
import { patchProject } from '@/lib/wings-shopping-v2/client';
import { MAX_PICKS, type Project, type SearchPicks } from '@/lib/wings-shopping-v2/types';

type Q = NonNullable<Project['analysis']>['searchQueries'];
type RowKey = keyof SearchPicks;

/**
 * 검색어 고치기: AI가 정한 검색어를 빼거나 더하고, 이번에 찾을 검색어를 고른다(줄마다 최대 2개).
 * 한국어·영어 검색어는 유튜브·틱톡·인스타그램에, 중국어 검색어는 더우인·샤오홍슈에 쓴다.
 * TikTok·더우인·샤오홍슈는 검색어마다 요금이 들어 고른 것만 찾고, 유튜브·인스타그램은 고른 것부터 찾는다.
 */
export default function SearchKeywords({ project, setProject, disabled }: { project: Project; setProject: (p: Project) => void; disabled?: boolean }) {
  const q = project.analysis?.searchQueries;
  const global = uniq([...(q?.youtube ?? []), ...(q?.tiktok ?? []), ...(q?.instagram ?? [])]);
  const china = uniq([...(q?.douyin ?? []), ...(q?.xiaohongshu ?? [])]);

  const save = async (next: Partial<Q>) => {
    if (!project.analysis) return;
    const merged = { ...project.analysis.searchQueries, ...next, picks: { ...project.analysis.searchQueries.picks, ...next.picks } };
    setProject({ ...project, analysis: { ...project.analysis, searchQueries: merged } });
    setProject(await patchProject(project.id, { searchQueries: next }));
  };
  const lists = (row: RowKey, list: string[]): Partial<Q> =>
    row === 'global' ? { youtube: list, tiktok: list, instagram: list } : { douyin: list, xiaohongshu: list };
  const row = (key: RowKey, items: string[]) => ({
    items,
    // 안 골랐을 때 표시 = 실제로 찾는 것: 이 줄은 TikTok 검색어 앞 2개, 중국어 줄은 합친 목록 앞 2개 (search.ts 와 같음)
    picked: pickedIn(items, q?.picks?.[key], key === 'global' ? q?.tiktok : undefined),
    onChange: (list: string[], picks: string[]) => save({ ...lists(key, list), picks: { [key]: picks } }),
  });

  return (
    <div className="mt-4 space-y-2.5">
      <Row label="유튜브·틱톡·인스타그램" {...row('global', global)} disabled={disabled} placeholder="검색어 추가 (예: 사과 깎는 기계)" />
      <Row label="더우인·샤오홍슈 (중국어)" {...row('china', china)} disabled={disabled} placeholder="중국어 검색어 추가 (예: 削苹果神器)" />
      <p className="text-xs text-muted">
        검색어를 눌러 <b className="font-semibold text-text">이번에 찾을 검색어를 {MAX_PICKS}개까지</b> 골라요. 다른 걸 고르려면 ✓ 된 검색어를 한 번 눌러 빼세요.
        <span className="text-[#a3a8b6]"> (TikTok·더우인·샤오홍슈는 검색어마다 요금이 들어 고른 것만 찾아요)</span>
      </p>
    </div>
  );
}

/** 지금 고른 검색어. 고른 적 없으면(또는 다 지워졌으면) 앞의 2개 = 실제로 찾는 것과 같다 */
function pickedIn(items: string[], picks?: string[], defaults?: string[]): string[] {
  const p = (picks ?? []).filter((k) => items.includes(k)).slice(0, MAX_PICKS);
  if (p.length) return p;
  const d = uniq(defaults ?? []).filter((k) => items.includes(k)).slice(0, MAX_PICKS);
  return d.length ? d : items.slice(0, MAX_PICKS);
}

function Row({ label, items, picked, onChange, disabled, placeholder }: {
  label: string; items: string[]; picked: string[]; onChange: (list: string[], picks: string[]) => void; disabled?: boolean; placeholder: string;
}) {
  const [draft, setDraft] = useState('');
  const [full, setFull] = useState(false);
  const add = () => {
    const v = draft.trim();
    setDraft('');
    if (!v) return;
    // 새 검색어는 바로 고른다 (이미 2개면 먼저 고른 것 하나가 빠진다)
    onChange([v, ...items.filter((x) => x !== v)].slice(0, 8), [v, ...picked.filter((x) => x !== v)].slice(0, MAX_PICKS));
  };
  const toggle = (k: string) => {
    if (picked.includes(k)) { setFull(false); onChange(items, picked.filter((x) => x !== k)); return; }
    if (picked.length >= MAX_PICKS) { setFull(true); return; }
    setFull(false);
    onChange(items, [...picked, k]);
  };
  const remove = (k: string) => onChange(items.filter((x) => x !== k), picked.filter((x) => x !== k));

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="w-44 shrink-0 text-xs font-semibold text-muted">{label}</span>
      {items.map((k) => {
        const on = picked.includes(k);
        return (
          <span key={k} className={`inline-flex items-center rounded-full text-xs transition ${on ? 'bg-[color-mix(in_srgb,var(--amber)_12%,white)] font-semibold text-text ring-1 ring-[color-mix(in_srgb,var(--amber)_45%,transparent)]' : 'bg-panel-2 text-muted hover:text-text'}`}>
            <button type="button" disabled={disabled} aria-pressed={on} onClick={() => toggle(k)}
              aria-label={`${k} ${on ? '고른 것에서 빼기' : '이 검색어로 찾기'}`} title={on ? '눌러서 빼기' : '눌러서 이 검색어로 찾기'} className="inline-flex items-center gap-1 py-1 pl-3 pr-1">
              <span aria-hidden className={`grid h-3.5 w-3.5 place-items-center rounded-full text-[9px] ${on ? 'bg-[var(--amber)] text-white' : 'ring-1 ring-[#c4c8d4]'}`}>{on ? '✓' : ''}</span>
              {k}
            </button>
            <button type="button" disabled={disabled} aria-label={`${k} 지우기`} onClick={() => remove(k)}
              className="mr-1.5 grid h-4 w-4 place-items-center rounded-full text-[10px] text-muted hover:bg-black/10 hover:text-text">×</button>
          </span>
        );
      })}
      <form onSubmit={(e) => { e.preventDefault(); add(); }} className="inline-flex">
        <input value={draft} onChange={(e) => setDraft(e.target.value)} disabled={disabled} maxLength={40} placeholder={placeholder}
          className="w-52 rounded-full border border-dashed border-line bg-white px-3 py-1 text-xs text-text placeholder:text-[#a3a8b6] focus:border-[var(--amber)] focus:outline-none" />
      </form>
      {full && <span className="text-xs font-semibold text-danger" role="status">{MAX_PICKS}개까지 골라요. ✓ 된 검색어를 하나 눌러 뺀 뒤 골라 주세요.</span>}
    </div>
  );
}

const uniq = (a: string[]) => [...new Set(a.map((s) => s.trim()).filter(Boolean))];
