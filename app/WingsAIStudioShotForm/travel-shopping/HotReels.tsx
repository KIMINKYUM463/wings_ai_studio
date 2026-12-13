"use client";

/** 오늘 터진 여행 릴스 (maystudio 「오늘 터진 릴스」): 게시 72시간 안의 릴스를 시간당 조회 순으로 */

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Loader2, RefreshCw } from "lucide-react";
import { formatViews, type MapStay } from "@/lib/travel-shorts/stay-map";
import { hotTier, type HotFeed, type HotItem } from "@/lib/travel-shorts/reels";
import { ReelScan } from "./ReelScan";
import { chipClass } from "./travel-ui";

type Feed = HotFeed & { from?: string; skipped?: boolean };
type SortKey = "ph" | "d24" | "x" | "cm";

const SORTS: Array<{ id: SortKey; label: string }> = [
  { id: "ph", label: "시간당 조회" },
  { id: "d24", label: "24시간 증가" },
  { id: "x", label: "계정 평소 대비" },
  { id: "cm", label: "댓글" },
];

/** 새 릴스를 못 모을 때: 숙소 지도에 저장된 실제 기록을 보여 줌 */
type SavedKey = "top" | "comments" | "channels" | "latest";
const SAVED_SORTS: Array<{ id: SavedKey; label: string }> = [
  { id: "top", label: "한 편 조회수" },
  { id: "comments", label: "댓글" },
  { id: "channels", label: "다룬 채널 수" },
  { id: "latest", label: "최근 올라온 순" },
];
const SAVED_VALUE: Record<SavedKey, (s: MapStay) => number> = {
  top: (s) => s.topReel.views,
  comments: (s) => s.comments,
  channels: (s) => s.channels,
  latest: (s) => Date.parse(s.latest) || 0,
};
const koDate = (d: string) => new Date(d).toLocaleDateString("ko-KR", { year: "numeric", month: "long", day: "numeric" });

const TIER: Record<string, { label: string; className: string }> = {
  boom: { label: "떡상", className: "bg-[#fde8e8] text-[#b42318]" },
  pop: { label: "인기", className: "bg-[#e6f4f5] text-[#0a7c86]" },
  wait: { label: "추이 대기", className: "bg-[#f1f2f5] text-[#5c6170]" },
};

const age = (h: number) => (h < 1 ? "방금" : h < 24 ? `${Math.round(h)}시간 전` : `${Math.round(h / 24)}일 전`);

export function HotReels({ stays = [], onPickStay }: { stays?: MapStay[]; onPickStay?: (name: string) => void }) {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [sort, setSort] = useState<SortKey>("ph");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [meta, setMeta] = useState<{ username: string } | null>(null);
  const [token, setToken] = useState("");
  const [savedSort, setSavedSort] = useState<SavedKey>("top");
  /** 분석 화면이 떠 있는지 (화면에 처음 보일 때 한 번, 버튼을 누를 때마다) */
  const [scan, setScan] = useState(0);
  const [scanning, setScanning] = useState(false);
  const box = useRef<HTMLElement>(null);
  const top = useMemo(() => [...stays].sort((a, b) => b.topReel.views - a.topReel.views), [stays]);
  const startScan = () => {
    setScan((n) => n + 1);
    setScanning(true);
  };
  useEffect(() => {
    if (!stays.length || !box.current) return;
    const seen = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      seen.disconnect();
      startScan();
    }, { threshold: 0.25 });
    seen.observe(box.current);
    return () => seen.disconnect();
  }, [stays.length]);

  const loadMeta = () =>
    fetch("/api/shotform/travel-shorts/reels?view=status", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { meta?: { username: string } | null } | null) => setMeta(d?.meta ?? null))
      .catch(() => undefined);

  // 메타 토큰은 서버에만 저장 (브라우저에 남기지 않음)
  const connect = async () => {
    setBusy(true);
    setNote("");
    try {
      const res = await fetch("/api/shotform/travel-shorts/reels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "connect", token }),
      });
      const d = (await res.json().catch(() => ({}))) as { username?: string; error?: string };
      if (!res.ok) setNote(d.error ?? "연결하지 못했어요.");
      else {
        setToken("");
        setNote(`@${d.username} 계정으로 연결했어요. 이제 무료로 모아요.`);
        await loadMeta();
      }
    } finally {
      setBusy(false);
    }
  };

  const load = () =>
    fetch("/api/shotform/travel-shorts/reels", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<Feed>) : null))
      .then((d) => setFeed(d ?? { at: "", snaps: 0, items: [] }))
      .catch(() => setFeed({ at: "", snaps: 0, items: [] }));
  useEffect(() => {
    void load();
    void loadMeta();
  }, []);

  const collect = async () => {
    setBusy(true);
    setNote("");
    if (stays.length) startScan();
    try {
      const res = await fetch("/api/shotform/travel-shorts/reels", {
        method: "POST",
        // 설정에 저장한 TikHub 키를 쇼핑 숏폼 v2 와 같은 헤더로 (서버 키가 없을 때 씀)
        headers: {
          "Content-Type": "application/json",
          "x-wings-tikhub-key": localStorage.getItem("shotform_tikhub_api_key")?.trim() ?? "",
        },
        body: JSON.stringify({ action: "collect" }),
      });
      const s = (await res.json().catch(() => ({}))) as { skipped?: boolean; lastError?: string | null; error?: string };
      // 수집 서버에 안 닿으면 아래에 저장된 기록을 보여 주니 오류를 띄우지 않음
      if (!res.ok) setNote(s.error ?? "");
      else if (s.skipped) setNote("최근에 이미 모았어요. 3시간마다 새로 모을 수 있어요.");
      else if (s.lastError) setNote(s.lastError);
      await load();
    } catch {
      setNote("");
    } finally {
      setBusy(false);
    }
  };

  const items = [...(feed?.items ?? [])].sort((a, b) => (b[sort] ?? -1) - (a[sort] ?? -1)).slice(0, 30);
  const saved = !items.length && stays.length > 0;
  const value = SAVED_VALUE[savedSort];
  const savedRows = saved ? [...stays].sort((a, b) => value(b) - value(a)).slice(0, 20) : [];
  const newest = saved ? stays.reduce((a, s) => (s.latest > a ? s.latest : a), "") : "";

  return (
    <section ref={box} aria-labelledby="hot-reels" className="mt-6 rounded-2xl border border-[#e3e6ec] bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="hot-reels" className="text-[15px] font-bold text-[#0e1016]">
          {saved ? "크게 터진 여행 릴스" : "오늘 터진 여행 릴스"}
          {feed?.at && !saved ? <span className="ml-2 text-xs font-normal text-[#7c818f]">{new Date(feed.at).toLocaleString("ko-KR")} 기준</span> : null}
        </h3>
        <button
          type="button"
          onClick={() => void collect()}
          disabled={busy || scanning}
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[#0a7c86] disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <RefreshCw className="h-4 w-4" />}
          {saved ? "다시 분석하기" : "새로 모으기"}
        </button>
      </div>
      <p className="mt-1 text-xs text-[#7c818f]">
        {saved
          ? `다른 채널이 실제로 올린 릴스 기록이에요. ${newest ? `${koDate(newest)}까지 모은 것이고, ` : ""}조회수는 모은 날 기준이에요.`
          : "경쟁 계정 31곳의 최근 72시간 릴스를 모아 빨리 크는 순으로 보여 줘요. 떡상 = 하루 조회 10만↑ 또는 댓글 1천↑."}
      </p>
      {scanning ? (
        <ReelScan
          key={scan}
          stays={stays}
          top={top}
          live={busy || !feed ? null : items.length ? `${items.length}개 찾음` : "아직 연결 전"}
          onDone={() => setScanning(false)}
        />
      ) : null}
      <div className={scanning ? "hidden" : undefined}>
      <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="정렬">
        {saved ? SAVED_SORTS.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={savedSort === s.id}
            onClick={() => setSavedSort(s.id)}
            className={`${chipClass(savedSort === s.id)} px-3 py-1 text-[13px]`}
          >
            {s.label}
          </button>
        )) : SORTS.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={sort === s.id}
            onClick={() => setSort(s.id)}
            className={`${chipClass(sort === s.id)} px-3 py-1 text-[13px]`}
          >
            {s.label}
          </button>
        ))}
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-[13px] text-[#5c6170]">
          {meta ? `인스타 연결됨 · @${meta.username} (무료 수집)` : "인스타(메타) 연결하기 — 무료로 모으기"}
        </summary>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label htmlFor="meta-token" className="sr-only">메타 액세스 토큰</label>
          <input
            id="meta-token"
            type="password"
            autoComplete="off"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="메타 액세스 토큰 붙여 넣기"
            className="min-w-0 flex-1 rounded-lg border border-[#d5d9e0] px-3 py-1.5 text-[13px]"
          />
          <button
            type="button"
            onClick={() => void connect()}
            disabled={busy || !token.trim()}
            className="rounded-lg bg-[#0a7c86] px-3 py-1.5 text-[13px] font-semibold text-white disabled:opacity-50"
          >
            {meta ? "토큰 바꾸기" : "연결"}
          </button>
        </div>
      </details>
      {note ? <p className="mt-2 text-sm text-[#a86a00]">{note}</p> : null}
      {!feed ? (
        <p className="mt-4 text-sm text-[#5c6170]">불러오는 중…</p>
      ) : saved ? (
        <ol className="mt-3 divide-y divide-[#eef0f4]">
          {savedRows.map((s, i) => (
            <li key={`${s.name}-${s.region}`} className="relative flex items-center gap-3 py-3">
              <span className={`w-7 shrink-0 text-center text-lg font-black tabular-nums ${i < 3 ? "text-[#0a7c86]" : "text-[#8a909c]"}`}>{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-bold text-[#0e1016]">{s.name}</p>
                <p className="mt-0.5 text-[13px] text-[#5c6170]">
                  {s.region} · 채널 {s.channels}곳 · 댓글 {formatViews(s.comments)} · {koDate(s.latest)}
                </p>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#eef1f4]" aria-hidden>
                  <div className="h-full rounded-full bg-[#0a7c86]" style={{ width: `${Math.max(3, (s.topReel.views / (top[0]?.topReel.views || 1)) * 100)}%` }} />
                </div>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-[17px] font-black tabular-nums text-[#0e1016]">{formatViews(s.topReel.views)}</p>
                {onPickStay ? (
                  <button type="button" onClick={() => onPickStay(s.name)} className="min-h-8 text-[13px] font-semibold text-[#0a7c86] underline-offset-4 hover:underline">
                    이 숙소로
                  </button>
                ) : null}
              </div>
              <a
                href={s.topReel.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${s.name} 대표 릴스 열기`}
                className="flex h-11 w-8 items-center justify-center text-[#5c6170] hover:text-[#0e1016]"
              >
                <ArrowUpRight className="h-4 w-4" />
              </a>
            </li>
          ))}
        </ol>
      ) : items.length === 0 ? (
        <p className="mt-4 text-sm text-[#5c6170]">아직 모은 릴스가 없어요. 「새로 모으기」를 눌러 주세요.</p>
      ) : (
        <ol className="mt-3 divide-y divide-[#eef0f4]">
          {items.map((r: HotItem) => {
            const tier = TIER[hotTier(r)];
            return (
              <li key={r.c} className="flex items-start gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 text-sm">
                    {tier ? <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${tier.className}`}>{tier.label}</span> : null}
                    <span className="font-semibold text-[#0e1016]">@{r.ch}</span>
                    <span className="text-[#7c818f]">· {age(r.age)}</span>
                  </p>
                  <p className="mt-0.5 text-sm text-[#2a2e38]">
                    조회 {formatViews(r.v)} · 시간당 {formatViews(r.ph)}
                    {r.d24 != null ? ` · 24시간 +${formatViews(r.d24)}` : ""}
                    {r.x != null ? ` · 평소의 ${r.x}배` : ""} · 댓글 {formatViews(r.cm)}
                  </p>
                  {r.cap ? <p className="mt-0.5 line-clamp-1 text-xs text-[#7c818f]">{r.cap}</p> : null}
                  {r.h && onPickStay ? (
                    <button type="button" onClick={() => onPickStay(r.h)} className="mt-1 text-xs font-semibold text-[#0a7c86] underline-offset-4 hover:underline">
                      {r.h} 고르기
                    </button>
                  ) : null}
                </div>
                <a
                  href={r.p || `https://www.instagram.com/reel/${r.c}/`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`@${r.ch} 릴스 열기`}
                  className="mt-1 text-[#5c6170] hover:text-[#0e1016]"
                >
                  <ArrowUpRight className="h-4 w-4" />
                </a>
              </li>
            );
          })}
        </ol>
      )}
      </div>
    </section>
  );
}
