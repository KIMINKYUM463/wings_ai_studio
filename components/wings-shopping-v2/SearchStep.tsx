'use client';
import { useRef, useState } from 'react';
import { api, patchProject, searchThumb, startStage } from '@/lib/wings-shopping-v2/client';
import { readCopiedLinks } from '@/lib/copied-links';
import { xhsSearchUrl } from '@/lib/wings-shopping-v2/search/links';
import type { Project } from '@/lib/wings-shopping-v2/types';
import { PLATFORM_COLOR, PLATFORM_LABEL } from './ui';
import type { StepProps } from './types';
import SearchRadar from './SearchRadar';
import SearchKeywords from './SearchKeywords';
import VideoPreviewModal from './VideoPreviewModal';
import LinkGuideModal from './LinkGuideModal';

type LinkReply = { project: Project; added: number; already: number; noInfo: number; failed: { link: string; reason: string }[] };

const TABS = ['all', 'youtube', 'tiktok', 'instagram', 'douyin', 'xiaohongshu'] as const;
const SEARCH_PLATFORMS = ['youtube', 'tiktok', 'instagram', 'douyin', 'xiaohongshu'] as const;

function platformOf(url: string): string {
  if (/youtu\.?be/.test(url)) return 'youtube';
  if (/tiktok/.test(url)) return 'tiktok';
  if (/instagram/.test(url)) return 'instagram';
  if (/douyin/.test(url)) return 'douyin';
  if (/xiaohongshu|rednote|xhslink/.test(url)) return 'xiaohongshu';
  return 'other';
}

/** 같은 상품 영상 찾기: AI가 상품 이름으로 여러 플랫폼에서 찾고, 쓸 영상을 담는다 */
export default function SearchStep({ project, setProject, refresh, goNext }: StepProps) {
  const [tab, setTab] = useState<(typeof TABS)[number]>('all');
  const [linkOpen, setLinkOpen] = useState(false);
  const [guide, setGuide] = useState<'douyin' | 'xiaohongshu' | null>(null);
  const [linkText, setLinkText] = useState('');
  const linkBox = useRef<HTMLTextAreaElement>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkNote, setLinkNote] = useState<{ ok: string[]; bad: { link: string; reason: string }[] } | null>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const job = project.jobs.search;
  const running = job?.state === 'running';
  const results = project.searchResults ?? [];
  // 샤오홍슈가 비면 같은 중국 영상이 많은 더우인·TikTok 을 앞에 (직접 넣은 영상은 늘 맨 앞)
  const searched = results.some((r) => !r.manual);
  const noXhs = searched && !results.some((r) => r.platform === 'xiaohongshu');
  const rank = (r: (typeof results)[number]) => (r.manual ? 0 : r.platform === 'douyin' ? 1 : r.platform === 'tiktok' ? 2 : 3);
  const shown = tab !== 'all' ? results.filter((r) => r.platform === tab) : noXhs ? [...results].sort((a, b) => rank(a) - rank(b)) : results;
  const selected = new Set(project.selected);
  const queries = project.analysis?.searchQueries;
  const keywords = [...new Set([...(queries?.youtube ?? []), ...(queries?.tiktok ?? [])])].slice(0, 6);

  // 샤오홍슈에서 직접 찾기: 고른 중국어 검색어(없으면 첫 번째)로 연다
  const china = [...(queries?.douyin ?? []), ...(queries?.xiaohongshu ?? [])].filter((k) => k.trim());
  const xhsKeyword = queries?.picks?.china?.find((k) => china.includes(k)) ?? china[0];

  async function toggle(url: string) {
    const next = selected.has(url) ? project.selected.filter((u) => u !== url) : [...project.selected, url];
    setProject({ ...project, selected: next });
    setProject(await patchProject(project.id, { selected: next }));
  }
  async function pasteCopied() {
    if (linkBusy) return;
    setLinkOpen(true);
    const { links, error } = await readCopiedLinks();
    if (!error) return addLinks(links.join('\n'));
    setLinkNote({ ok: [], bad: [{ link: '', reason: error }] });
    linkBox.current?.focus();
  }
  async function addLinks(text: string) {
    if (!text.trim() || linkBusy) return;
    setLinkBusy(true);
    setLinkNote(null);
    try {
      const r = await api<LinkReply>(`/api/wings-shopping-v2/projects/${project.id}/links`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }),
      });
      setProject(r.project);
      const ok: string[] = [];
      if (r.added) ok.push(`영상 ${r.added}개를 추가하고 담았어요.`);
      if (r.already) ok.push(`이미 목록에 있던 영상 ${r.already}개는 담기만 했어요.`);
      if (r.noInfo) ok.push(`그중 ${r.noInfo}개는 지금 제목·미리보기 그림을 못 불러와서 그림 없이 넣었어요. 영상은 다음 단계에서 내려받을 때 다시 가져와요.`);
      setLinkNote({ ok, bad: r.failed });
      setLinkText(r.failed.length ? text : '');
      if (r.added || r.already) setTab('all');
    } catch (error) {
      setLinkNote({ ok: [], bad: [{ link: '', reason: error instanceof Error ? error.message : '링크를 넣지 못했어요. 잠시 뒤 다시 해 주세요.' }] });
    } finally {
      setLinkBusy(false);
    }
  }
  const search = async () => { await startStage(project.id, 'search').catch(() => undefined); refresh(); };

  return (
    <section className="overflow-hidden rounded-[28px] border border-line bg-panel">
      <style>{`
        @keyframes ss-pulse { 0%, 100% { transform: scale(1); opacity: .45; } 50% { transform: scale(1.18); opacity: 1; } }
        @keyframes ss-shimmer { from { background-position: -300px 0; } to { background-position: 300px 0; } }
        .ss-pulse { animation: ss-pulse 1.5s ease-in-out infinite; }
        .ss-shimmer { background: linear-gradient(90deg,#eceef4 0,#f7f8fb 50%,#eceef4 100%); background-size: 600px 100%; animation: ss-shimmer 1.4s linear infinite; }
        @media (prefers-reduced-motion: reduce) { .ss-pulse, .ss-shimmer { animation: none !important; } }
      `}</style>

      {/* 머리 */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-line px-6 py-6 md:px-8">
        <div className="min-w-0">
          <h2 className="text-2xl font-bold tracking-[-0.02em] text-text">같은 상품 영상 찾기</h2>
          <p className="mt-1 text-sm text-muted">AI가 상품 이름으로 여러 플랫폼에서 같은 상품 영상을 찾아요. 쓸 영상을 눌러 담으세요.</p>
          {project.analysis && <SearchKeywords project={project} setProject={setProject} disabled={running} />}
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={`btn ${linkOpen ? 'btn-primary' : 'btn-ghost'}`} aria-expanded={linkOpen} onClick={() => setLinkOpen((v) => !v)}>🔗 링크로 영상 추가</button>
          {xhsKeyword && (
            <a className="btn btn-ghost" href={xhsSearchUrl(xhsKeyword)} target="_blank" rel="noreferrer" onClick={() => setLinkOpen(true)}
              title={`「${xhsKeyword}」(으)로 샤오홍슈를 새 창에 열어요`}>샤오홍슈에서 직접 찾기 ↗</a>
          )}
          {results.some((r) => !r.manual) && (
            <button className="btn btn-ghost" disabled={running} onClick={search}>{running ? '찾는 중...' : '다시 찾기'}</button>
          )}
          {results.length > 0 && !results.some((r) => !r.manual) && (
            <button className="btn btn-ghost" disabled={running} onClick={search}>{running ? '찾는 중...' : 'AI로 더 찾기'}</button>
          )}
        </div>
      </header>

      {linkOpen && (
        <form onSubmit={(e) => { e.preventDefault(); void addLinks(linkText); }} className="border-b border-line bg-panel-2/40 px-6 py-5 md:px-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="link-text" className="text-sm font-bold text-text">영상 링크 붙여 넣기</label>
            <button type="button" onClick={() => setGuide('douyin')} className="text-sm font-semibold text-[var(--amber)] underline-offset-2 hover:underline">
              링크 복사하는 법 보기 →
            </button>
          </div>
          <textarea ref={linkBox} id="link-text" rows={3} value={linkText} onChange={(e) => setLinkText(e.target.value)} disabled={linkBusy}
            placeholder={'더우인·샤오홍슈·TikTok·유튜브·인스타그램 영상 링크를 붙여 넣으세요.\n복사한 글(한국어·중국어가 섞인 공유 문구) 그대로 넣어도 돼요. 여러 개는 줄을 바꿔서.'}
            className="field mt-2 w-full resize-y text-sm" />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button className="btn btn-primary" disabled={linkBusy || !linkText.trim()}>{linkBusy ? '링크 확인 중...' : '추가하기'}</button>
            <button type="button" className="btn btn-ghost" disabled={linkBusy} onClick={pasteCopied}>복사한 링크 가져오기</button>
            <span className="text-xs text-muted">넣은 영상은 「담은 영상」에 바로 담기고, 다음 단계에서 장면별 클립으로 나뉘어 영상 만들 때 쓰여요.</span>
          </div>
          {xhsKeyword && (
            <p className="mt-2 text-xs text-muted">샤오홍슈에서 직접 찾기: 샤오홍슈에 로그인 → 마음에 드는 영상 열기 → 공유 → 「링크 복사」 → 여기로 돌아와 「복사한 링크 가져오기」{' '}
              <button type="button" onClick={() => setGuide('xiaohongshu')} className="font-semibold text-[var(--amber)] underline-offset-2 hover:underline">샤오홍슈 로그인 방법 보기 →</button>
            </p>
          )}
          {linkNote && (
            <div className="mt-3 space-y-1 text-sm" role="status">
              {linkNote.ok.map((m) => <p key={m} className="font-semibold text-text">✓ {m}</p>)}
              {linkNote.bad.map((b) => (
                <p key={b.link + b.reason} className="text-danger">
                  ✕ {b.link && <span className="break-all text-muted">{b.link.length > 60 ? `${b.link.slice(0, 60)}…` : b.link} — </span>}{b.reason}
                </p>
              ))}
            </div>
          )}
        </form>
      )}
      {guide && <LinkGuideModal start={guide} onClose={() => setGuide(null)} />}

      <div className="px-6 py-6 md:px-8">
        {running ? (
          /* 찾는 중 */
          <SearchRadar keywords={keywords} message={job?.message} />
        ) : results.length === 0 ? (
          /* 아직 안 찾음 */
          <div className="grid place-items-center rounded-3xl border border-dashed border-line bg-gradient-to-b from-white to-panel-2/50 px-6 py-14 text-center">
            <div className="flex -space-x-2" aria-hidden>
              {SEARCH_PLATFORMS.map((p) => <span key={p} className="h-8 w-8 rounded-full ring-4 ring-white" style={{ background: PLATFORM_COLOR[p] }} />)}
            </div>
            <p className="mt-5 text-xl font-bold text-text">유튜브·틱톡·인스타그램·더우인·샤오홍슈에서 찾아볼게요</p>
            <p className="mt-1 text-sm text-muted">보통 30초~1분 걸려요.</p>
            <button className="btn btn-primary mt-6 !px-8 !py-3.5 text-base" onClick={search}>AI로 같은 상품 영상 찾기</button>
            {!linkOpen && (
              <button type="button" className="mt-3 text-sm font-semibold text-muted underline-offset-2 hover:text-text hover:underline" onClick={() => setLinkOpen(true)}>
                쓰고 싶은 영상 링크가 있으면 직접 넣기
              </button>
            )}
            {job?.state === 'error' && <p className="mt-3 text-sm text-danger">{job.message}</p>}
          </div>
        ) : (
          <>
            {!!project.searchWarnings?.length && (
              <ul className="mb-4 flex flex-col gap-1 rounded-xl bg-[color-mix(in_srgb,var(--amber)_8%,white)] px-4 py-2.5 text-sm text-text" role="status">
                {project.searchWarnings.map((w) => <li key={w}>{w}</li>)}
              </ul>
            )}
            {noXhs && xhsKeyword && (
              <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-line px-4 py-3">
                <p className="min-w-0 flex-1 basis-64 text-sm text-text">샤오홍슈 영상은 없어서 더우인·TikTok 영상을 먼저 보여 드려요. 샤오홍슈 영상이 필요하면 직접 찾아 링크를 복사해 오세요.</p>
                <a className="btn btn-ghost" href={xhsSearchUrl(xhsKeyword)} target="_blank" rel="noreferrer" onClick={() => setLinkOpen(true)}>샤오홍슈에서 직접 찾기 ↗</a>
                <button type="button" className="btn btn-ghost" disabled={linkBusy} onClick={pasteCopied}>복사한 링크 가져오기</button>
              </div>
            )}
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="플랫폼">
              {TABS.map((t) => {
                const n = t === 'all' ? results.length : results.filter((r) => r.platform === t).length;
                if (t !== 'all' && !n) return null;
                return (
                  <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
                    className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${tab === t ? 'bg-[var(--text)] text-white' : 'border border-line text-muted hover:text-text'}`}>
                    {t !== 'all' && <span className="h-2 w-2 rounded-full" style={{ background: PLATFORM_COLOR[t] }} />}
                    {t === 'all' ? '전체' : PLATFORM_LABEL[t]} <span className="tabular-nums opacity-60">{n}</span>
                  </button>
                );
              })}
            </div>
            <ul className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              {shown.map((r, idx) => {
                const on = selected.has(r.url);
                return (
                  <li key={r.url} className="group/card relative">
                    {/* 가운데 ▶: 여기서 바로 재생 (카드의 나머지 부분은 담기) */}
                    <button type="button" onClick={() => setPreview(idx)} aria-label={`${r.title} 재생`}
                      className="absolute left-1/2 top-[38%] z-10 grid h-14 w-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white/85 text-xl text-[#0e1016] opacity-0 shadow-lg backdrop-blur transition group-hover/card:opacity-100 focus-visible:opacity-100 hover:scale-110 hover:bg-white">
                      ▶
                    </button>
                    <button onClick={() => toggle(r.url)} aria-pressed={on}
                      className={`group relative block w-full overflow-hidden rounded-2xl bg-[#0e1016] text-left transition duration-300 ${on ? '-translate-y-1 ring-[5px] ring-[var(--amber)] shadow-[0_22px_44px_-16px_rgba(47,59,235,0.75)]' : 'hover:-translate-y-1 hover:shadow-xl'}`}>
                      <div className="relative aspect-[9/16]">
                        {/* 그림을 못 받으면 검은 칸 대신 안내가 보이게 뒤에 깔아 둔다 */}
                        <span className="absolute inset-0 grid place-items-center text-sm text-white/50">미리보기 없음</span>
                        {(r.thumbFile || r.thumbnail) && (
                          <img src={searchThumb(project.id, r)} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.display = 'none'; }}
                            className="relative h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]" />
                        )}
                        {on && <span aria-hidden className="pointer-events-none absolute inset-0 bg-[var(--amber)]/25" />}
                        <span className="absolute left-2.5 top-2.5 flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur">
                          <span className="h-1.5 w-1.5 rounded-full" style={{ background: PLATFORM_COLOR[r.platform] }} />{PLATFORM_LABEL[r.platform]}
                          {r.manual && <span className="ml-0.5 rounded-full bg-white/25 px-1.5">직접 추가</span>}
                        </span>
                        <span className={`absolute right-2.5 top-2.5 grid place-items-center rounded-full font-bold shadow-md ring-2 ring-white transition ${on ? 'h-10 w-10 bg-[var(--amber)] text-lg text-white' : 'h-8 w-8 bg-white/90 text-base text-[#0e1016] ring-transparent group-hover:bg-[var(--amber)] group-hover:text-white'}`}>
                          {on ? project.selected.indexOf(r.url) + 1 : '+'}
                        </span>
                        {on && (
                          <span className="absolute inset-x-0 top-[46%] mx-auto w-fit rounded-full bg-[var(--amber)] px-3.5 py-1.5 text-sm font-bold text-white shadow-lg">✓ 담음</span>
                        )}
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent px-3 pb-3 pt-10">
                          <p className="line-clamp-2 text-[13px] font-semibold leading-snug text-white">{r.title}</p>
                          {r.author && <p className="mt-0.5 truncate text-[11px] text-white/60">{r.author}</p>}
                        </div>
                      </div>
                    </button>
                    <a href={r.url} target="_blank" rel="noreferrer" className="mt-1.5 inline-block px-1 text-xs text-muted underline-offset-2 hover:text-text hover:underline">원본 열기 ↗</a>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>

      {preview !== null && shown[preview] && (
        <VideoPreviewModal items={shown} index={preview} selected={selected.has(shown[preview]!.url)}
          onToggle={() => toggle(shown[preview]!.url)} onMove={setPreview} onClose={() => setPreview(null)} />
      )}

      {/* 담은 영상 바구니 */}
      <footer className="sticky bottom-0 border-t border-line bg-white/90 px-6 py-4 backdrop-blur md:px-8">
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm font-bold text-text">담은 영상 <span className="tabular-nums text-[var(--amber)]">{project.selected.length}</span></p>
          <ul className="flex min-w-0 flex-1 gap-2 overflow-x-auto py-1">
            {project.selected.map((u) => {
              const r = results.find((x) => x.url === u);
              const pf = r?.platform ?? platformOf(u);
              return (
                <li key={u} className="relative shrink-0">
                  <div className="h-14 w-10 overflow-hidden rounded-lg bg-panel-2 ring-1 ring-line" title={r?.title ?? u}>
                    {r?.thumbnail || r?.thumbFile ? <img src={searchThumb(project.id, r)} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                      : <span className="grid h-full w-full place-items-center"><span className="h-3 w-3 rounded-full" style={{ background: PLATFORM_COLOR[pf] ?? '#8a93b5' }} /></span>}
                  </div>
                  <button type="button" onClick={() => toggle(u)} aria-label="빼기"
                    className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-[#0e1016] text-[11px] text-white hover:bg-danger">×</button>
                </li>
              );
            })}
            {!project.selected.length && <li className="self-center text-sm text-muted">위에서 영상을 눌러 담거나, 「링크로 영상 추가」로 넣어 주세요</li>}
          </ul>
          <button className="btn btn-primary" disabled={project.selected.length === 0} onClick={goNext}>
            {project.selected.length ? `${project.selected.length}개로 영상 선택 →` : '영상을 담아 주세요'}
          </button>
        </div>
      </footer>
    </section>
  );
}
