"use client";

import { Loader2, Play, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DEFAULT_SWITCH_SEC, TRAVEL_FX_MODES, TRAVEL_SWITCH_SEC } from "@/lib/travel-shorts/fx";
import { travelCutsOnly } from "@/lib/travel-shorts/render";
import type { TravelStyle } from "@/lib/travel-shorts/types";
import { StepCard, btnGhost, btnInk, labelClass, rangeClass } from "./travel-ui";

/** 화면 효과 탭: 전환과 움직이는 그래픽을 한 번에 고름 */
export function TravelFxPanel({
  style,
  disabled,
  water,
  onChange,
  onPlay,
}: {
  style: TravelStyle;
  disabled: boolean;
  /** 물 자리 찾기 상태 ('고급스럽게'에서만) */
  water: { busy: boolean; error: string; retry: () => void };
  onChange: (next: Partial<TravelStyle>) => void;
  /** 첫 전환 조금 앞부터 재생 */
  onPlay: () => void;
}) {
  const now = style.fx ?? "lively";
  const noSwitch = travelCutsOnly(style);
  const sec = style.switchSec ?? DEFAULT_SWITCH_SEC[now];
  return (
    <StepCard title="화면 효과" description="대본을 보고 장면마다 알아서 넣어요. 온천이면 김, 수영장이면 물방울, 불멍이면 불티가 움직여요.">
      <div className="grid gap-2.5 sm:grid-cols-2" role="group" aria-label="화면 효과">
        {TRAVEL_FX_MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            aria-pressed={now === m.id}
            disabled={disabled}
            onClick={() => onChange({ fx: m.id })}
            className={`rounded-2xl border-2 p-4 text-left focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25 disabled:opacity-50 ${
              now === m.id ? "border-[#0a7c86] bg-[#eef7f8]" : "border-[#e3e6ec] bg-white hover:border-[#c9ced8]"
            }`}
          >
            <span className="block text-[17px] font-bold text-[#0e1016]">{m.label}</span>
            <span className="mt-1 block break-keep text-sm leading-relaxed text-[#5c6170]">{m.description}</span>
          </button>
        ))}
      </div>
      {now === "cinema" && (water.busy || water.error) ? (
        <p role="status" className="mt-3 flex flex-wrap items-center gap-2 text-sm text-[#5c6170]">
          {water.busy ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />
              사진에서 물을 찾는 중이에요. 끝나면 물결이 움직여요.
            </>
          ) : (
            <>
              물결을 넣지 못했어요. ({water.error})
              <button type="button" onClick={water.retry} className="font-bold text-[#0a7c86] underline underline-offset-4">
                다시 하기
              </button>
            </>
          )}
        </p>
      ) : null}
      <div className="mt-5">
        <div className="flex items-center justify-between gap-3">
          <label htmlFor="fx-switch-sec" className={labelClass}>
            화면 전환 시간 <span className="tabular-nums text-[#0a7c86]">{sec.toFixed(1)}초</span>
          </label>
          {style.switchSec !== undefined ? (
            <button type="button" disabled={disabled} onClick={() => onChange({ switchSec: undefined })} className="text-sm font-bold text-[#0a7c86] underline underline-offset-4 disabled:opacity-50">
              기본값으로
            </button>
          ) : null}
        </div>
        <input
          id="fx-switch-sec"
          type="range"
          min={TRAVEL_SWITCH_SEC.min}
          max={TRAVEL_SWITCH_SEC.max}
          step={0.1}
          value={sec}
          disabled={disabled || noSwitch}
          onChange={(e) => onChange({ switchSec: Number(e.target.value) })}
          aria-valuetext={`${sec.toFixed(1)}초`}
          className={rangeClass}
        />
        <div className="flex justify-between text-[13px] text-[#5c6170]" aria-hidden>
          <span>빠르게</span>
          <span>천천히</span>
        </div>
        <p className="mt-1 break-keep text-sm text-[#5c6170]">
          {noSwitch
            ? "고른 템플릿은 전환 없이 바로 바뀌어요. 위에서 다른 효과를 고르면 조절할 수 있어요."
            : "오른쪽으로 갈수록 천천히 부드럽게 바뀌어요. 짧은 장면에서는 장면 길이의 절반까지만 써요."}
        </p>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button type="button" className={btnInk} disabled={disabled} onClick={onPlay}>
          <Play className="mr-2 h-4 w-4" />
          효과 보기
        </Button>
        {now === "lively" || now === "cinema" ? (
          <Button type="button" variant="outline" className={btnGhost} disabled={disabled} onClick={() => onChange({ fxTurn: ((style.fxTurn ?? 0) + 1) % 8 })}>
            <RefreshCw className="mr-2 h-4 w-4" />
            다른 조합
          </Button>
        ) : null}
      </div>
    </StepCard>
  );
}
