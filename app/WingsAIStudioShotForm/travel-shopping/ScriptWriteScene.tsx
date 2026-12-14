"use client";

/**
 * 대본 쓰는 장면. 기다리는 동안은 사진이 종이로 날아들고 구조 순서대로 줄이 그어지다가,
 * 대본이 도착하면 실제 문장이 사진과 함께 타자로 써짐
 */

import { useEffect, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import type { TravelPhoto, TravelScriptVariant } from "@/lib/travel-shorts/types";
import { CroppedPhoto } from "./PhotoZoom";

/** 받은 대본을 다 써 보이는 데 걸리는 시간 */
export const SCRIPT_REVEAL_MS = 4200;

const BEAT_COLORS = ["#ffd97a", "#0a7c86", "#58aab1", "#9ccfd3"];
const LINES = [92, 74, 86, 64, 90, 70, 82, 56];
const CYCLE = 6;

const CSS = `
@keyframes sw-ink { 0%, 4% { transform: scaleX(0) } 16%, 88% { transform: scaleX(1); opacity: 1 } 100% { transform: scaleX(1); opacity: 0 } }
@keyframes sw-beat { 0%, 24% { opacity: 1; transform: scaleY(1.7) } 30%, 100% { opacity: .35; transform: scaleY(1) } }
@keyframes sw-float { 0%, 100% { transform: translateY(0) rotate(var(--tilt)) } 50% { transform: translateY(-9px) rotate(calc(var(--tilt) * -.6)) } }
@keyframes sw-fly { 0% { transform: translate(-50%, -30px) scale(.6); opacity: 0 } 18% { transform: translate(-50%, 0) scale(1); opacity: 1 } 55% { transform: translate(-50%, 0) scale(1); opacity: 1 } 88% { transform: translate(calc(-50% + var(--to)), 230px) scale(.28) rotate(14deg); opacity: .9 } 100% { transform: translate(calc(-50% + var(--to)), 250px) scale(.1); opacity: 0 } }
@keyframes sw-line { from { opacity: 0; transform: translateX(-10px) } to { opacity: 1; transform: none } }
@keyframes sw-caret { 50% { opacity: 0 } }
@keyframes sw-glow { from { box-shadow: 0 0 0 0 rgba(255,217,122,.9) } to { box-shadow: 0 0 0 26px rgba(255,217,122,0) } }
@media (prefers-reduced-motion: reduce) { .sw-move { animation: none !important } .sw-fly { display: none } }
`;

export function ScriptWriteScene({
  photos,
  sheets,
  drafts,
}: {
  photos: TravelPhoto[];
  /** A·B·C안 이름과 말하는 순서 */
  sheets: Array<{ label: string; beats: string[] }>;
  /** AI 가 쓴 대본 (아직이면 null) */
  drafts: TravelScriptVariant[] | null;
}) {
  const [seconds, setSeconds] = useState(0);
  /** 타자가 얼마나 진행됐는지 0~1 */
  const [typed, setTyped] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const arrived = Boolean(drafts);
  useEffect(() => {
    if (!arrived) return;
    const from = performance.now();
    const id = setInterval(() => {
      const k = Math.min(1, (performance.now() - from) / (SCRIPT_REVEAL_MS - 600));
      setTyped(k);
      if (k === 1) clearInterval(id);
    }, 40);
    return () => clearInterval(id);
  }, [arrived]);

  const byId = new Map(photos.map((p) => [p.id, p]));
  const flyTime = photos.length * 1.3;

  return (
    <div className="relative overflow-hidden rounded-[24px] bg-[radial-gradient(70%_80%_at_50%_0%,#12707a_0%,#0a3d4a_45%,#041a22_100%)] px-4 pb-8 pt-7 text-white sm:px-7">
      <style>{CSS}</style>
      <p role="status" className="flex items-center justify-center gap-2.5 text-center text-[20px] font-black tracking-[-0.03em] sm:text-[26px]">
        {typed === 1 ? <Sparkles className="h-6 w-6 text-[#ffd97a]" aria-hidden /> : <Loader2 className="h-6 w-6 shrink-0 animate-spin text-[#9fe9e4] motion-reduce:animate-none" aria-hidden />}
        {arrived ? "대본이 나왔어요. 문장에 맞는 사진을 붙이고 있어요" : `사진 ${photos.length}장을 보며 대본 ${sheets.length}가지를 쓰고 있어요`}
      </p>
      <p className="mt-1.5 text-center text-[15px] tabular-nums text-[#b9dfe0]" aria-hidden>
        {seconds}초째
      </p>

      <div aria-hidden className="relative">
        {/* 사진이 한 장씩 떠올라 종이 속으로 */}
        <div className={`relative overflow-visible transition-[height] duration-700 ${arrived ? "h-6" : "h-[150px]"}`}>
          {arrived
            ? null
            : photos.map((p, i) => (
                <div
                  key={p.id}
                  className="sw-move sw-fly absolute left-1/2 top-3 z-20 h-[132px] w-[74px] overflow-hidden rounded-xl opacity-0 ring-2 ring-white/90 shadow-[0_18px_40px_-12px_rgba(0,0,0,.8)]"
                  style={{
                    ["--to" as string]: `${((i % sheets.length) - (sheets.length - 1) / 2) * 280}px`,
                    animation: `sw-fly ${flyTime}s cubic-bezier(.5,0,.4,1) ${i * 1.3}s infinite`,
                    // 전체 주기 중 자기 차례에만 보이게
                    animationTimingFunction: "linear",
                  }}
                >
                  <CroppedPhoto photo={p} />
                </div>
              ))}
        </div>

        <div className="grid gap-4 sm:gap-6" style={{ gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, 230px), 1fr))` }}>
          {sheets.map((sheet, n) => {
            const draft = drafts?.[n];
            const lines = draft?.scenes.filter((s) => s.line.trim()) ?? [];
            const total = lines.reduce((sum, s) => sum + s.line.length, 0);
            let left = Math.round(total * typed);
            return (
              <div
                key={n}
                className="sw-move rounded-2xl bg-white p-4 text-[#0e1016] shadow-[0_30px_60px_-24px_rgba(0,0,0,.85)] sm:min-h-[370px]"
                style={{ ["--tilt" as string]: `${(n - (sheets.length - 1) / 2) * 1.6}deg`, animation: `sw-float ${4.6 + n * 0.5}s ease-in-out ${n * -1.1}s infinite${typed === 1 ? ", sw-glow .9s ease-out" : ""}` }}
              >
                <p className="text-[13px] font-semibold text-[#5c6170]">{String.fromCharCode(65 + n)}안</p>
                <p className="text-[18px] font-black tracking-[-0.02em]">{sheet.label}</p>
                {sheet.beats.length ? (
                  <div className="mt-3 flex gap-1.5">
                    {sheet.beats.map((b, i) => (
                      <span key={b} className="min-w-0 flex-1">
                        <span
                          className="sw-move block h-1.5 origin-center rounded-full"
                          style={{ background: BEAT_COLORS[i % 4], animation: arrived ? undefined : `sw-beat ${CYCLE}s ease-in-out ${(i * CYCLE) / sheet.beats.length + n * 0.4 - CYCLE}s infinite` }}
                        />
                        <span className="mt-1.5 block truncate text-[12px] font-semibold text-[#3a4050]">{b}</span>
                      </span>
                    ))}
                  </div>
                ) : null}

                {draft ? (
                  <ul className="mt-4 space-y-2">
                    {lines.map((s, i) => {
                      if (left <= 0) return null;
                      const text = s.line.replace(/\n/g, " ").slice(0, left);
                      const typing = left < s.line.length;
                      left -= s.line.length;
                      const photo = byId.get(s.photoId);
                      return (
                        <li key={i} className={`flex items-center gap-2.5 ${i > 3 ? "max-sm:hidden" : ""}`} style={{ animation: "sw-line .3s ease-out both" }}>
                          <span className="h-9 w-7 shrink-0 overflow-hidden rounded-md bg-[#eceef3]">{photo ? <CroppedPhoto photo={photo} /> : null}</span>
                          <span className="line-clamp-2 min-w-0 text-[14px] font-semibold leading-snug">
                            {text}
                            {typing ? <span className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 bg-[#0a7c86]" style={{ animation: "sw-caret .7s step-end infinite" }} /> : null}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <div className="mt-5 space-y-4">
                    {LINES.map((w, i) => (
                      <span
                        key={i}
                        className={`sw-move block h-3 origin-left rounded-full bg-[linear-gradient(90deg,#cfe6e8,#7fbcc2)] ${i > 3 ? "max-sm:hidden" : ""}`}
                        style={{ width: `${LINES[(i + n * 3) % LINES.length] ?? w}%`, animation: `sw-ink ${CYCLE}s cubic-bezier(.4,0,.2,1) ${i * 0.55 + n * 0.4}s infinite both` }}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
