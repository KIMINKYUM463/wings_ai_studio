"use client";

import { Play, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TRAVEL_FX_MODES } from "@/lib/travel-shorts/fx";
import type { TravelStyle } from "@/lib/travel-shorts/types";
import { StepCard, btnGhost, btnInk } from "./travel-ui";

/** 화면 효과 탭: 전환과 움직이는 그래픽을 한 번에 고름 */
export function TravelFxPanel({
  style,
  disabled,
  onChange,
  onPlay,
}: {
  style: TravelStyle;
  disabled: boolean;
  onChange: (next: Partial<TravelStyle>) => void;
  /** 첫 전환 조금 앞부터 재생 */
  onPlay: () => void;
}) {
  const now = style.fx ?? "lively";
  return (
    <StepCard title="화면 효과" description="대본을 보고 장면마다 알아서 넣어요. 온천이면 김, 수영장이면 물방울, 불멍이면 불티가 움직여요.">
      <div className="grid gap-2.5 sm:grid-cols-3" role="group" aria-label="화면 효과">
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
      <div className="mt-4 flex flex-wrap gap-2">
        <Button type="button" className={btnInk} disabled={disabled} onClick={onPlay}>
          <Play className="mr-2 h-4 w-4" />
          효과 보기
        </Button>
        {now !== "off" ? (
          <Button type="button" variant="outline" className={btnGhost} disabled={disabled} onClick={() => onChange({ fxTurn: ((style.fxTurn ?? 0) + 1) % 8 })}>
            <RefreshCw className="mr-2 h-4 w-4" />
            다른 조합
          </Button>
        ) : null}
      </div>
    </StepCard>
  );
}
