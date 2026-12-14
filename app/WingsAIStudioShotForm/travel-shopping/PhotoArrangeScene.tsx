"use client";

/**
 * AI 가 사진을 고르고 배치하는 장면 (사진은 모두 가져온 실제 사진).
 * look: 원통으로 돌며 한 장씩 앞으로 나와 스캔 → order: 빠진 사진은 날아가고 고른 사진만 부채꼴로 자리 바꿈
 * → number: 번호·역할이 하나씩 켜짐 → play: 휴대폰 속으로 들어가 차례로 재생
 */

import { useEffect, useRef, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { photoToSmallDataUrl } from "@/lib/travel-shorts/render";
import { TRAVEL_PHOTO_ROLES, type TravelPhoto } from "@/lib/travel-shorts/types";

export type ArrangeState = {
  all: TravelPhoto[];
  /** AI 가 고른 사진 (아직이면 null) */
  picked: TravelPhoto[] | null;
  /** 순서까지 정해졌는지 */
  done: boolean;
};

const NUMBER_MS = 170;
const CUT_MS = 330;
const SETTLE_MS = 900;
const numberTime = (n: number) => SETTLE_MS + n * NUMBER_MS + 700;
/** 배치가 끝난 뒤 마무리 장면 길이 */
export const arrangeFinaleMs = (n: number) => numberTime(n) + 700 + n * CUT_MS + 500;

const ROLE_LABEL = new Map(TRAVEL_PHOTO_ROLES.map((r) => [r.id, r.label]));
const DUST = Array.from({ length: 34 }, (_, i) => ({ left: (i * 37) % 100, top: (i * 61) % 100, size: 2 + (i % 3), delay: (i % 11) * -0.7, time: 5 + (i % 5) }));

const CSS = `
@keyframes pa-dust { 0% { transform: translateY(30px); opacity: 0 } 30%, 70% { opacity: .8 } 100% { transform: translateY(-90px); opacity: 0 } }
@keyframes pa-spin { to { transform: translate(-50%, -50%) rotateX(76deg) rotate(360deg) } }
@keyframes pa-scan { 0% { top: -6% } 100% { top: 100% } }
@keyframes pa-burst { from { transform: translate(-50%, -50%) scale(.1); opacity: .9 } to { transform: translate(-50%, -50%) scale(3.4); opacity: 0 } }
@keyframes pa-pop { 0% { transform: translateX(-50%) scale(0) } 65% { transform: translateX(-50%) scale(1.18) } 100% { transform: translateX(-50%) scale(1) } }
@media (prefers-reduced-motion: reduce) { .pa-move { animation: none !important; display: none } }
`;

type Pose = { x: number; y: number; z: number; ry: number; rz: number; w: number; h: number; o: number; dim: number };

export function PhotoArrangeScene({ all, picked, done }: ArrangeState) {
  const stage = useRef<HTMLDivElement>(null);
  const tiles = useRef<Array<HTMLDivElement | null>>([]);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [scanning, setScanning] = useState(-1);
  /** 번호가 켜진 장수 */
  const [numbered, setNumbered] = useState(0);
  const [playing, setPlaying] = useState(false);
  const live = useRef({ picked, done, scanning, numbered, playing, order: [] as string[], cut: 0 });
  Object.assign(live.current, { picked, done, scanning, numbered, playing });

  // 큰 원본을 그대로 돌리면 무거워서 작은 그림으로
  useEffect(() => {
    let gone = false;
    for (const p of all)
      void photoToSmallDataUrl(p.blob, 480, 0.8)
        .then((url) => !gone && setThumbs((t) => ({ ...t, [p.id]: url })))
        .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [all]);

  // 한 장씩 앞으로 불러내 살펴봄
  useEffect(() => {
    if (picked) return setScanning(-1);
    let i = -1;
    const id = setInterval(() => {
      i = (i + Math.max(1, Math.round(all.length * 0.38))) % all.length;
      setScanning(i);
    }, 1050);
    return () => clearInterval(id);
  }, [picked, all.length]);

  // 고른 사진끼리 자리 바꾸기
  useEffect(() => {
    live.current.order = picked?.map((p) => p.id) ?? [];
    if (!picked || done || picked.length < 2) return;
    const id = setInterval(() => {
      const next = [...live.current.order];
      const a = Math.floor(Math.random() * next.length);
      const b = (a + 1 + Math.floor(Math.random() * (next.length - 1))) % next.length;
      [next[a], next[b]] = [next[b]!, next[a]!];
      live.current.order = next;
    }, 620);
    return () => clearInterval(id);
  }, [picked, done]);

  // 마무리: 번호 → 휴대폰에서 재생
  useEffect(() => {
    if (!done || !picked) return;
    const ids = picked.map((_, i) => setTimeout(() => setNumbered(i + 1), SETTLE_MS + i * NUMBER_MS));
    ids.push(setTimeout(() => setPlaying(true), numberTime(picked.length)));
    picked.forEach((_, i) => ids.push(setTimeout(() => (live.current.cut = i), numberTime(picked.length) + 700 + i * CUT_MS)));
    return () => ids.forEach(clearTimeout);
  }, [done, picked]);

  // 모든 장면을 같은 사진 조각이 이어서 움직임
  useEffect(() => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const poses: Pose[] = all.map((_, i) => ({ x: Math.cos(i) * 900, y: Math.sin(i * 2) * 500, z: -1400, ry: 0, rz: i % 2 ? 100 : -100, w: 120, h: 84, o: 0, dim: 0 }));
    let raf = 0;
    let last = performance.now();
    let spin = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const box = stage.current;
      if (!box) return;
      const dt = Math.min(0.4, (now - last) / 1000);
      last = now;
      const W = box.clientWidth;
      const H = box.clientHeight;
      const { picked: chosen, scanning: focus, order, numbered: lit, playing: inPhone, cut } = live.current;
      if (!reduce) spin += dt * 0.42;

      const rows = all.length > 24 ? 4 : all.length > 10 ? 3 : all.length > 5 ? 2 : 1;
      const perRow = Math.ceil(all.length / rows);
      const tw = Math.min(150, Math.max(64, W * 0.13));
      const th = tw * 0.7;
      const radius = Math.max(Math.min(W * 0.36, 420), (perRow * (tw + 16)) / (Math.PI * 2));
      const m = order.length;
      const narrow = W < 640;
      const line = narrow ? Math.min(4, Math.max(1, m)) : Math.max(1, m);
      const lines = Math.ceil(m / line);
      const pw = Math.min(lines > 1 ? 74 : 132, (W - 90) / line - 8);
      const ph = (pw * 16) / 9;
      const phoneH = H * 0.78;

      all.forEach((photo, i) => {
        const el = tiles.current[i];
        if (!el) return;
        const spot = order.indexOf(photo.id);
        let to: Pose;
        let speed = 5;
        if (!chosen) {
          const row = i % rows;
          const a = (Math.floor(i / rows) / perRow) * Math.PI * 2 + spin * (row % 2 ? -1 : 1) + row * 0.35;
          const depth = Math.cos(a);
          to = { x: Math.sin(a) * radius, y: (row - (rows - 1) / 2) * (th + 18), z: depth * radius - radius * 0.55, ry: (a * 180) / Math.PI, rz: 0, w: tw, h: th, o: 1, dim: depth < 0 ? 0.62 : 0.3 - depth * 0.3 };
          // 회전각은 계속 커지므로 바로 따라감
          poses[i]!.ry = to.ry;
          if (i === focus) {
            const big = Math.min(W * 0.4, 290);
            // 원통 맨 앞 사진보다 확실히 앞에 두어야 파고들지 않음
            to = { x: 0, y: 0, z: radius * 0.45 + 130, ry: 0, rz: 0, w: big, h: big * 0.7, o: 1, dim: 0 };
            poses[i]!.ry = 0;
            speed = 9;
          }
        } else if (spot < 0) {
          const a = i * 2.4;
          to = { x: Math.cos(a) * W * 1.1, y: Math.sin(a) * H * 1.2, z: 260, ry: 0, rz: (i % 2 ? 1 : -1) * 160, w: tw, h: th, o: 0, dim: 0.5 };
          speed = 2.4;
        } else if (inPhone) {
          const shown = spot <= cut;
          to = { x: 0, y: shown ? 0 : H * 0.2, z: shown ? spot * 0.6 : -300, ry: 0, rz: 0, w: (phoneH * 9) / 16, h: phoneH, o: shown ? 1 : 0, dim: 0 };
          speed = 13;
        } else {
          const col = spot % line;
          const inRow = Math.min(line, m - Math.floor(spot / line) * line);
          const off = col - (inRow - 1) / 2;
          const settled = live.current.done;
          const bounce = settled && lit === spot + 1 ? 26 : 0;
          to = {
            x: off * (pw + 10),
            y: (Math.floor(spot / line) - (lines - 1) / 2) * (ph + 46) - 12 - bounce + (settled ? 0 : Math.abs(off) * 9),
            z: bounce * 3 + (settled ? 0 : Math.sin(now / 420 + spot) * 26),
            ry: 0,
            rz: settled ? 0 : off * 3.2,
            w: pw,
            h: ph,
            o: 1,
            dim: settled && lit <= spot ? 0.35 : 0,
          };
          speed = 7;
        }
        const p = poses[i]!;
        // 원통에서 벗어나면 가까운 쪽으로 돌아 정면을 봄
        if (chosen) p.ry = ((((p.ry + 180) % 360) + 360) % 360) - 180;
        const k = reduce ? 1 : 1 - Math.exp(-dt * speed);
        for (const key of Object.keys(to) as Array<keyof Pose>) p[key] += (to[key] - p[key]) * k;
        el.style.width = `${p.w}px`;
        el.style.height = `${p.h}px`;
        el.style.opacity = String(p.o);
        el.style.transform = `translate3d(${p.x - p.w / 2}px, ${p.y - p.h / 2}px, ${p.z}px) rotateY(${p.ry}deg) rotateZ(${p.rz}deg)`;
        el.style.setProperty("--dim", String(p.dim));
      });
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [all]);

  const spotOf = (id: string) => (done && picked ? picked.findIndex((p) => p.id === id) : -1);
  const text = playing
    ? "이 순서로 영상이 돼요"
    : done
      ? `${all.length}장 중 ${picked?.length ?? 0}장을 골라 순서대로 놓았어요`
      : picked
        ? "고른 사진의 순서를 정하고 있어요"
        : `AI가 사진 ${all.length}장을 살펴보고 있어요`;

  return (
    <div className="relative overflow-hidden rounded-[24px] bg-[radial-gradient(70%_80%_at_50%_45%,#12707a_0%,#0a3d4a_42%,#041a22_100%)] text-white">
      <style>{CSS}</style>
      {DUST.map((d, i) => (
        <span
          key={i}
          aria-hidden
          className="pa-move absolute rounded-full bg-[#9fe9e4]"
          style={{ left: `${d.left}%`, top: `${d.top}%`, width: d.size, height: d.size, animation: `pa-dust ${d.time}s ease-in-out ${d.delay}s infinite` }}
        />
      ))}
      <p role="status" className="relative z-10 flex items-center justify-center gap-2.5 px-4 pt-7 text-center text-[20px] font-black tracking-[-0.03em] sm:text-[26px]">
        {done ? <Sparkles className="h-6 w-6 text-[#ffd97a]" aria-hidden /> : <Loader2 className="h-6 w-6 animate-spin text-[#9fe9e4] motion-reduce:animate-none" aria-hidden />}
        {text}
      </p>
      <div ref={stage} aria-hidden className="relative h-[440px] [perspective:1200px] sm:h-[540px]">
        {/* 바닥 빛 고리 */}
        <span
          className="pa-move absolute left-1/2 top-[84%] h-[620px] w-[620px] rounded-full border-2 border-dashed border-[#9fe9e4]/35 shadow-[0_0_90px_rgba(159,233,228,0.35),inset_0_0_90px_rgba(159,233,228,0.25)]"
          style={{ transform: "translate(-50%, -50%) rotateX(76deg)", animation: "pa-spin 16s linear infinite" }}
        />
        {/* 고른 순간, 재생 순간의 번쩍임 */}
        {picked ? (
          <span
            key={playing ? "play" : done ? "done" : "pick"}
            className="pa-move absolute left-1/2 top-1/2 h-72 w-72 rounded-full bg-[radial-gradient(circle,rgba(255,255,255,.95)_0%,rgba(159,233,228,.6)_35%,transparent_70%)]"
            style={{ animation: "pa-burst .9s ease-out both" }}
          />
        ) : null}
        <div className="absolute left-1/2 top-1/2 [transform-style:preserve-3d]">
          {all.map((photo, i) => {
            const spot = spotOf(photo.id);
            const on = spot >= 0 && numbered > spot && !playing;
            return (
              <div
                key={photo.id}
                ref={(el) => {
                  tiles.current[i] = el;
                }}
                className="absolute left-0 top-0 opacity-0 will-change-transform"
              >
                <div className={`relative h-full w-full overflow-hidden rounded-xl bg-[#0d4f5b] ring-2 ${scanning === i ? "ring-[#9fe9e4] shadow-[0_0_60px_rgba(159,233,228,0.75)]" : on ? "ring-[#ffd97a] shadow-[0_0_34px_rgba(255,217,122,0.5)]" : "ring-white/70"}`}>
                  {thumbs[photo.id] ? <img src={thumbs[photo.id]} alt="" className="h-full w-full object-cover" /> : null}
                  <span className="absolute inset-0 bg-[#03171e]" style={{ opacity: "var(--dim, 0)" }} />
                  {scanning === i ? (
                    <>
                      <span className="absolute inset-x-0 h-[7%] bg-[linear-gradient(180deg,transparent,#9fe9e4,transparent)]" style={{ animation: "pa-scan .95s linear both" }} />
                      {["left-2 top-2 border-l-4 border-t-4", "right-2 top-2 border-r-4 border-t-4", "bottom-2 left-2 border-b-4 border-l-4", "bottom-2 right-2 border-b-4 border-r-4"].map((c) => (
                        <span key={c} className={`absolute h-7 w-7 border-[#9fe9e4] ${c}`} />
                      ))}
                    </>
                  ) : null}
                </div>
                {on ? (
                  <span className="absolute left-1/2 top-full mt-2 whitespace-nowrap rounded-full bg-[#ffd97a] px-2.5 py-1 text-[12px] font-black text-[#06262f]" style={{ animation: "pa-pop .35s ease-out both" }}>
                    {spot + 1} {ROLE_LABEL.get(picked![spot]!.role)}
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>
        {/* 휴대폰 테두리 */}
        <span
          className={`absolute left-1/2 top-1/2 aspect-[9/16] h-[80%] -translate-x-1/2 rounded-[30px] border-[8px] border-[#05090c] shadow-[0_0_100px_rgba(159,233,228,0.55)] transition-[opacity,transform] duration-500 ${playing ? "-translate-y-1/2 opacity-100" : "translate-y-0 opacity-0"}`}
        />
      </div>
    </div>
  );
}
