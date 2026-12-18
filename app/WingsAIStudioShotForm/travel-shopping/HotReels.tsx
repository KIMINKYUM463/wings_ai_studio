"use client";

/** 오늘 터진 여행 릴스 (maystudio 「오늘 터진 릴스」): 게시 72시간 안의 릴스를 시간당 조회 순으로 */

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Loader2, RefreshCw } from "lucide-react";
import { formatViews, stayConcept, type MapStay, type StayConcept } from "@/lib/travel-shorts/stay-map";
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
/** 인스타(메타) 연결 칸. 사용자 요청으로 숨겨 둠 (2026-12-14) */
const SHOW_META_CONNECT = false;

const TIER: Record<string, { label: string; className: string }> = {
  boom: { label: "떡상", className: "bg-[#fde8e8] text-[#b42318]" },
  pop: { label: "인기", className: "bg-[#e6f4f5] text-[#0a7c86]" },
  wait: { label: "추이 대기", className: "bg-[#f1f2f5] text-[#5c6170]" },
};

const age = (h: number) => (h < 1 ? "방금" : h < 24 ? `${Math.round(h)}시간 전` : `${Math.round(h / 24)}일 전`);

/** 정렬 기준에 맞는 큰 숫자 */
const savedMetric = (s: MapStay, sort: SavedKey): [string, string] =>
  sort === "comments"
    ? [formatViews(s.comments), "댓글"]
    : sort === "channels"
      ? [`${s.channels}곳`, "다룬 채널"]
      : sort === "latest"
        ? [new Date(s.latest).toLocaleDateString("ko-KR", { month: "long", day: "numeric" }), "올라온 날"]
        : [formatViews(s.topReel.views), "조회수"];

/** 저장된 기록 순위: 1~3위는 큰 카드, 나머지는 두 줄 목록 */
function SavedRanking({
  rows,
  sort,
  picked,
  busy,
  onPickStay,
}: {
  rows: MapStay[];
  sort: SavedKey;
  picked?: string;
  busy: boolean;
  onPickStay?: (name: string) => void;
}) {
  const [icons, setIcons] = useState<Partial<Record<StayConcept, string>>>({});
  useEffect(() => {
    let gone = false;
    import("./stay-icons-3d").then((m) => !gone && setIcons(m.stayIconImages())).catch(() => undefined);
    return () => {
      gone = true;
    };
  }, []);
  const icon = (s: MapStay, className: string) => {
    const src = icons[stayConcept(s)];
    return src ? <img src={src} alt="" className={className} /> : <span className={className} />;
  };
  const reel = (s: MapStay, className: string) => (
    <a href={s.topReel.url} target="_blank" rel="noopener noreferrer" aria-label={`${s.name} 대표 릴스 열기`} className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${className}`}>
      <ArrowUpRight className="h-4 w-4" />
    </a>
  );
  const pick = (s: MapStay, className: string) =>
    onPickStay ? (
      <button type="button" disabled={busy} onClick={() => onPickStay(s.name)} className={`h-11 shrink-0 whitespace-nowrap rounded-full px-4 text-[13px] font-bold transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25 ${className}`}>
        {picked === s.name ? "골랐어요" : "이 숙소로"}
      </button>
    ) : null;

  return (
    <div className="mt-5">
      <ol className="grid gap-3 md:grid-cols-[1.35fr_1fr_1fr]">
        {rows.slice(0, 3).map((s, i) => {
          const [number, unit] = savedMetric(s, sort);
          const first = i === 0;
          return (
            <li
              key={`${s.name}-${s.region}`}
              className={`relative flex min-h-[250px] flex-col overflow-hidden rounded-[22px] p-5 ${
                first ? "bg-[radial-gradient(120%_90%_at_100%_0%,#14848c_0%,#0a4652_48%,#06262f_100%)] text-white" : "bg-[radial-gradient(120%_90%_at_100%_0%,#dff1f2_0%,#f3f8f9_60%)] text-[#0e1016]"
              }`}
            >
              {icon(s, `pointer-events-none absolute ${first ? "right-1 top-0 h-36 w-36 md:h-44 md:w-44" : "right-1 top-0 h-32 w-32"}`)}
              <p className={`text-[15px] font-black ${first ? "text-[#9fe9e4]" : "text-[#0a7c86]"}`}>{i + 1}위</p>
              <div className="mt-auto pt-24">
                <p className={`font-black leading-none tracking-[-0.04em] tabular-nums ${first ? "text-[46px]" : "text-[34px]"}`}>
                  {number}
                  <span className={`ml-1.5 text-[13px] font-semibold tracking-normal ${first ? "text-white/70" : "text-[#5c6170]"}`}>{unit}</span>
                </p>
                <p className={`mt-2.5 truncate font-bold ${first ? "text-[18px]" : "text-[16px]"}`}>{s.name}</p>
                <p className={`mt-0.5 truncate text-[13px] ${first ? "text-white/70" : "text-[#5c6170]"}`}>{s.region}, 채널 {s.channels}곳이 다룸</p>
                <div className="mt-4 flex items-center justify-between gap-2">
                  {pick(s, first ? "bg-white text-[#06343c] hover:bg-[#e6f4f5]" : "bg-[#0e1016] text-white hover:bg-[#262a35]")}
                  {reel(s, first ? "text-white hover:bg-white/15" : "text-[#0e1016] hover:bg-black/5")}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      <ol start={4} className="mt-4 grid gap-x-8 lg:grid-cols-2">
        {rows.slice(3).map((s, i) => {
          const [number, unit] = savedMetric(s, sort);
          return (
            <li key={`${s.name}-${s.region}`} className="flex items-center gap-3 border-b border-[#eef0f4] py-3">
              <span className="w-6 shrink-0 text-center text-[15px] font-black tabular-nums text-[#8a909c]">{i + 4}</span>
              <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-2xl bg-[#eef6f7]">{icon(s, "h-14 w-14")}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-bold text-[#0e1016]">{s.name}</p>
                <p className="mt-0.5 truncate text-[13px] text-[#5c6170]">
                  {unit} <b className="font-black tabular-nums text-[#0e1016]">{number}</b>, {s.region}
                </p>
              </div>
              <div className="flex shrink-0 items-center">
                {pick(s, "bg-[#eaf5f6] text-[#0a7c86] hover:bg-[#0a7c86] hover:text-white")}
                {reel(s, "text-[#5c6170] hover:bg-[#f3f5f8] hover:text-[#0e1016]")}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function HotReels({
  stays = [],
  picked,
  busy: picking = false,
  onPickStay,
}: {
  stays?: MapStay[];
  picked?: string;
  busy?: boolean;
  onPickStay?: (name: string) => void;
}) {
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

  // 설정에 TikHub 키를 넣어 둔 사용자가 이 여행 릴스 칸을 실제로 볼 때 한 번만 모은다 (반복 없음).
  // 서버는 3시간 안에 이미 모았으면 TikHub 를 부르지 않고 건너뛰므로 그 사이엔 돈이 들지 않는다.
  useEffect(() => {
    const el = box.current;
    const key = localStorage.getItem("shotform_tikhub_api_key")?.trim();
    if (!el || !key) return;
    const seen = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      seen.disconnect();
      void fetch("/api/shotform/travel-shorts/reels", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-wings-tikhub-key": key },
        body: JSON.stringify({ action: "collect" }),
      })
        .then(async (res) => {
          const d = (await res.json().catch(() => ({}))) as { skipped?: boolean };
          if (res.ok && !d.skipped) await load();
        })
        .catch(() => undefined);
    }, { threshold: 0.25 });
    seen.observe(el);
    return () => seen.disconnect();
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

  return (
    <section ref={box} aria-labelledby="hot-reels" className="border-t border-[#eef1f4] bg-white p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="hot-reels" className="text-[22px] font-black tracking-[-0.03em] text-[#0e1016]">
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
      {saved ? null : (
        <p className="mt-1 text-xs text-[#7c818f]">
          경쟁 계정 31곳의 최근 72시간 릴스를 모아 빨리 크는 순으로 보여 줘요. 떡상 = 하루 조회 10만↑ 또는 댓글 1천↑.
        </p>
      )}
      {scanning ? (
        <ReelScan
          key={scan}
          stays={stays}
          top={top}
          live={busy || !feed ? null : items.length ? `${items.length}개 찾음` : "저장된 기록 사용"}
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
      {SHOW_META_CONNECT ? <details className="mt-3 text-sm">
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
      </details> : null}
      {note ? <p className="mt-2 text-sm text-[#a86a00]">{note}</p> : null}
      {!feed ? (
        <p className="mt-4 text-sm text-[#5c6170]">불러오는 중…</p>
      ) : saved ? (
        <SavedRanking rows={savedRows} sort={savedSort} picked={picked} busy={busy || picking} onPickStay={onPickStay} />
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
