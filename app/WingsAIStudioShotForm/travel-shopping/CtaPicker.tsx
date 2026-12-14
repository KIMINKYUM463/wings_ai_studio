"use client";

import { Check } from "lucide-react";
import { TRAVEL_CTAS, applyCta, currentCta, travelEnding } from "@/lib/travel-shorts/cta";
import { TRAVEL_NO_VOICE } from "@/lib/travel-shorts/types";
import { inputClass, labelClass, type TravelStepProps } from "./travel-ui";

/** 대본을 쓰기 전에 마지막에 부탁할 말을 고름. 이미 쓴 대본이 있으면 바로 바뀜 */
export function CtaPicker({ project, update }: Pick<TravelStepProps, "project" | "update">) {
  const cta = currentCta(project);
  const chosen = TRAVEL_CTAS.find((c) => c.id === cta.kind)!;
  const ending = project.ending ?? chosen.ending;
  const keyword = project.publish?.commentKeyword;
  const silent = project.voice.voiceId === TRAVEL_NO_VOICE;
  return (
    <section aria-labelledby="cta-title" className="mb-8">
      <h3 id="cta-title" className={labelClass}>
        마지막에 부탁할 말
      </h3>
      <p className="mt-1 text-sm text-[#5c6170]">고른 말이 대본 끝, 게시글, 고정 댓글에 똑같이 들어가요.</p>
      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4" role="group" aria-labelledby="cta-title">
        {TRAVEL_CTAS.map((c) => {
          const on = c.id === cta.kind;
          return (
            <button
              key={c.id}
              type="button"
              aria-pressed={on}
              onClick={() => update((p) => applyCta(p, { ...currentCta(p), kind: c.id }))}
              className={`min-w-0 rounded-2xl border-2 p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25 motion-reduce:transition-none ${
                on ? "border-[#0a7c86] bg-[#eef7f8]" : "border-[#e3e6ec] bg-white hover:border-[#c9ced8]"
              }`}
            >
              <span className="flex items-center justify-between gap-2 text-[16px] font-bold text-[#0e1016]">
                {c.label}
                {on ? <Check className="h-4 w-4 text-[#0a7c86]" aria-hidden /> : null}
              </span>
              <span className="mt-1 block text-sm leading-snug text-[#5c6170]">{c.description}</span>
            </button>
          );
        })}
      </div>

      {cta.kind === "none" ? null : (
        <div className="mt-3 grid gap-x-3 gap-y-3 sm:grid-cols-[minmax(0,1fr)_160px]">
          <label className={labelClass}>
            문구{ending.includes("??") ? " (?? 자리에 키워드가 들어가요)" : ""}
            <input
              value={ending}
              maxLength={50}
              onChange={(e) => update((p) => applyCta(p, currentCta(p), { ending: e.target.value }))}
              className={`${inputClass} w-full border`}
            />
          </label>
          {ending.includes("??") ? (
            <label className={labelClass}>
              댓글 키워드
              <input
                value={keyword ?? ""}
                maxLength={8}
                placeholder="AI가 골라요"
                disabled={keyword === undefined}
                onChange={(e) => update((p) => applyCta(p, currentCta(p), { keyword: e.target.value }))}
                className={`${inputClass} w-full border`}
              />
            </label>
          ) : null}
          <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[15px] text-[#0e1016] sm:col-span-2">
            <input
              type="checkbox"
              checked={cta.spoken}
              onChange={(e) => update((p) => applyCta(p, { ...currentCta(p), spoken: e.target.checked }))}
              className="h-5 w-5 accent-[#0a7c86]"
            />
            {silent ? "마지막 자막으로 넣기" : "마지막 대사로 말하기"}
            <span className="text-sm text-[#5c6170]">
              {cta.spoken ? `끄면 말하지 않고 화면 아래 안내로만 떠요` : `지금은 화면 아래에 "${travelEnding(ending, keyword)}"로 떠요`}
            </span>
          </label>
        </div>
      )}
    </section>
  );
}
