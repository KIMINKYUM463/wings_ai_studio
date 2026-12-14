"use client";

/**
 * 목소리 만드는 장면. 고른 성우에게서 소리 물결이 퍼지고 지금 읽는 문장이 한 단어씩 켜지다가,
 * 다 되면 물결이 실제 목소리 파형으로 바뀌고 빛이 지나가며 사진을 차례로 켬
 */

import { useEffect, useRef, useState } from "react";
import { AudioLines, Check, Loader2, Sparkles } from "lucide-react";
import type { TravelAudio, TravelPhoto, TravelScriptVariant } from "@/lib/travel-shorts/types";
import { CroppedPhoto } from "./PhotoZoom";
import { usePeaks } from "./TravelTimelineBar";

/** 다 된 목소리 파형을 보여 주는 시간 */
export const VOICE_REVEAL_MS = 3600;
const SWEEP_MS = 2900;
const WAVE_H = 220;

const CSS = `
@keyframes vm-ring { from { transform: scale(1); opacity: .65 } to { transform: scale(2.5); opacity: 0 } }
@keyframes vm-breathe { 50% { transform: scale(1.06) } }
@keyframes vm-line { from { opacity: 0; transform: translateY(14px); filter: blur(6px) } to { opacity: 1; transform: none; filter: none } }
@media (prefers-reduced-motion: reduce) { .vm-move { animation: none !important } }
`;

/** 사람이 말할 때처럼 음절마다 커졌다 쉬는 크기 (0~1) */
function speechLevel(t: number): number {
  const syllable = Math.abs(Math.sin(t * 9.2)) * 0.6 + Math.abs(Math.sin(t * 14.3 + 1)) * 0.4;
  const phrase = Math.max(0, Math.sin(t * 1.35) + 0.55) / 1.55;
  return 0.08 + syllable * phrase * 0.92;
}

export function VoiceMakeScene({
  variant,
  photos,
  name,
  face,
  reading,
  read: finished,
  status,
  audio,
}: {
  variant: TravelScriptVariant;
  photos: TravelPhoto[];
  name: string;
  /** 성우 사진 주소. 없으면 소리 그림 */
  face?: string;
  /** 지금 읽는 장면과 다 읽은 장면 번호들 */
  reading: number[];
  read: number[];
  status: string;
  /** 다 만든 목소리 (아직이면 null) */
  audio: TravelAudio | null;
}) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [seconds, setSeconds] = useState(0);
  /** 지금 문장에서 켜진 글자 비율, 완성 뒤에는 빛이 지나간 비율 (0~1) */
  const [lit, setLit] = useState(0);
  const peaks = usePeaks(audio?.voiceBlob);
  const peaksRef = useRef(peaks);
  peaksRef.current = peaks;

  const done = Boolean(audio);
  const line = variant.scenes[reading[0] ?? variant.scenes.length - 1]?.line.replace(/\s*\n\s*/g, " ").trim() ?? "";
  const words = line.split(/\s+/);
  const byId = new Map(photos.map((p) => [p.id, p]));

  useEffect(() => {
    root.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const from = performance.now();
    const readMs = (Math.max(6, line.length) / 6.5) * 1000;
    setLit(0);
    const id = setInterval(() => {
      const ms = performance.now() - from;
      // 읽는 중에는 끝까지 켠 뒤 잠깐 쉬고 처음부터
      setLit(done ? Math.min(1, ms / SWEEP_MS) : Math.min(1, (ms % (readMs + 900)) / readMs));
    }, 50);
    return () => clearInterval(id);
  }, [done, line]);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const began = performance.now();
    let raf = 0;
    const draw = (now: number) => {
      const dpr = Math.min(2, devicePixelRatio || 1);
      const W = el.clientWidth;
      if (el.width !== Math.round(W * dpr)) {
        el.width = Math.round(W * dpr);
        el.height = WAVE_H * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, WAVE_H);
      const t = still ? 1 : now / 1000;
      const n = Math.max(30, Math.floor(W / 9));
      const gap = W / n;
      const real = peaksRef.current;
      const since = now - began;
      const sweep = done ? Math.min(1, since / SWEEP_MS) : 0;
      for (let i = 0; i < n; i += 1) {
        const x = (i + 0.5) / n;
        const far = Math.abs(x - 0.5) * 2;
        // 성우 자리에서 양옆으로 퍼져 나감
        const wave = speechLevel(t - far * 1.5) * (1 - far * 0.72);
        const got = real.length ? real[Math.min(real.length - 1, Math.floor(x * real.length))]! : wave;
        const morph = done && real.length ? (still ? 1 : Math.min(1, since / 500)) : 0;
        const level = wave * (1 - morph) + got * morph;
        const h = Math.max(4, level * WAVE_H * 0.82);
        const passed = done && x <= sweep;
        ctx.fillStyle = passed ? "#ffd97a" : done ? "rgba(159,233,228,.45)" : `rgba(${Math.round(159 + 96 * (1 - far) * level)},${Math.round(233 - 12 * level)},${Math.round(228 - 100 * (1 - far) * level)},${0.35 + 0.65 * (1 - far)})`;
        ctx.beginPath();
        ctx.roundRect(i * gap + gap * 0.2, (WAVE_H - h) / 2, gap * 0.6, h, gap * 0.3);
        ctx.fill();
      }
      if (done && sweep < 1) {
        const glow = ctx.createLinearGradient(sweep * W - 60, 0, sweep * W, 0);
        glow.addColorStop(0, "rgba(255,217,122,0)");
        glow.addColorStop(1, "rgba(255,217,122,.4)");
        ctx.fillStyle = glow;
        ctx.fillRect(sweep * W - 60, 0, 60, WAVE_H);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(sweep * W - 1, 0, 2, WAVE_H);
      }
      if (!still || done) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [done]);

  return (
    <div ref={root} className="relative overflow-hidden rounded-[24px] bg-[radial-gradient(70%_80%_at_50%_0%,#12707a_0%,#0a3d4a_45%,#041a22_100%)] px-4 pb-7 pt-7 text-white sm:px-7">
      <style>{CSS}</style>
      <p role="status" className="flex items-center justify-center gap-2.5 break-keep text-center text-[20px] font-black tracking-[-0.03em] sm:text-[26px]">
        {done ? <Sparkles className="h-6 w-6 shrink-0 text-[#ffd97a]" aria-hidden /> : <Loader2 className="h-6 w-6 shrink-0 animate-spin text-[#9fe9e4] motion-reduce:animate-none" aria-hidden />}
        {audio ? `${audio.durationSec.toFixed(1)}초 목소리가 나왔어요` : `${name} 목소리로 대본을 읽고 있어요`}
      </p>
      <p className="mt-1.5 text-center text-[15px] tabular-nums text-[#b9dfe0]" aria-hidden>
        {done ? "사진 넘어가는 때를 목소리에 맞추고 있어요" : `${status}, ${seconds}초째`}
      </p>

      <div aria-hidden>
        <div className="relative mt-4" style={{ height: WAVE_H }}>
          <canvas ref={canvas} className="absolute inset-0 h-full w-full" />
          <div className={`absolute left-1/2 top-1/2 h-[112px] w-[112px] -translate-x-1/2 -translate-y-1/2 transition-[opacity,scale] duration-500 ${done ? "scale-50 opacity-0" : ""}`}>
            {[0, 1, 2].map((i) => (
              <span key={i} className="vm-move absolute inset-0 rounded-full border-2 border-[#9fe9e4]" style={{ animation: `vm-ring 2.7s ease-out ${i * 0.9}s infinite both` }} />
            ))}
            <span className="vm-move absolute inset-0 overflow-hidden rounded-full bg-[#0a7c86] ring-4 ring-white shadow-[0_20px_50px_-10px_rgba(0,0,0,.8)]" style={{ animation: "vm-breathe 1.8s ease-in-out infinite" }}>
              {face ? <img src={face} alt="" className="h-full w-full object-cover" /> : <AudioLines className="m-auto h-full w-12" />}
            </span>
          </div>
        </div>

        <div className={`flex items-center justify-center transition-[height,opacity] duration-500 ${done ? "h-4 opacity-0" : "h-[112px]"}`}>
          <p key={line} className="vm-move line-clamp-3 max-w-[760px] break-keep text-center text-[20px] font-bold leading-snug sm:text-[24px]" style={{ animation: "vm-line .5s ease-out both" }}>
            {words.map((w, i) => (
              <span key={i} className="transition-colors duration-200" style={{ color: i < lit * words.length ? "#ffd97a" : "rgba(255,255,255,.42)" }}>
                {w}{" "}
              </span>
            ))}
          </p>
        </div>

        <ol className="mt-4 flex items-end justify-center gap-1.5 sm:gap-2.5">
          {variant.scenes.map((s, i) => {
            const photo = byId.get(s.photoId);
            const now = audio ? lit * audio.durationSec >= (audio.sceneTimes[i]?.[0] ?? 0) && lit * audio.durationSec < (audio.sceneTimes[i]?.[1] ?? 0) : reading.includes(i);
            const read = audio ? lit * audio.durationSec >= (audio.sceneTimes[i]?.[0] ?? 0) : finished.includes(i);
            return (
              <li
                key={i}
                className={`relative min-w-0 max-w-[68px] flex-1 overflow-hidden rounded-lg transition-all duration-300 ${now ? "-translate-y-2.5 scale-110 ring-[3px] ring-[#ffd97a] shadow-[0_14px_34px_-6px_rgba(255,217,122,.6)]" : read ? "" : "opacity-40 saturate-50"}`}
                style={{ aspectRatio: "9 / 16" }}
              >
                {photo ? <CroppedPhoto photo={photo} /> : null}
                {read && !now ? (
                  <span className="absolute bottom-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#0a7c86]">
                    <Check className="h-3 w-3" />
                  </span>
                ) : null}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
