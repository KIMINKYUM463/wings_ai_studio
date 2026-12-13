"use client";

/** 릴스 기록을 분석하는 동안의 화면. 나오는 숙소·조회수·개수는 모두 저장된 실제 기록 */

import { useEffect, useMemo, useState } from "react";
import { Check, Loader2, Play } from "lucide-react";
import { formatViews, type MapStay } from "@/lib/travel-shorts/stay-map";

const SCAN_MS = 6000;

const CARD_TONES = ["from-[#0a7c86] to-[#123c4a]", "from-[#ff8a5b] to-[#8c2f3f]", "from-[#3c5bd6] to-[#1b2350]", "from-[#e0a43a] to-[#6b3d1c]", "from-[#3f9d6b] to-[#17382c]", "from-[#b0558f] to-[#3d1c47]"];

const CSS = `
@keyframes reel-up { to { transform: translateY(-50%) } }
@keyframes reel-down { from { transform: translateY(-50%) } to { transform: translateY(0) } }
@keyframes reel-beam { 0% { top: -12% } 100% { top: 100% } }
@keyframes reel-rank { 0% { opacity: 0; transform: translateY(26px) scale(.92) } 100% { opacity: 1; transform: none } }
@media (prefers-reduced-motion: reduce) { .reel-move { animation: none !important } }
`;

const ease = (k: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, k)), 3);

function ReelCard({ stay, tone }: { stay: MapStay; tone: string }) {
  return (
    <div className={`mb-2.5 flex aspect-[9/14] w-full flex-col justify-between rounded-xl bg-gradient-to-br p-2.5 ${tone}`}>
      <Play className="h-4 w-4 fill-white/80 text-white/80" />
      <div>
        <p className="line-clamp-2 text-[12px] font-semibold leading-tight text-white/90">{stay.name}</p>
        <p className="mt-1 text-[15px] font-black tabular-nums text-white">{formatViews(stay.topReel.views)}</p>
      </div>
    </div>
  );
}

export function ReelScan({
  stays,
  top,
  live,
  onDone,
}: {
  stays: MapStay[];
  /** 한 편 조회수가 높은 순 */
  top: MapStay[];
  /** 인스타에서 새 릴스를 확인한 결과. null = 아직 확인 중 */
  live: string | null;
  onDone: () => void;
}) {
  const [ms, setMs] = useState(0);
  useEffect(() => {
    const speed = matchMedia("(prefers-reduced-motion: reduce)").matches ? 8 : 1;
    const t0 = Date.now();
    const id = setInterval(() => setMs((Date.now() - t0) * speed), 50);
    return () => clearInterval(id);
  }, []);

  const done = ms >= SCAN_MS && live !== null;
  useEffect(() => {
    if (done) onDone();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);

  const total = useMemo(
    () => stays.reduce((a, s) => ({ reels: a.reels + s.reels, views: a.views + s.views, comments: a.comments + s.comments }), { reels: 0, views: 0, comments: 0 }),
    [stays],
  );
  const k = ms / SCAN_MS;
  const count = (n: number, from: number, to: number) => Math.round(n * ease((k - from) / (to - from)));
  const steps = [
    { label: "릴스 기록 불러오기", end: 0.28, value: `${total.reels.toLocaleString("ko-KR")}개` },
    { label: "조회수·댓글 합치기", end: 0.5, value: `댓글 ${formatViews(total.comments)}개` },
    { label: "같은 숙소끼리 묶기", end: 0.68, value: `${stays.length}곳` },
    { label: "크게 터진 순서로 줄 세우기", end: 1, value: "완료" },
  ];
  const now = steps.findIndex((s) => k < s.end);
  const ranked = [2, 1, 0].filter((_, i) => k > 0.68 + i * 0.1);
  const columns = [0, 1, 2, 3].map((c) => top.slice(0, 24).filter((_, i) => i % 4 === c));

  return (
    <div className="dark mt-3 overflow-hidden rounded-2xl bg-[#0b1418] text-white">
      <style>{CSS}</style>
      <div className="grid md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="relative h-[300px] overflow-hidden md:h-[400px]" aria-hidden>
          <div className={`grid h-full grid-cols-4 gap-2.5 px-3 transition-[opacity,filter] duration-500 ${ranked.length ? "opacity-25 blur-[3px]" : "opacity-95"}`}>
            {columns.map((col, c) => (
              <div
                key={c}
                className="reel-move will-change-transform"
                style={{ height: "max-content", animation: `${c % 2 ? "reel-down" : "reel-up"} ${9 + c * 1.5}s linear infinite` }}
              >
                {[...col, ...col].map((s, i) => (
                  <ReelCard key={i} stay={s} tone={CARD_TONES[(i + c * 2) % CARD_TONES.length]!} />
                ))}
              </div>
            ))}
          </div>
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,#0b1418,transparent_22%,transparent_78%,#0b1418)]" />
          {ranked.length ? (
            <div className="absolute inset-0 flex flex-col-reverse justify-center gap-2.5 px-5 md:px-8">
              {ranked.map((r) => {
                const s = top[r];
                return s ? (
                  <div
                    key={r}
                    className={`reel-move flex items-center gap-3 rounded-2xl px-4 ${r === 0 ? "bg-[#ffe14d] py-4 text-[#0b1418]" : "bg-white/[0.13] py-3 text-white"}`}
                    style={{ animation: "reel-rank .45s cubic-bezier(.2,1.2,.3,1) both" }}
                  >
                    <span className={`font-black tabular-nums ${r === 0 ? "text-3xl" : "text-xl"}`}>{r + 1}</span>
                    <span className="min-w-0 flex-1 truncate text-[15px] font-bold">{s.name}</span>
                    <span className={`shrink-0 font-black tabular-nums ${r === 0 ? "text-2xl" : "text-lg"}`}>{formatViews(s.topReel.views)}</span>
                  </div>
                ) : null;
              })}
            </div>
          ) : (
            <div
              className="reel-move pointer-events-none absolute inset-x-0 h-20 border-b-2 border-[#5fe6dc] bg-gradient-to-b from-transparent to-[#5fe6dc]/30"
              style={{ animation: "reel-beam 1.5s ease-in-out infinite alternate" }}
            />
          )}
        </div>

        <div className="flex flex-col justify-center p-5 md:p-7">
          <p className="text-[14px] text-white/70">여행 릴스 누적 조회수</p>
          <p className="text-[44px] font-black leading-none tracking-[-0.03em] tabular-nums md:text-[54px]" aria-hidden>
            {formatViews(count(total.views, 0.02, 0.6))}
          </p>
          <p className="mt-2 text-[15px] tabular-nums text-[#5fe6dc]" aria-hidden>
            릴스 {count(total.reels, 0, 0.28).toLocaleString("ko-KR")}개 분석
          </p>
          <ul className="mt-5 space-y-2.5" aria-hidden>
            {steps.map((s, i) => {
              const ok = k >= s.end;
              return (
                <li key={s.label} className={`flex items-center gap-2.5 text-[15px] ${ok || i === now ? "text-white" : "text-white/40"}`}>
                  {ok ? <Check className="h-4 w-4 text-[#5fe6dc]" /> : i === now ? <Loader2 className="h-4 w-4 animate-spin text-[#5fe6dc] motion-reduce:animate-none" /> : <span className="h-4 w-4" />}
                  <span className="flex-1">{s.label}</span>
                  {ok ? <span className="text-[13px] tabular-nums text-white/70">{s.value}</span> : null}
                </li>
              );
            })}
            <li className="flex items-center gap-2.5 text-[15px]">
              {live === null ? <Loader2 className="h-4 w-4 animate-spin text-[#5fe6dc] motion-reduce:animate-none" /> : <Check className="h-4 w-4 text-[#5fe6dc]" />}
              <span className="flex-1">인스타 새 릴스 확인</span>
              {live ? <span className="text-[13px] text-white/70">{live}</span> : null}
            </li>
          </ul>
          <p className="sr-only" role="status">릴스 기록을 분석하고 있어요.</p>
          <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-white/15" aria-hidden>
            <div className="h-full rounded-full bg-[#5fe6dc]" style={{ width: `${Math.min(100, k * 100)}%` }} />
          </div>
        </div>
      </div>
    </div>
  );
}
