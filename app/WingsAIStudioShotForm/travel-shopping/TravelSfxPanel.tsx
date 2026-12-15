"use client";

import { useState } from "react";
import { Play, RefreshCw, Square, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { TravelTimeline } from "@/lib/travel-shorts/render";
import { NO_SFX, SFX_PRESETS, presetSfx, travelSfxPlan, type SfxPreset } from "@/lib/travel-shorts/sfx-plan";
import type { TravelPhoto, TravelScriptVariant } from "@/lib/travel-shorts/types";
import { sfxLabel, useSfxPlayer } from "./SfxPicker";
import { StepCard, btnGhost, chipClass, labelClass, usePhotoUrls } from "./travel-ui";

type SceneSfx = Array<string | undefined>;

/** 효과음 탭: 템플릿으로 한 번에 넣고, 장면마다 듣고 바꾸기 */
export function TravelSfxPanel({
  variant,
  timeline,
  photos,
  on,
  disabled,
  current,
  onToggle,
  onChange,
  onPick,
  onSeek,
  simple,
}: {
  variant: TravelScriptVariant;
  timeline: TravelTimeline;
  photos: TravelPhoto[];
  on: boolean;
  disabled: boolean;
  current: number;
  onToggle: (on: boolean) => void;
  /** 장면 순서대로. undefined = 자동 */
  onChange: (sfx: SceneSfx) => void;
  onPick: (scene: number) => void;
  onSeek: (sec: number) => void;
  /** 템플릿만 고르기 (라이트판) */
  simple?: boolean;
}) {
  const now: SceneSfx = variant.scenes.map((s) => s.sfx);
  const [preset, setPreset] = useState<{ id: SfxPreset; turn: number; made: string } | null>(null);
  /** 템플릿을 누르면 하나씩 고른 게 덮이므로 바로 전 상태를 남겨 둠 */
  const [before, setBefore] = useState<SceneSfx | null>(null);
  const { playing, play, stop } = useSfxPlayer();
  const urls = usePhotoUrls(photos);
  const cues = new Map(travelSfxPlan(timeline, variant.scenes).map((c) => [c.scene, c]));
  const allAuto = now.every((id) => !id);
  const active = preset && preset.made === JSON.stringify(now) ? preset.id : null;

  const apply = (next: SceneSfx) => {
    setBefore(now);
    onChange(next);
  };
  const applyPreset = (id: SfxPreset, turn: number) => {
    const next = presetSfx(id, timeline, turn);
    setPreset({ id, turn, made: JSON.stringify(next) });
    apply(next);
  };
  const smallBtn = `${btnGhost} h-11 shrink-0 px-3`;

  return (
    <StepCard
      title="효과음"
      description={
        simple
          ? "느낌만 고르면 장면에 맞춰 넣어요. 크기는 목소리보다 작게 자동으로 맞춰요."
          : "템플릿으로 한 번에 넣고, 마음에 안 드는 장면만 바꾸세요. 크기는 목소리보다 작게 자동으로 맞춰요."
      }
      actions={
        simple ? undefined : <Button
          type="button"
          variant="outline"
          className={btnGhost}
          disabled={!before || disabled}
          onClick={() => {
            onChange(before!);
            setBefore(null);
          }}
        >
          <Undo2 className="mr-2 h-4 w-4" />
          되돌리기
        </Button>
      }
    >
      <label className="flex cursor-pointer items-center gap-2.5 text-[15px] font-semibold">
        <input
          type="checkbox"
          checked={on}
          disabled={disabled}
          onChange={(e) => onToggle(e.target.checked)}
          className="h-5 w-5 shrink-0 accent-[#0a7c86]"
        />
        효과음 넣기
      </label>

      {on ? (
        <>
          <p className={`mt-5 ${labelClass}`}>템플릿</p>
          <div className="mt-2 flex flex-wrap items-center gap-2" role="group" aria-label="효과음 템플릿">
            <button type="button" aria-pressed={allAuto} disabled={disabled} className={chipClass(allAuto)} onClick={() => apply(now.map(() => undefined))}>
              기본
            </button>
            {SFX_PRESETS.map((p) => (
              <button key={p.id} type="button" aria-pressed={active === p.id} disabled={disabled} className={chipClass(active === p.id)} onClick={() => applyPreset(p.id, 0)}>
                {p.name}
              </button>
            ))}
            {active ? (
              <Button type="button" variant="outline" className={smallBtn} disabled={disabled} onClick={() => applyPreset(active, preset!.turn + 1)}>
                <RefreshCw className="mr-1.5 h-4 w-4" />
                다른 조합
              </Button>
            ) : null}
          </div>
          <p className="mt-2 text-sm text-[#5c6170]">
            {active
              ? SFX_PRESETS.find((p) => p.id === active)!.description
              : allAuto
                ? "첫 장면은 쿵, 장면이 바뀔 때 휙, 마지막은 딩이 나와요"
                : "장면마다 직접 고른 상태예요"}
          </p>

          {simple ? null : <p className={`mt-6 ${labelClass}`}>장면마다 고르기</p>}
          <ol className={simple ? "hidden" : "mt-2 divide-y divide-[#e3e6ec] rounded-2xl border border-[#e3e6ec]"}>
            {variant.scenes.map((s, i) => {
              const cue = cues.get(i);
              const start = timeline.scenes[i]?.[0] ?? 0;
              const key = String(i);
              // 자동인데 장면이 짧아 소리를 건너뛴 곳은 「없음」으로 보여 줌
              const name = cue ? sfxLabel(s.sfx) : "없음";
              return (
                <li key={s.photoId} className={`flex items-center gap-3 p-2.5 ${i === current ? "bg-[#f6fbfb]" : ""}`}>
                  <button
                    type="button"
                    onClick={() => onSeek(start + 0.3)}
                    aria-label={`${i + 1}번 장면을 미리보기에서 보기`}
                    className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-[#eceef3] bg-cover bg-center focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25"
                    style={{ backgroundImage: urls.get(s.photoId) ? `url(${urls.get(s.photoId)})` : undefined }}
                  >
                    <span className="absolute left-1 top-1 rounded bg-[#0e1016]/75 px-1.5 text-[11px] font-bold text-white">{i + 1}</span>
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className={`truncate text-[15px] font-semibold ${cue ? "" : "text-[#5c6170]"}`}>{name}</p>
                    <p className="truncate text-[13px] text-[#5c6170]">
                      {start.toFixed(1)}초 {s.line.replace(/\n/g, " ")}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!cue}
                    aria-label={playing === key ? "멈추기" : `${i + 1}번 장면 효과음 듣기`}
                    onClick={() => (playing === key ? stop() : void play(key, cue ?? null))}
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full disabled:opacity-30 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25 ${playing === key ? "bg-[#0a7c86] text-white" : "bg-[#eceef3] text-[#2a2e38]"}`}
                  >
                    {playing === key ? <Square className="h-3.5 w-3.5 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
                  </button>
                  <Button type="button" variant="outline" className={smallBtn} disabled={disabled} aria-haspopup="dialog" aria-label={`${i + 1}번 장면 효과음 바꾸기`} onClick={() => onPick(i)}>
                    바꾸기
                  </Button>
                </li>
              );
            })}
          </ol>
          {!simple && now.some((id) => id !== NO_SFX) ? (
            <Button type="button" variant="outline" className={`mt-3 ${btnGhost}`} disabled={disabled} onClick={() => apply(now.map(() => NO_SFX))}>
              모두 빼기
            </Button>
          ) : null}
        </>
      ) : null}
    </StepCard>
  );
}
