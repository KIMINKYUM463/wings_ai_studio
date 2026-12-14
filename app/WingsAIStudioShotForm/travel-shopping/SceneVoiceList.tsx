"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Play, RefreshCw, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { remakeSceneVoice } from "@/lib/travel-shorts/audio";
import { voicedLines, type TravelProject, type TravelScriptVariant } from "@/lib/travel-shorts/types";
import { CroppedPhoto } from "./PhotoZoom";
import { ErrorNote, btnGhost, labelClass } from "./travel-ui";

/** 장면별 목소리: 하나씩 듣고, 마음에 안 드는 장면만 다시 만들기 */
export function SceneVoiceList({
  project,
  variant,
  update,
}: {
  project: TravelProject;
  variant: TravelScriptVariant;
  update: (fn: (p: TravelProject) => TravelProject) => void;
}) {
  const { audio, voice } = project;
  const [busy, setBusy] = useState<number | null>(null);
  const [playing, setPlaying] = useState<number | null>(null);
  const [error, setError] = useState("");
  const player = useRef<{ el: HTMLAudioElement; url: string; timer: number } | null>(null);
  const lines = audio ? voicedLines(audio, variant) : null;

  const stop = () => {
    if (player.current) {
      player.current.el.pause();
      clearInterval(player.current.timer);
      URL.revokeObjectURL(player.current.url);
      player.current = null;
    }
    setPlaying(null);
  };
  useEffect(() => stop, [audio]);

  if (!audio?.voiceBlob || !lines) return null;

  const play = (i: number) => {
    const again = playing === i;
    stop();
    if (again) return;
    const [start, end] = audio.sceneTimes[i]!;
    const url = URL.createObjectURL(audio.voiceBlob!);
    const el = new Audio(url);
    // 이 장면이 끝나면 멈춤
    const timer = window.setInterval(() => (el.currentTime >= end - 0.02 || el.ended) && stop(), 20);
    player.current = { el, url, timer };
    el.currentTime = start;
    setPlaying(i);
    void el.play().catch(stop);
  };

  const remake = async (i: number) => {
    stop();
    setError("");
    setBusy(i);
    try {
      const next = await remakeSceneVoice(audio, variant, voice, i);
      update((p) => (p.audio === audio ? { ...p, audio: next } : p));
    } catch (e) {
      setError(`${i + 1}번 장면: ${e instanceof Error ? e.message : "목소리를 만들지 못했어요."}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mt-6">
      <p className={labelClass}>장면별 목소리</p>
      <ol className="mt-2 divide-y divide-[#e3e6ec] rounded-2xl border border-[#e3e6ec] bg-white">
        {variant.scenes.map((s, i) => {
          const photo = project.photos.find((p) => p.id === s.photoId);
          const [start, end] = audio.sceneTimes[i]!;
          const changed = lines[i] !== s.line;
          return (
            <li key={i} className="flex items-center gap-3 p-2.5">
              <button
                type="button"
                aria-label={playing === i ? "멈추기" : `${i + 1}번 장면 듣기`}
                onClick={() => play(i)}
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25 ${playing === i ? "bg-[#0a7c86] text-white" : "bg-[#eceef3] text-[#2a2e38]"}`}
              >
                {playing === i ? <Square className="h-3.5 w-3.5 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
              </button>
              <span className="h-12 w-9 shrink-0 overflow-hidden rounded-md bg-[#eceef3]">{photo ? <CroppedPhoto photo={photo} /> : null}</span>
              <div className="min-w-0 flex-1">
                <p className="break-keep text-[15px] font-semibold leading-snug">{s.line.replace(/\n/g, " ")}</p>
                <p className={`text-[13px] tabular-nums ${changed ? "font-semibold text-[#a86a00]" : "text-[#5c6170]"}`}>
                  {changed ? "대본이 바뀌었어요. 이 장면만 다시 만들면 돼요" : `${(end - start).toFixed(1)}초`}
                </p>
              </div>
              <Button type="button" variant="outline" className={`${btnGhost} h-11 shrink-0 px-3`} disabled={busy !== null} aria-label={`${i + 1}번 장면 목소리 다시 만들기`} onClick={() => void remake(i)}>
                {busy === i ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <RefreshCw className="h-4 w-4" />}
                <span className="ml-1.5 max-sm:sr-only">다시 만들기</span>
              </Button>
            </li>
          );
        })}
      </ol>
      <ErrorNote message={error} />
    </div>
  );
}
