"use client";

/** 오늘 터진 여행 릴스 (maystudio 「오늘 터진 릴스」): 게시 72시간 안의 릴스를 시간당 조회 순으로 */

import { useEffect, useState } from "react";
import { ArrowUpRight, Loader2, RefreshCw } from "lucide-react";
import { formatViews } from "@/lib/travel-shorts/stay-map";
import { hotTier, type HotFeed, type HotItem } from "@/lib/travel-shorts/reels";
import { chipClass } from "./travel-ui";

type Feed = HotFeed & { from?: string; skipped?: boolean };
type SortKey = "ph" | "d24" | "x" | "cm";

const SORTS: Array<{ id: SortKey; label: string }> = [
  { id: "ph", label: "시간당 조회" },
  { id: "d24", label: "24시간 증가" },
  { id: "x", label: "계정 평소 대비" },
  { id: "cm", label: "댓글" },
];

const TIER: Record<string, { label: string; className: string }> = {
  boom: { label: "떡상", className: "bg-[#fde8e8] text-[#b42318]" },
  pop: { label: "인기", className: "bg-[#e6f4f5] text-[#0a7c86]" },
  wait: { label: "추이 대기", className: "bg-[#f1f2f5] text-[#5c6170]" },
};

const age = (h: number) => (h < 1 ? "방금" : h < 24 ? `${Math.round(h)}시간 전` : `${Math.round(h / 24)}일 전`);

export function HotReels({ onPickStay }: { onPickStay?: (name: string) => void }) {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [sort, setSort] = useState<SortKey>("ph");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [meta, setMeta] = useState<{ username: string } | null>(null);
  const [token, setToken] = useState("");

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
      if (!res.ok) setNote(s.error ?? "모으지 못했어요.");
      else if (s.skipped) setNote("최근에 이미 모았어요. 3시간마다 새로 모을 수 있어요.");
      else if (s.lastError) setNote(s.lastError);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const items = [...(feed?.items ?? [])].sort((a, b) => (b[sort] ?? -1) - (a[sort] ?? -1)).slice(0, 30);

  return (
    <section aria-labelledby="hot-reels" className="mt-6 rounded-2xl border border-[#e3e6ec] bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="hot-reels" className="text-[15px] font-bold text-[#0e1016]">
          오늘 터진 여행 릴스
          {feed?.at ? <span className="ml-2 text-xs font-normal text-[#7c818f]">{new Date(feed.at).toLocaleString("ko-KR")} 기준</span> : null}
        </h3>
        <button
          type="button"
          onClick={() => void collect()}
          disabled={busy}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0a7c86] disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <RefreshCw className="h-4 w-4" />}
          새로 모으기
        </button>
      </div>
      <p className="mt-1 text-xs text-[#7c818f]">
        경쟁 계정 31곳의 최근 72시간 릴스를 모아 빨리 크는 순으로 보여 줘요. 떡상 = 하루 조회 10만↑ 또는 댓글 1천↑.
      </p>
      <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="정렬">
        {SORTS.map((s) => (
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
    </section>
  );
}
