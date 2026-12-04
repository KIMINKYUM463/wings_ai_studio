"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, Check, Loader2, MapPinned, X } from "lucide-react";
import {
  STAY_TYPES,
  formatViews,
  infoFromStay,
  loadStayMap,
  type MapStay,
} from "@/lib/travel-shorts/stay-map";
import type { TravelInfo } from "@/lib/travel-shorts/types";

/**
 * 숙소 지도 — 밤하늘 지도처럼 어두운 판 위에 지역을 금색 타일로 놓고,
 * 반응(누적 조회수)이 클수록 타일이 밝게 빛난다. 지역을 고르면 오른쪽에 숙소 순위가 뜬다.
 */

const INK = "#0c141d";
const GOLD = "#d4b26a";

/** 지역 타일 위치 (지도 모양을 본뜬 칸 배치, 단위 = 칸) */
const TILES: Array<{ id: string; x: number; y: number }> = [
  { id: "경기", x: 1, y: 0.2 },
  { id: "강원", x: 2.35, y: 0.45 },
  { id: "인천", x: 0, y: 1.05 },
  { id: "서울", x: 1.1, y: 1.25 },
  { id: "충북", x: 2.2, y: 1.9 },
  { id: "충남", x: 0.25, y: 2.35 },
  { id: "대전", x: 1.3, y: 2.6 },
  { id: "경북", x: 3.3, y: 2.25 },
  { id: "대구", x: 2.65, y: 3.3 },
  { id: "전북", x: 0.55, y: 3.55 },
  { id: "울산", x: 3.6, y: 3.6 },
  { id: "경남", x: 2.25, y: 4.45 },
  { id: "전남", x: 0.6, y: 4.8 },
  { id: "부산", x: 3.4, y: 4.9 },
  { id: "제주", x: 0.7, y: 6.3 },
];
const GRID_W = 4.6;
const GRID_H = 7.3;
const TILE_W = 0.95;
const TILE_H = 0.82;

type Sort = "views" | "latest" | "comments";

export function StayAtlas({
  info,
  onPick,
}: {
  info: TravelInfo;
  onPick: (next: Partial<TravelInfo>) => void;
}) {
  const [open, setOpen] = useState(false);
  const [stays, setStays] = useState<MapStay[] | null>(null);
  const [province, setProvince] = useState<string>("전체");
  const [type, setType] = useState<string>("전체");
  const [sort, setSort] = useState<Sort>("views");
  const [picked, setPicked] = useState<string>("");

  useEffect(() => {
    if (open && !stays) void loadStayMap().then(setStays);
  }, [open, stays]);

  const byType = useMemo(
    () => (stays ?? []).filter((s) => type === "전체" || s.type === type),
    [stays, type],
  );

  // 지역별 숙소 수·누적 조회수 (타일 밝기)
  const regionStats = useMemo(() => {
    const m = new Map<string, { count: number; views: number }>();
    for (const s of byType) {
      const cur = m.get(s.province) ?? { count: 0, views: 0 };
      m.set(s.province, { count: cur.count + 1, views: cur.views + s.views });
    }
    return m;
  }, [byType]);
  const maxViews = Math.max(1, ...[...regionStats.values()].map((r) => r.views));
  const glow = (views: number) => (views > 0 ? Math.log10(views) / Math.log10(maxViews) : 0);

  const list = useMemo(() => {
    const rows = byType.filter((s) => province === "전체" || s.province === province);
    const key: Record<Sort, (s: MapStay) => number | string> = {
      views: (s) => s.views,
      comments: (s) => s.comments,
      latest: (s) => s.latest,
    };
    return [...rows].sort((a, b) => (key[sort](b) > key[sort](a) ? 1 : -1)).slice(0, 40);
  }, [byType, province, sort]);

  const pick = (s: MapStay) => {
    onPick(infoFromStay(s, info));
    setPicked(s.name);
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="group mb-6 flex w-full items-center gap-4 rounded-2xl px-5 py-4 text-left ring-1 ring-[#d4b26a]/25 transition hover:ring-[#d4b26a]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4b26a]"
        style={{ background: `radial-gradient(120% 140% at 0% 0%, #1b2836 0%, ${INK} 60%)` }}
      >
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-[#d4b26a]/40 text-[#d4b26a]">
          <MapPinned className="h-5 w-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-bold text-[#f4ead6]">숙소 지도에서 고르기</span>
          <span className="mt-0.5 block text-[13px] text-[#9fb0c2]">
            다른 채널 릴스에서 반응이 터진 숙소 461곳 · 지역을 누르면 순위가 나와요
          </span>
        </span>
        <span className="hidden shrink-0 rounded-full border border-[#d4b26a]/50 px-3.5 py-1.5 text-[13px] font-semibold text-[#d4b26a] transition group-hover:bg-[#d4b26a] group-hover:text-[#0c141d] sm:block">
          지도 열기
        </span>
      </button>
    );
  }

  return (
    <section
      aria-label="숙소 지도"
      className="mb-8 overflow-hidden rounded-[22px] text-[#e8eef5] ring-1 ring-[#d4b26a]/25"
      style={{ background: `radial-gradient(120% 90% at 0% 0%, #1b2836 0%, ${INK} 55%, #091018 100%)` }}
    >
      {/* 머리 */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-white/[0.06] px-5 pb-4 pt-5 sm:px-7">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.22em] text-[#d4b26a]">STAY ATLAS</p>
          <h3 className="mt-1 font-serif text-[22px] font-semibold tracking-[-0.01em] text-[#f4ead6]">
            반응이 터진 숙소 지도
          </h3>
          <p className="mt-1 text-[13px] text-[#8ea0b4]">
            다른 채널 릴스의 실제 기록이에요. 고르면 숙소명·지역·반응 기록이 아래 칸에 채워져요.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="숙소 지도 닫기"
          className="grid h-9 w-9 place-items-center rounded-full border border-white/10 text-[#8ea0b4] transition hover:border-white/30 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4b26a]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* 숙소 종류 */}
      <div className="flex gap-1.5 overflow-x-auto px-5 pt-4 sm:px-7" role="radiogroup" aria-label="숙소 종류">
        {["전체", ...STAY_TYPES].map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={type === t}
            onClick={() => setType(t)}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-[13px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4b26a] ${
              type === t
                ? "bg-[#d4b26a] font-semibold text-[#0c141d]"
                : "border border-white/10 text-[#aebccb] hover:border-[#d4b26a]/50 hover:text-[#f4ead6]"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {!stays ? (
        <div className="flex items-center gap-2 px-7 py-16 text-sm text-[#8ea0b4]">
          <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" /> 지도를 펼치는 중...
        </div>
      ) : (
        <div className="grid gap-6 p-5 sm:p-7 md:grid-cols-[minmax(240px,320px)_1fr]">
          {/* 지도 */}
          <div>
            <div className="relative w-full" style={{ aspectRatio: `${GRID_W} / ${GRID_H}` }}>
              {/* 별빛 점 격자 */}
              <div
                aria-hidden
                className="absolute inset-0 opacity-40"
                style={{
                  backgroundImage: "radial-gradient(rgba(212,178,106,0.35) 1px, transparent 1px)",
                  backgroundSize: "14px 14px",
                  maskImage: "radial-gradient(70% 60% at 45% 45%, black, transparent)",
                }}
              />
              {TILES.map((t) => {
                const stat = regionStats.get(t.id);
                const g = glow(stat?.views ?? 0);
                const on = province === t.id;
                const empty = !stat;
                return (
                  <button
                    key={t.id}
                    type="button"
                    disabled={empty}
                    aria-pressed={on}
                    aria-label={`${t.id} ${stat?.count ?? 0}곳, 누적 조회수 ${formatViews(stat?.views ?? 0)}회`}
                    onClick={() => setProvince(on ? "전체" : t.id)}
                    className="absolute flex flex-col items-start justify-between rounded-[10px] px-2 py-1.5 text-left transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f4ead6] disabled:cursor-default motion-reduce:transition-none"
                    style={{
                      left: `${(t.x / GRID_W) * 100}%`,
                      top: `${(t.y / GRID_H) * 100}%`,
                      width: `${(TILE_W / GRID_W) * 100}%`,
                      height: `${(TILE_H / GRID_H) * 100}%`,
                      background: on
                        ? GOLD
                        : empty
                          ? "rgba(255,255,255,0.02)"
                          : `rgba(212,178,106,${0.06 + 0.32 * g})`,
                      border: `1px solid ${on ? GOLD : `rgba(212,178,106,${empty ? 0.08 : 0.2 + 0.5 * g})`}`,
                      boxShadow: on
                        ? "0 0 0 1px rgba(244,234,214,0.4), 0 10px 30px -8px rgba(212,178,106,0.7)"
                        : g > 0.85
                          ? "0 0 22px -6px rgba(212,178,106,0.6)"
                          : "none",
                      color: on ? INK : empty ? "#4b5a6a" : "#f4ead6",
                    }}
                  >
                    <span className="text-[12px] font-bold leading-none">{t.id}</span>
                    <span className={`text-[10px] leading-none ${on ? "text-[#0c141d]/70" : "text-[#d4b26a]"}`}>
                      {stat ? `${stat.count}곳` : "-"}
                    </span>
                  </button>
                );
              })}
            </div>
            {/* 지도 밖 지역 */}
            <div className="mt-4 flex flex-wrap gap-1.5">
              {["전체", "해외", "기타"].map((p) => {
                const count = p === "전체" ? byType.length : regionStats.get(p)?.count ?? 0;
                const on = province === p;
                return (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setProvince(p)}
                    className={`rounded-full px-3 py-1 text-[12px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4b26a] ${
                      on ? "bg-[#f4ead6] font-semibold text-[#0c141d]" : "border border-white/10 text-[#aebccb] hover:text-[#f4ead6]"
                    }`}
                  >
                    {p} <span className="opacity-60">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 순위 */}
          <div className="min-w-0">
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="text-[13px] text-[#8ea0b4]">
                <span className="font-serif text-[18px] font-semibold text-[#f4ead6]">{province}</span>
                <span className="ml-2">{list.length}곳</span>
              </p>
              <label className="flex items-center gap-2 text-[12px] text-[#8ea0b4]">
                정렬
                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value as Sort)}
                  className="rounded-lg border border-white/10 bg-[#0c141d] px-2 py-1 text-[12px] text-[#f4ead6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4b26a]"
                >
                  <option value="views">누적 조회수</option>
                  <option value="comments">댓글 수</option>
                  <option value="latest">최근 올라온 순</option>
                </select>
              </label>
            </div>
            <ol className="max-h-[520px] space-y-2 overflow-y-auto pr-1 [scrollbar-color:#2a3a4b_transparent]">
              {list.map((s, i) => {
                const done = picked === s.name;
                return (
                  <li
                    key={`${s.name}-${s.region}`}
                    className={`group grid grid-cols-[2.2rem_1fr_auto] items-center gap-3 rounded-2xl border px-3 py-3 transition ${
                      done ? "border-[#d4b26a]/70 bg-[#d4b26a]/10" : "border-white/[0.06] bg-white/[0.025] hover:border-[#d4b26a]/35"
                    }`}
                  >
                    <span className="text-center font-serif text-[20px] font-semibold italic text-[#d4b26a]">
                      {i + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-bold text-[#f4ead6]">{s.name}</p>
                      <p className="mt-0.5 truncate text-[12px] text-[#8ea0b4]">
                        {s.region} · {s.type}
                      </p>
                      <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-[#c9d4df]">
                        <span>
                          조회 <b className="font-semibold text-[#f4ead6]">{formatViews(s.views)}</b>
                        </span>
                        <span>릴스 {s.reels}개</span>
                        <span>댓글 {formatViews(s.comments)}</span>
                        <span className="text-[#6f8296]">{s.latest}</span>
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => pick(s)}
                        className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[12px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f4ead6] ${
                          done ? "bg-[#d4b26a] text-[#0c141d]" : "border border-[#d4b26a]/50 text-[#d4b26a] hover:bg-[#d4b26a] hover:text-[#0c141d]"
                        }`}
                      >
                        {done ? <Check className="h-3.5 w-3.5" /> : null}
                        {done ? "채웠어요" : "이 숙소로"}
                      </button>
                      {s.topReel?.url ? (
                        <a
                          href={s.topReel.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 text-[11px] text-[#8ea0b4] underline-offset-2 hover:text-[#f4ead6] hover:underline"
                        >
                          대표 릴스 <ArrowUpRight className="h-3 w-3" />
                        </a>
                      ) : null}
                    </div>
                  </li>
                );
              })}
              {list.length === 0 ? (
                <li className="py-10 text-center text-[13px] text-[#6f8296]">이 조건에 맞는 숙소가 없어요.</li>
              ) : null}
            </ol>
            {picked ? (
              <p className="mt-3 text-[12px] text-[#c9d4df]" role="status">
                「{picked}」로 칸을 채웠어요. 사진은 쿠팡 트래블 링크로 불러오거나 직접 올려 주세요.
              </p>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}
