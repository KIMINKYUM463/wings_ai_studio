"use client";

import { Loader2, Play, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DEFAULT_TRAVEL_FX, TRAVEL_FX_KINDS, TRAVEL_FX_MODES } from "@/lib/travel-shorts/fx";
import type { TravelStyle } from "@/lib/travel-shorts/types";
import { StepCard, btnGhost, btnInk } from "./travel-ui";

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
  const now = style.fx ?? DEFAULT_TRAVEL_FX;
  return (
    <StepCard title="화면 효과" description="장면이 넘어가는 모습을 골라요. 김·물방울·아이콘처럼 사진에 없는 그림은 「신나게」에서만 나와요.">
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
      {now === "one" ? (
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="쓸 효과">
          {TRAVEL_FX_KINDS.map((k) => {
            const on = (style.fxKind ?? "door") === k.id;
            return (
              <button
                key={k.id}
                type="button"
                aria-pressed={on}
                disabled={disabled}
                onClick={() => onChange({ fxKind: k.id })}
                className={`h-11 rounded-full border-2 px-4 text-[15px] font-bold focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25 disabled:opacity-50 ${
                  on ? "border-[#0a7c86] bg-[#eef7f8] text-[#0a7c86]" : "border-[#e3e6ec] bg-white text-[#0e1016] hover:border-[#c9ced8]"
                }`}
              >
                {k.label}
              </button>
            );
          })}
        </div>
      ) : null}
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
      <div className="mt-4 flex flex-wrap gap-2">
        <Button type="button" className={btnInk} disabled={disabled} onClick={onPlay}>
          <Play className="mr-2 h-4 w-4" />
          효과 보기
        </Button>
        {now === "lively" || now === "random" ? (
          <Button type="button" variant="outline" className={btnGhost} disabled={disabled} onClick={() => onChange({ fxTurn: ((style.fxTurn ?? 0) + 1) % 1000 })}>
            <RefreshCw className="mr-2 h-4 w-4" />
            {now === "random" ? "다시 섞기" : "다른 조합"}
          </Button>
        ) : null}
      </div>
    </StepCard>
  );
}
