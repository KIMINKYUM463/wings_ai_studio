"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, Check, ChevronDown, Loader2, MapPinned, Maximize2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  STAY_TYPES,
  formatViews,
  loadKoreaGeo,
  loadStayMap,
  type KoreaGeo,
  type MapStay,
} from "@/lib/travel-shorts/stay-map";
import { StayAtlas3D } from "./StayAtlas3D";
import { HotReels } from "./HotReels";

/**
 * 숙소 지도 — 실제 시도 경계 지도 위에 반응(누적 조회수)이 큰 지역일수록 진한 청록으로 칠하고,
 * 숙소 수만큼 커지는 원을 띄운다. 지역을 고르면 오른쪽에 숙소 순위가 뜬다.
 */

const TEAL = "#0a7c86";
type Sort = "views" | "comments" | "latest";

export function StayAtlas({
  open,
  onToggle,
  picked,
  busy,
  onPick,
}: {
  open: boolean;
  onToggle: () => void;
  /** 지금 고른 숙소 이름 */
  picked: string;
  /** 숙소 정보를 가져오는 중 */
  busy: boolean;
  onPick: (stay: MapStay) => void;
}) {
  const [stays, setStays] = useState<MapStay[] | null>(null);
  const [geo, setGeo] = useState<KoreaGeo | null>(null);
  const [province, setProvince] = useState("전체");
  const [hover, setHover] = useState("");
  const [type, setType] = useState("전체");
  const [sort, setSort] = useState<Sort>("views");
  // 입체 지도 (WebGL 안 되는 기기는 2D 지도로)
  const [use3d, setUse3d] = useState(true);
  const [bigMap, setBigMap] = useState(false);
  // 3D 지도에서 점을 누른 숙소 (순위에서 강조·스크롤)
  const [focusStay, setFocusStay] = useState("");
  useEffect(() => {
    if (!focusStay) return;
    document.querySelector(`[data-stay="${CSS.escape(focusStay)}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [focusStay, province]);

  useEffect(() => {
    if (!open || stays) return;
    void Promise.all([loadStayMap(), loadKoreaGeo()]).then(([s, g]) => {
      setStays(s);
      setGeo(g);
      // 묶어 둔 사본을 먼저 보여 주고, 오늘 지도(있으면)로 바꿈 — 좌표와 쿠팡 주소는 이름으로 이어 붙임
      void fetch("/api/shotform/travel-shorts/reels?view=stays")
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { stays?: MapStay[] | null } | null) => {
          if (!d?.stays?.length) return;
          const known = new Map(s.map((x) => [x.name, x]));
          setStays(d.stays.map((x) => ({ ...x, g: x.g ?? known.get(x.name)?.g, coupangUrl: x.coupangUrl ?? known.get(x.name)?.coupangUrl })));
        })
        .catch(() => undefined);
    });
  }, [open, stays]);

  const byType = useMemo(
    () => (stays ?? []).filter((s) => type === "전체" || s.type === type),
    [stays, type],
  );

  const stats = useMemo(() => {
    const m = new Map<string, { count: number; views: number }>();
    for (const s of byType) {
      const cur = m.get(s.province) ?? { count: 0, views: 0 };
      m.set(s.province, { count: cur.count + 1, views: cur.views + s.views });
    }
    return m;
  }, [byType]);
  const maxViews = Math.max(1, ...[...stats.values()].map((r) => r.views));
  const maxCount = Math.max(1, ...[...stats.values()].map((r) => r.count));
  const heat = (v: number) => (v > 0 ? Math.log10(v) / Math.log10(maxViews) : 0);

  const list = useMemo(() => {
    const rows = byType.filter((s) => province === "전체" || s.province === province);
    const val = (s: MapStay) => (sort === "views" ? s.views : sort === "comments" ? s.comments : s.latest);
    return [...rows].sort((a, b) => (val(b) > val(a) ? 1 : val(b) < val(a) ? -1 : 0)).slice(0, 50);
  }, [byType, province, sort]);

  const select = (p: string) => setProvince((cur) => (cur === p ? "전체" : p));

  const focus = hover || (province !== "전체" ? province : "");
  const focusStat = focus ? stats.get(focus) : undefined;
  const totalViews = [...stats.values()].reduce((a, r) => a + r.views, 0);

  const focused = byType.find((s) => s.name === (focusStay || picked));
  const typeChips = (
    <div className="flex gap-1.5 overflow-x-auto px-5 pt-4" role="radiogroup" aria-label="숙소 종류">
      {["전체", ...STAY_TYPES].map((t) => (
        <button
          key={t}
          type="button"
          role="radio"
          aria-checked={type === t}
          onClick={() => setType(t)}
          className={`shrink-0 rounded-full border px-3.5 py-1.5 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a7c86]/40 ${
            type === t
              ? "border-[#0a7c86] bg-[#0a7c86] font-semibold text-white"
              : "border-[#e3e6ec] bg-white text-[#3b3f4a] hover:border-[#0a7c86]/40"
          }`}
        >
          {t}
        </button>
      ))}
    </div>
  );
  const atlas3d = (size?: string) =>
    geo ? (
      <StayAtlas3D
        geo={geo}
        stats={stats}
        province={province}
        onSelect={select}
        onHover={setHover}
        onUnsupported={() => setUse3d(false)}
        stays={byType}
        focusStay={focusStay || picked}
        size={size}
        onDot={(st) => {
          setProvince(st.province);
          setFocusStay(st.name);
        }}
      />
    ) : null;

  return (
    <section className="mb-8 overflow-hidden rounded-2xl border border-[#dfe7ea] bg-white">
      {/* 머리 — 접힌 상태에서도 보이는 한 줄 */}
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full items-center gap-3.5 bg-gradient-to-r from-[#f1f8f9] to-white px-5 py-4 text-left transition-colors hover:from-[#e8f4f5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0a7c86]/40"
      >
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#0a7c86] text-white">
          <MapPinned className="h-5 w-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-bold text-[#0e1016]">숙소 지도에서 고르기</span>
          <span className="mt-0.5 block text-[13px] text-[#5c6170]">
            릴스에서 반응이 터진 숙소 461곳. 고르면 쿠팡트래블에서 정보와 사진을 가져와요
          </span>
        </span>
        <ChevronDown
          className={`h-5 w-5 shrink-0 text-[#0a7c86] transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
          aria-hidden
        />
      </button>

      {open ? (
        !stays || !geo ? (
          <div className="flex items-center gap-2 border-t border-[#eef1f4] px-5 py-14 text-sm text-[#5c6170]">
            <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" /> 지도를 불러오는 중...
          </div>
        ) : (
          <div className="border-t border-[#eef1f4]">
            {typeChips}

            <div className="grid grid-cols-[minmax(0,1fr)] gap-5 p-3 sm:p-5 lg:grid-cols-[minmax(280px,380px)_minmax(0,1fr)]">
              {/* 지도 */}
              <div className="relative rounded-2xl bg-[radial-gradient(90%_70%_at_60%_35%,#eaf5f6_0%,#f7fbfb_60%,#ffffff_100%)] p-2">
                {use3d ? (
                  bigMap ? <div className="h-[440px] sm:h-[480px]" /> : atlas3d()
                ) : (
                <svg
                  viewBox={`0 0 ${geo.w} ${geo.h}`}
                  className="h-auto w-full"
                  role="group"
                  aria-label="지역별 숙소 지도"
                >
                  {Object.entries(geo.paths).map(([p, d]) => {
                    const st = stats.get(p);
                    const h = heat(st?.views ?? 0);
                    const on = province === p;
                    const hv = hover === p;
                    return (
                      <path
                        key={p}
                        d={d}
                        role={st ? "button" : undefined}
                        tabIndex={st ? 0 : -1}
                        aria-pressed={st ? on : undefined}
                        aria-label={st ? `${p} ${st.count}곳, 누적 조회수 ${formatViews(st.views)}회` : undefined}
                        onClick={() => st && select(p)}
                        onKeyDown={(e) => {
                          if (st && (e.key === "Enter" || e.key === " ")) {
                            e.preventDefault();
                            select(p);
                          }
                        }}
                        onMouseEnter={() => st && setHover(p)}
                        onMouseLeave={() => setHover("")}
                        fill={on ? TEAL : st ? `rgba(10,124,134,${0.1 + 0.42 * h})` : "#edf0f2"}
                        stroke={on || hv ? "#065a62" : "#ffffff"}
                        strokeWidth={on || hv ? 2 : 1.2}
                        strokeLinejoin="round"
                        className={`outline-none transition-[fill] duration-200 motion-reduce:transition-none ${st ? "cursor-pointer" : ""}`}
                      />
                    );
                  })}
                  {/* 숙소 수 원 */}
                  {Object.entries(geo.prov).map(([p, [x, y]]) => {
                    const st = stats.get(p);
                    if (!st) return null;
                    const r = 7 + 13 * Math.sqrt(st.count / maxCount);
                    const on = province === p;
                    return (
                      <g key={p} pointerEvents="none">
                        <circle cx={x} cy={y} r={r + 4} fill={on ? "#ffffff" : TEAL} opacity={on ? 0.35 : 0.12} />
                        <circle cx={x} cy={y} r={r} fill={on ? "#ffffff" : "#0b6b74"} stroke="#ffffff" strokeWidth={2} />
                        <text
                          x={x}
                          y={y + 4}
                          textAnchor="middle"
                          fontSize={r > 12 ? 12 : 10}
                          fontWeight={700}
                          fill={on ? TEAL : "#ffffff"}
                        >
                          {st.count}
                        </text>
                      </g>
                    );
                  })}
                </svg>
                )}

                {use3d ? (
                  <button
                    type="button"
                    onClick={() => setBigMap(true)}
                    className="absolute left-4 top-4 z-10 inline-flex h-10 items-center gap-1.5 rounded-xl bg-white/95 px-3 text-[13px] font-bold text-[#0e1016] shadow-[0_6px_20px_-10px_rgba(14,16,22,0.35)] hover:text-[#0a7c86] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a7c86]/40"
                  >
                    <Maximize2 className="h-4 w-4" aria-hidden />
                    크게 보기
                  </button>
                ) : null}

                {/* 지금 보고 있는 지역 */}
                <div className="pointer-events-none absolute right-4 top-4 z-10 rounded-xl bg-white/90 px-3 py-2 shadow-[0_6px_20px_-10px_rgba(14,16,22,0.35)] backdrop-blur">
                  <p className="text-[12px] text-[#5c6170]">{focus || "전국"}</p>
                  <p className="text-[15px] font-bold text-[#0e1016]">
                    {focus ? `${focusStat?.count ?? 0}곳` : `${byType.length}곳`}
                    <span className="ml-1.5 text-[12px] font-medium text-[#0a7c86]">
                      조회 {formatViews(focus ? focusStat?.views ?? 0 : totalViews)}
                    </span>
                  </p>
                </div>

                <div className="mt-1 flex flex-wrap items-center gap-1.5 px-2 pb-1">
                  {["전체", "해외", "기타"].map((p) => {
                    const count = p === "전체" ? byType.length : stats.get(p)?.count ?? 0;
                    const on = province === p;
                    return (
                      <button
                        key={p}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setProvince(p)}
                        className={`rounded-full border px-3 py-1 text-[12px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a7c86]/40 ${
                          on ? "border-[#0e1016] bg-[#0e1016] font-semibold text-white" : "border-[#e3e6ec] bg-white text-[#3b3f4a] hover:border-[#c9ced8]"
                        }`}
                      >
                        {p === "전체" ? "전국" : p} <span className="opacity-60">{count}</span>
                      </button>
                    );
                  })}
                  <span className="ml-auto flex items-center gap-1.5 text-[11px] text-[#8a909c]">
                    반응 적음
                    <span className="h-2 w-14 rounded-full bg-gradient-to-r from-[#0a7c86]/15 to-[#0a7c86]" />
                    많음
                  </span>
                </div>
              </div>

              {/* 순위 */}
              <div className="min-w-0">
                <div className="mb-3 flex items-end justify-between gap-2">
                  <div>
                    <p className="text-[12px] font-semibold text-[#0a7c86]">{type === "전체" ? "모든 숙소" : type}</p>
                    <h3 className="text-[18px] font-black tracking-[-0.02em] text-[#0e1016]">
                      {province === "전체" ? "전국" : province} 반응 순위
                    </h3>
                  </div>
                  <select
                    value={sort}
                    onChange={(e) => setSort(e.target.value as Sort)}
                    aria-label="정렬"
                    className="h-9 rounded-lg border border-[#e3e6ec] bg-white px-2.5 text-[13px] text-[#0e1016] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a7c86]/40"
                  >
                    <option value="views">누적 조회수순</option>
                    <option value="comments">댓글 많은 순</option>
                    <option value="latest">최근 올라온 순</option>
                  </select>
                </div>

                <ol className="max-h-[560px] divide-y divide-[#eef1f4] overflow-y-auto rounded-xl border border-[#eef1f4]">
                  {list.map((s, i) => {
                    const done = picked === s.name;
                    return (
                      <li
                        key={`${s.name}-${s.region}`}
                        data-stay={s.name}
                        className={`grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-3 px-3.5 py-3 transition-colors ${done ? "bg-[#eef7f8]" : focusStay === s.name ? "bg-[#fff6e6] ring-1 ring-inset ring-[#ffa62b]/60" : "hover:bg-[#f8fafb]"}`}
                      >
                        <span
                          className={`text-center text-[17px] font-black tabular-nums ${i < 3 ? "text-[#0a7c86]" : "text-[#b4bac5]"}`}
                        >
                          {i + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-[14px] font-bold text-[#0e1016]">{s.name}</p>
                          <p className="mt-0.5 truncate text-[12px] text-[#7a808c]">
                            {s.region} · {s.type}
                          </p>
                          <p className="mt-1 flex flex-wrap gap-x-3 text-[12px] tabular-nums text-[#5c6170]">
                            <span>
                              조회 <b className="font-bold text-[#0e1016]">{formatViews(s.views)}</b>
                            </span>
                            <span>릴스 {s.reels}</span>
                            <span>댓글 {formatViews(s.comments)}</span>
                          </p>
                        </div>
                        <div className="flex flex-col items-end gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onPick(s)}
                            className={`inline-flex h-10 items-center gap-1 rounded-lg px-3 sm:h-8 text-[12px] font-bold transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a7c86]/40 ${
                              done ? "bg-[#0a7c86] text-white" : "border border-[#0a7c86]/35 text-[#0a7c86] hover:bg-[#0a7c86] hover:text-white"
                            }`}
                          >
                            {done ? <Check className="h-3.5 w-3.5" aria-hidden /> : null}
                            {done ? "골랐어요" : "이 숙소로"}
                          </button>
                          {s.topReel?.url ? (
                            <a
                              href={s.topReel.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-0.5 text-[11px] text-[#8a909c] hover:text-[#0e1016] hover:underline"
                            >
                              대표 릴스 <ArrowUpRight className="h-3 w-3" aria-hidden />
                            </a>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                  {list.length === 0 ? (
                    <li className="px-4 py-10 text-center text-[13px] text-[#8a909c]">이 조건에 맞는 숙소가 없어요.</li>
                  ) : null}
                </ol>
              </div>
            </div>
            <Dialog open={bigMap && use3d} onOpenChange={setBigMap}>
              <DialogContent className="light-keep flex h-[92dvh] w-[96vw] max-w-[1400px] flex-col gap-0 overflow-hidden rounded-[24px] border-0 bg-white p-0 text-[#0e1016] sm:max-w-[1400px]">
                <DialogHeader className="shrink-0 px-5 pb-0 pt-5 text-left">
                  <DialogTitle className="text-[22px] font-black tracking-[-0.03em]">
                    {province === "전체" ? "전국" : province} 숙소 지도
                  </DialogTitle>
                  <DialogDescription className="text-[14px] text-[#5c6170]">
                    지역을 누르면 다가가고, 아이콘을 누르면 숙소를 고를 수 있어요.
                  </DialogDescription>
                </DialogHeader>
                {typeChips}
                <div className="relative min-h-0 flex-1 bg-[radial-gradient(90%_70%_at_60%_35%,#eaf5f6_0%,#f7fbfb_60%,#ffffff_100%)] p-2">
                  {atlas3d("h-[calc(92dvh-160px)]")}
                  {province !== "전체" ? (
                    <button
                      type="button"
                      onClick={() => {
                        setProvince("전체");
                        setFocusStay("");
                      }}
                      className="absolute left-5 top-4 h-11 rounded-full bg-[#0e1016] px-5 text-[14px] font-bold text-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/40"
                    >
                      전국 보기
                    </button>
                  ) : null}
                  {focused ? (
                    <div className="absolute inset-x-4 bottom-4 flex flex-wrap items-center justify-between gap-4 rounded-[20px] bg-white p-5 shadow-[0_24px_60px_-20px_rgba(6,38,47,0.5)] sm:inset-x-auto sm:left-1/2 sm:min-w-[480px] sm:-translate-x-1/2">
                      <div className="min-w-0">
                        <p className="text-[19px] font-black tracking-[-0.02em]">{focused.name}</p>
                        <p className="mt-1 text-[14px] text-[#5c6170]">
                          {focused.region}, 조회 <b className="text-[#0e1016]">{formatViews(focused.views)}</b>, 댓글 {formatViews(focused.comments)}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setBigMap(false);
                          onPick(focused);
                        }}
                        className="h-12 rounded-xl bg-[#0a7c86] px-6 text-[16px] font-bold text-white hover:bg-[#086871] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25"
                      >
                        이 숙소로
                      </button>
                    </div>
                  ) : null}
                </div>
              </DialogContent>
            </Dialog>
            <HotReels
              stays={stays ?? undefined}
              picked={picked}
              busy={busy}
              onPickStay={(name) => {
                const s = stays?.find((x) => x.name === name);
                if (s) onPick(s);
              }}
            />
          </div>
        )
      ) : null}
    </section>
  );
}
