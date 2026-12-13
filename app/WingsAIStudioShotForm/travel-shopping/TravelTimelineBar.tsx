"use client";

import { useEffect, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { speechChunks, type TravelTimeline } from "@/lib/travel-shorts/render";
import { travelSfxPlan } from "@/lib/travel-shorts/sfx-plan";
import type { TravelAudio, TravelPhoto, TravelScriptVariant } from "@/lib/travel-shorts/types";
import { sfxLabel } from "./SfxPicker";
import { usePhotoUrls } from "./travel-ui";

const BASE = 64; // 100% 일 때 1초당 픽셀
const PAD = 8;
const PEAKS_PER_SEC = 24;

/** 소리 크기 막대 (0~1). 소리를 못 읽으면 빈 배열 */
function usePeaks(blob: Blob | undefined): number[] {
  const [peaks, setPeaks] = useState<number[]>([]);
  useEffect(() => {
    let off = false;
    setPeaks([]);
    if (!blob) return;
    void blob
      .arrayBuffer()
      .then((b) => new OfflineAudioContext(1, 1, 22050).decodeAudioData(b))
      .then((buf) => {
        const data = buf.getChannelData(0);
        const step = Math.floor(buf.sampleRate / PEAKS_PER_SEC);
        const out: number[] = [];
        for (let i = 0; i < data.length; i += step) {
          let max = 0;
          for (let j = i; j < Math.min(data.length, i + step); j += 8) max = Math.max(max, Math.abs(data[j]!));
          out.push(max);
        }
        const top = Math.max(0.01, ...out);
        if (!off) setPeaks(out.map((p) => p / top));
      })
      .catch(() => undefined);
    return () => {
      off = true;
    };
  }, [blob]);
  return peaks;
}

const TRACKS = [
  ["자막", "h-9"],
  ["사진", "h-14"],
  ["소리", "h-10"],
  ["효과음", "h-8"],
] as const;

/** 썰쇼핑숏폼 편집기와 같은 아래 타임라인: 자막·사진·소리·효과음. 누르면 그 시각으로 감 */
export function TravelTimelineBar({
  variant,
  timeline,
  photos,
  audio,
  sfxOn,
  time,
  current,
  onSeek,
  onSfx,
}: {
  variant: TravelScriptVariant;
  timeline: TravelTimeline;
  photos: TravelPhoto[];
  audio: TravelAudio | null;
  sfxOn: boolean;
  time: number;
  current: number;
  onSeek: (sec: number) => void;
  onSfx: (scene: number) => void;
}) {
  const [zoom, setZoom] = useState(1);
  const pps = BASE * zoom;
  const x = (sec: number) => PAD + sec * pps;
  const width = timeline.durationSec * pps + PAD * 2 + 24;
  const tick = pps >= 60 ? 1 : pps >= 30 ? 2 : 5;
  const urls = usePhotoUrls(photos);
  const peaks = usePeaks(audio?.blob);
  const area = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);

  // 재생 막대가 화면 밖으로 나가면 따라감
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const at = PAD + time * pps;
    if (at < el.scrollLeft || at > el.scrollLeft + el.clientWidth - 40) el.scrollLeft = Math.max(0, at - 60);
  }, [time, pps]);

  const box = (i: number) => {
    const [from, to] = timeline.scenes[i] ?? [0, 0];
    return { left: x(from), width: Math.max(4, (to - from) * pps - 2) };
  };
  const zoomBtn =
    "flex h-9 w-9 items-center justify-center rounded-lg border border-[#e3e6ec] bg-white hover:border-[#c9ced8] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25";

  return (
    <section
      aria-label="타임라인"
      className="min-w-0 overflow-hidden rounded-[20px] border border-[#e3e6ec] bg-white"
    >
      <div className="flex items-center gap-2 border-b border-[#e3e6ec] px-4 py-2.5">
        <h3 className="text-[15px] font-bold">타임라인</h3>
        <span className="text-[13px] tabular-nums text-[#5c6170]">
          장면 {variant.scenes.length}개, {timeline.durationSec.toFixed(1)}초
        </span>
        <span className="flex-1" />
        <button type="button" className={zoomBtn} aria-label="타임라인 축소" disabled={zoom <= 0.35} onClick={() => setZoom((z) => z / 1.5)}>
          <Minus className="h-4 w-4" />
        </button>
        <span className="w-11 text-center text-[13px] tabular-nums text-[#5c6170]">{Math.round(zoom * 100)}%</span>
        <button type="button" className={zoomBtn} aria-label="타임라인 확대" disabled={zoom >= 3.3} onClick={() => setZoom((z) => z * 1.5)}>
          <Plus className="h-4 w-4" />
        </button>
      </div>
      <div className="flex">
        <div className="w-14 shrink-0 border-r border-[#e3e6ec] bg-[#f8f9fb] text-xs font-semibold text-[#5c6170]" aria-hidden>
          <div className="mb-1.5 h-7" />
          {TRACKS.map(([label, h]) => (
            <div key={label} className={`${h} mb-1.5 flex items-center justify-center`}>
              {label}
            </div>
          ))}
        </div>
        <div ref={scroller} className="min-w-0 flex-1 overflow-x-auto">
          <div
            ref={area}
            className="relative cursor-pointer select-none pb-1.5"
            style={{ width }}
            onClick={(e) =>
              onSeek(
                Math.min(
                  timeline.durationSec - 0.05,
                  Math.max(0, (e.clientX - area.current!.getBoundingClientRect().left - PAD) / pps),
                ),
              )
            }
          >
            <div className="relative h-7 border-b border-[#e3e6ec]">
              {Array.from({ length: Math.floor(timeline.durationSec / tick) + 1 }, (_, i) => i * tick).map((s) => (
                <span
                  key={s}
                  className="absolute top-0 h-full border-l border-[#e3e6ec] pl-1 text-[11px] tabular-nums text-[#5c6170]"
                  style={{ left: x(s) }}
                >
                  {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}
                </span>
              ))}
            </div>
            <div className="mt-1.5 flex flex-col gap-1.5">
              {/* 자막: 화면에 실제로 나뉘어 뜨는 조각 그대로 */}
              <div className="relative h-9">
                {variant.scenes.flatMap((s, i) => {
                  const [from, to] = timeline.scenes[i] ?? [0, 0];
                  return speechChunks(s.line, to - from, i === variant.scenes.length - 1).map((c, k) => (
                    <span
                      key={`${s.photoId}-${k}`}
                      title={c.text.replace(/\n/g, " ")}
                      className={`absolute inset-y-0 truncate rounded-lg border px-1.5 text-xs font-semibold leading-[34px] ${
                        i === current
                          ? "border-[#0a7c86] bg-[#0a7c86] text-white"
                          : "border-[#cfe5e7] bg-[#eef7f8] text-[#2a2e38]"
                      }`}
                      style={{ left: x(from + c.start), width: Math.max(4, (c.end - c.start) * pps - 2) }}
                    >
                      {c.text.replace(/\n/g, " ")}
                    </span>
                  ));
                })}
              </div>
              <div className="relative h-14">
                {variant.scenes.map((s, i) => (
                  <button
                    key={s.photoId}
                    type="button"
                    aria-label={`${i + 1}번 장면으로 가기`}
                    aria-current={i === current}
                    onClick={(e) => {
                      // 키보드로 눌렀을 때는 좌표가 없으니 장면 앞으로
                      if (e.detail !== 0) return;
                      e.stopPropagation();
                      onSeek((timeline.scenes[i]?.[0] ?? 0) + 0.3);
                    }}
                    className={`absolute inset-y-0 overflow-hidden rounded-lg border-2 bg-[#eceef3] bg-repeat-x focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/30 ${
                      i === current ? "border-[#0a7c86]" : "border-transparent"
                    }`}
                    style={{
                      ...box(i),
                      backgroundImage: urls.get(s.photoId) ? `url(${urls.get(s.photoId)})` : undefined,
                      backgroundSize: "auto 100%",
                    }}
                  >
                    <span className="absolute left-1 top-1 rounded bg-[#0e1016]/75 px-1.5 text-[11px] font-bold text-white">
                      {i + 1}
                    </span>
                  </button>
                ))}
              </div>
              <div className="relative h-10">
                {audio ? (
                  <div
                    className="absolute inset-y-0 flex items-center overflow-hidden rounded-lg border border-[#e3e6ec] bg-[#f8f9fb]"
                    style={{ left: x(0), width: timeline.durationSec * pps }}
                  >
                    {peaks.map((p, i) => (
                      <span
                        key={i}
                        className="shrink-0 border-x border-[#f8f9fb] bg-[#5c6170]/55"
                        style={{ width: pps / PEAKS_PER_SEC, height: `${Math.max(6, p * 92)}%` }}
                      />
                    ))}
                  </div>
                ) : (
                  <span
                    className="absolute inset-y-0 flex items-center overflow-hidden whitespace-nowrap rounded-lg border border-dashed border-[#e2b65a] px-3 text-xs text-[#7a5410]"
                    style={{ left: x(0), width: timeline.durationSec * pps }}
                  >
                    소리가 없어요. 장면 탭에서 만들어 주세요
                  </span>
                )}
              </div>
              <div className="relative h-8">
                {sfxOn
                  ? travelSfxPlan(timeline, variant.scenes).map((c) => {
                      const auto = /\/travel\/sfx-(\w+)\./.exec(c.src)?.[1];
                      const name = auto
                        ? auto === "impact" ? "쿵" : auto === "whoosh" ? "휙" : "딩"
                        : sfxLabel(variant.scenes[c.scene]?.sfx);
                      return (
                        <button
                          key={c.scene}
                          type="button"
                          aria-haspopup="dialog"
                          aria-label={`${c.scene + 1}번 장면 효과음 ${name} 바꾸기`}
                          title={`${name}. 누르면 바꿀 수 있어요`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSfx(c.scene);
                          }}
                          className="absolute top-0 flex h-full max-w-[104px] items-center rounded-lg border border-[#f0dcae] bg-[#fdf8ec] px-2 text-xs font-semibold text-[#7a5410] hover:border-[#e2b65a] focus-visible:z-10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25"
                          style={{ left: x(c.at) }}
                        >
                          <span className="truncate">{name}</span>
                        </button>
                      );
                    })
                  : null}
              </div>
            </div>
            <div className="pointer-events-none absolute bottom-0 top-0 z-20 w-0.5 bg-[#0e1016]" style={{ left: x(time) }}>
              <span className="absolute -left-[5px] top-0 h-3 w-3 rounded-full border-2 border-white bg-[#0e1016] shadow" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
