"use client";

/** 첫 화면 장면: 사진이 날아와 휴대폰 속 완성 영상이 됨. 영상은 이 프로그램으로 만든 것 (public/travel-home) */

import { useEffect, useRef, useState } from "react";
import { Check, Plane } from "lucide-react";

const CLIPS = ["pool", "spa", "sea"] as const;
/** 영상마다 날아드는 사진 (public/travel-home/photo-N.jpg) */
const PHOTOS = [
  [6, 5, 4],
  [1, 2, 3],
  [4, 5, 7],
];
const STEPS = ["사진 고르기", "대본 쓰기", "목소리 입히기", "영상 완성"];
const CYCLE_MS = 7200;
const STEP_MS = 800;

const CSS = `
@keyframes ts-fly {
  0% { opacity: 0; transform: translate(0, 40px) rotate(var(--r)) scale(.7) }
  22%, 45% { opacity: 1; transform: translate(0, 0) rotate(var(--r)) scale(1) }
  85% { opacity: 1 }
  100% { opacity: 0; transform: translate(var(--x), var(--y)) rotate(0) scale(.35) }
}
@keyframes ts-plane { from { offset-distance: 0%; opacity: 0 } 12%, 86% { opacity: 1 } to { offset-distance: 100%; opacity: 0 } }
@keyframes ts-flash { 0%, 60% { opacity: 0 } 72% { opacity: .75 } 100% { opacity: 0 } }
@keyframes ts-sun { from { transform: translateY(0) scale(1) } to { transform: translateY(-22px) scale(1.06) } }
@keyframes ts-route { from { left: 0 } to { left: 100% } }
@media (prefers-reduced-motion: reduce) { .ts-move { animation: none !important } .ts-fly { display: none } }
`;

/** 가운데 · 오른쪽 뒤 · 왼쪽 뒤 */
const SPOTS = [
  { transform: "translate(-50%, 0) rotateY(0deg) scale(1)", zIndex: 30, filter: "none" },
  { transform: "translate(6%, 5%) rotateY(-24deg) scale(.76)", zIndex: 10, filter: "brightness(.62)" },
  { transform: "translate(-106%, 5%) rotateY(24deg) scale(.76)", zIndex: 10, filter: "brightness(.62)" },
];

export function TravelStage() {
  const [turn, setTurn] = useState(0);
  const [step, setStep] = useState(STEPS.length);
  const videos = useRef<Array<HTMLVideoElement | null>>([]);
  const now = turn % CLIPS.length;

  // 날아드는 동안 사진이 비어 보이지 않게 미리 받아 둠
  useEffect(() => {
    for (const n of new Set(PHOTOS.flat())) new Image().src = `/travel-home/photo-${n}.jpg`;
  }, []);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      videos.current.forEach((v) => v?.pause());
      return;
    }
    const id = setInterval(() => setTurn((n) => n + 1), CYCLE_MS);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const v = videos.current[now];
    if (v) v.currentTime = 0;
    setStep(0);
    const ids = STEPS.map((_, i) => setTimeout(() => setStep(i + 1), STEP_MS * (i + 1)));
    return () => ids.forEach(clearTimeout);
  }, [turn, now]);

  return (
    <div aria-hidden className="relative mx-auto h-[430px] w-full max-w-[560px] select-none sm:h-[540px]">
      <style>{CSS}</style>

      {/* 비행기 길 */}
      <svg viewBox="0 0 560 540" className="absolute inset-0 h-full w-full overflow-visible" fill="none">
        <path d="M-40 430 C 90 120, 330 -40, 600 70" stroke="white" strokeOpacity=".4" strokeWidth="2" strokeDasharray="2 10" strokeLinecap="round" />
      </svg>
      <div
        key={`plane-${turn}`}
        className="ts-move absolute left-0 top-0 hidden h-[540px] w-[560px] sm:block"
      >
        <Plane
          className="ts-move absolute h-8 w-8 fill-white text-white"
          style={{ offsetPath: "path('M-40 430 C 90 120, 330 -40, 600 70')", offsetRotate: "auto 45deg", animation: `ts-plane ${CYCLE_MS * 0.6}ms ease-in-out both` }}
        />
      </div>

      {/* 휴대폰 세 대 */}
      <div className="absolute inset-0 [perspective:1300px]">
        {CLIPS.map((clip, i) => {
          const spot = (i - now + CLIPS.length) % CLIPS.length;
          return (
            <div
              key={clip}
              className="absolute left-1/2 top-2 aspect-[9/16] h-[360px] rounded-[34px] border-[6px] border-[#0b0f17] bg-[#0b0f17] shadow-[0_40px_80px_-24px_rgba(3,10,25,0.85)] transition-[transform,filter] duration-700 ease-[cubic-bezier(.2,.9,.25,1)] motion-reduce:transition-none sm:h-[470px] sm:rounded-[42px] sm:border-[8px]"
              style={SPOTS[spot]}
            >
              <div className="relative h-full w-full overflow-hidden rounded-[27px] sm:rounded-[33px]">
                <video
                  ref={(el) => {
                    videos.current[i] = el;
                  }}
                  src={`/travel-home/${clip}.mp4`}
                  poster={`/travel-home/${clip}.jpg`}
                  autoPlay
                  muted
                  loop
                  playsInline
                  preload="metadata"
                  className="h-full w-full object-cover"
                />
                {spot === 0 ? (
                  <div key={turn} className="ts-fly absolute inset-0 bg-white" style={{ animation: "ts-flash 2.6s ease-out both" }} />
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      {/* 휴대폰으로 날아드는 사진 */}
      {PHOTOS[now]!.map((n, i) => (
        <img
          key={`${turn}-${n}`}
          src={`/travel-home/photo-${n}.jpg`}
          alt=""
          className="ts-fly absolute z-40 aspect-[4/3] w-[118px] rounded-xl border-4 border-white object-cover shadow-[0_24px_44px_-14px_rgba(3,10,25,0.7)] sm:w-[164px]"
          style={{
            left: ["-3%", "72%", "2%"][i],
            top: ["8%", "30%", "54%"][i],
            ["--r" as string]: ["-9deg", "8deg", "6deg"][i],
            ["--x" as string]: ["200px", "-210px", "180px"][i],
            ["--y" as string]: ["110px", "20px", "-90px"][i],
            animation: `ts-fly 2.1s cubic-bezier(.5,0,.3,1) ${i * 140}ms both`,
          }}
        />
      ))}

      {/* 지금 하는 일 */}
      <ol className="absolute inset-x-0 bottom-0 z-40 flex justify-center gap-1.5 sm:gap-2">
        {STEPS.map((label, i) => (
          <li
            key={label}
            className={`flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[12px] font-bold transition-colors duration-300 sm:px-3.5 sm:text-[13px] ${
              step > i ? "bg-white text-[#0b3b45]" : "bg-white/15 text-white/75"
            }`}
          >
            {step > i ? <Check className="h-3.5 w-3.5 text-[#0a7c86]" /> : null}
            {label}
          </li>
        ))}
      </ol>
    </div>
  );
}
