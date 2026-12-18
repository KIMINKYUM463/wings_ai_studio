"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

/**
 * 가로로 넘치는 탭 줄. 가려진 탭이 있으면 양옆에 화살표가 생기고,
 * 마우스 휠로도 좌우로 움직이며, 고른 탭은 보이는 곳으로 당겨진다.
 */
export function ScrollTabs({ label, active, children }: { label: string; active: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ left: false, right: false });
  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setEdge({ left: el.scrollLeft > 2, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 2 });
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    // 세로 휠을 가로 이동으로 (가로로 더 갈 데가 있을 때만 페이지 스크롤을 막는다)
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 0) return;
      const next = Math.max(0, Math.min(max, el.scrollLeft + e.deltaY));
      if (next === el.scrollLeft) return;
      e.preventDefault();
      el.scrollLeft = next;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      ro.disconnect();
      el.removeEventListener("wheel", onWheel);
    };
  }, [measure]);

  useEffect(() => {
    // 페이지는 그대로 두고 탭 줄만 옆으로 움직인다
    const el = ref.current;
    const tab = el?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!el || !tab) return;
    const pad = 44;
    if (tab.offsetLeft - pad < el.scrollLeft) el.scrollTo({ left: tab.offsetLeft - pad, behavior: "smooth" });
    else if (tab.offsetLeft + tab.offsetWidth + pad > el.scrollLeft + el.clientWidth)
      el.scrollTo({ left: tab.offsetLeft + tab.offsetWidth + pad - el.clientWidth, behavior: "smooth" });
  }, [active]);

  const move = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.7, behavior: "smooth" });
  const arrow =
    "absolute top-1/2 z-10 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full border border-[#e3e6ec] bg-white text-[#0e1016] shadow-sm hover:border-[#0a7c86] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25";

  return (
    <div className="relative shrink-0 border-b border-[#e3e6ec]">
      {edge.left ? (
        <>
          <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 z-[5] w-12 bg-gradient-to-r from-white to-transparent" />
          <button type="button" aria-label="앞 탭 보기" onClick={() => move(-1)} className={`${arrow} left-1.5`}>
            <ChevronLeft className="h-4 w-4" />
          </button>
        </>
      ) : null}
      <div
        ref={ref}
        onScroll={measure}
        className="flex gap-1.5 overflow-x-auto scroll-px-10 px-4 py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        role="tablist"
        aria-label={label}
      >
        {children}
      </div>
      {edge.right ? (
        <>
          <span aria-hidden className="pointer-events-none absolute inset-y-0 right-0 z-[5] w-12 bg-gradient-to-l from-white to-transparent" />
          <button type="button" aria-label="다음 탭 보기" onClick={() => move(1)} className={`${arrow} right-1.5`}>
            <ChevronRight className="h-4 w-4" />
          </button>
        </>
      ) : null}
    </div>
  );
}
