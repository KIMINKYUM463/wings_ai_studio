"use client";

import { useEffect, useMemo, useState } from "react";
import { estimateTravelTimeline, ensureTravelFonts, loadTravelImages, travelEnding, type TravelFrameInput } from "@/lib/travel-shorts/render";
import { LITE_TEMPLATES } from "@/lib/travel-shorts/lite";
import { TRAVEL_TEMPLATES, TRAVEL_TEMPLATE_GROUPS, applyTemplate, templateOf } from "@/lib/travel-shorts/templates";
import { DEFAULT_TRAVEL_STYLE, selectedTravelScript, type TravelStyle } from "@/lib/travel-shorts/types";
import { FrameThumb } from "./SceneEditor";
import { NextButton, StepCard, chipClass, inputClass, labelClass, type TravelStepProps } from "./travel-ui";

/** 첫 자막이 다 떠 있는 시각 */
const CAPTION_SHOWN_SEC = 0.5;

/** 4단계: 내 사진과 제목이 들어간 화면을 보고 영상 디자인을 고름 (썰·리믹스 쇼핑숏폼의 템플릿 단계와 같은 자리) */
export function TravelTemplateStep({ project, update, onNext }: TravelStepProps) {
  const { lite } = project;
  const templates = lite ? LITE_TEMPLATES : TRAVEL_TEMPLATES;
  const variant = selectedTravelScript(project);
  const style = project.style ?? DEFAULT_TRAVEL_STYLE;
  const [images, setImages] = useState<TravelFrameInput["images"] | null>(null);
  const [fontTick, setFontTick] = useState(0);
  const [group, setGroup] = useState<string>("all");
  const [scene, setScene] = useState(0);

  const photoKey = project.photos.map((p) => p.id).join(",");
  useEffect(() => {
    let off = false;
    let loaded: TravelFrameInput["images"] | null = null;
    void loadTravelImages(project.photos, project.lite).then((map) => {
      if (off) return map.forEach((b) => b.close());
      loaded = map;
      setImages(map);
    });
    return () => {
      off = true;
      loaded?.forEach((b) => b.close());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photoKey]);

  useEffect(() => {
    let off = false;
    void Promise.all(templates.map((t) => ensureTravelFonts(applyTemplate(DEFAULT_TRAVEL_STYLE, t)))).then(() => void (off || setFontTick((n) => n + 1)));
    return () => {
      off = true;
    };
  }, []);

  const input = useMemo<TravelFrameInput | null>(
    () =>
      variant && images
        ? {
            variant,
            images,
            timeline: estimateTravelTimeline(variant),
            info: project.info,
            adLabel: project.adLabel,
            commentKeyword: project.publish?.commentKeyword ?? "",
            ending: travelEnding(project.ending, project.publish?.commentKeyword),
            style,
            focusX: new Map(project.photos.flatMap((p) => (typeof p.focusX === "number" ? [[p.id, p.focusX] as const] : []))),
            water: new Map(project.photos.flatMap((ph) => (ph.water ? [[ph.id, ph.water] as const] : []))),
            focusY: new Map(project.photos.flatMap((p) => (typeof p.focusY === "number" ? [[p.id, p.focusY] as const] : []))),
          }
        : null,
    [variant, images, project.info, project.adLabel, project.publish?.commentKeyword, project.ending, project.photos, style],
  );
  /** 카드마다 그 템플릿을 씌운 같은 장면 */
  const cards = useMemo(
    () => templates.map((t) => ({ t, input: input && { ...input, style: applyTemplate(style, t) } })),
    [input, style, templates],
  );

  if (!variant)
    return (
      <StepCard eyebrow="4단계 · 템플릿" title="영상 디자인 고르기">
        <p className="text-[15px] text-[#5c6170]">대본을 먼저 만들어 주세요. 3단계에서 AI로 만들거나 직접 쓸 수 있어요.</p>
      </StepCard>
    );

  const patchStyle = (next: Partial<TravelStyle>) => update((p) => ({ ...p, style: { ...(p.style ?? DEFAULT_TRAVEL_STYLE), ...next } }));
  const now = templateOf(style);
  const last = variant.scenes.length - 1;
  const spots = [...new Set([0, Math.floor(last / 2), last])];
  const at = (input?.timeline.scenes[Math.min(scene, last)]?.[0] ?? 0) + CAPTION_SHOWN_SEC;
  const showsTitle = Boolean(style.band) || !["clean", "jinny", "runbi", "may"].includes(style.look);

  return (
    <StepCard
      eyebrow="4단계 · 템플릿"
      title="영상 디자인 고르기"
      description="내 사진과 제목이 들어간 실제 화면이에요. 고른 디자인은 모든 장면에 똑같이 들어가요."
    >
      <div className={lite ? "" : "grid gap-7 lg:grid-cols-[290px_minmax(0,1fr)]"}>
        <div className={lite ? "hidden" : "lg:sticky lg:top-40 lg:self-start"}>
          <div className="mx-auto max-w-[290px] rounded-[44px] bg-[#0e1016] p-2.5">
            {input ? (
              <FrameThumb input={input} at={at} fontTick={fontTick} scale={2} label={`${now?.label ?? "직접 고친 디자인"} 미리보기`} className="block w-full rounded-[34px]" />
            ) : (
              <div className="aspect-[9/16] w-full animate-pulse rounded-[34px] bg-[#1b1e27] motion-reduce:animate-none" />
            )}
          </div>
          <div className="mt-3 flex justify-center gap-2" role="group" aria-label="미리볼 장면">
            {spots.map((s) => (
              <button key={s} type="button" aria-pressed={scene === s} className={chipClass(scene === s)} onClick={() => setScene(s)}>
                {s === 0 ? "처음" : s === last ? "마지막" : "중간"}
              </button>
            ))}
          </div>
          <p className="mt-3 text-center text-[15px] font-bold text-[#0e1016]" role="status">
            {now?.label ?? "직접 고친 디자인"}
          </p>
        </div>

        <div className="min-w-0">
          <div className={lite ? "hidden" : "flex flex-wrap gap-2"} role="group" aria-label="템플릿 종류">
            {[{ id: "all", label: "전체" }, ...TRAVEL_TEMPLATE_GROUPS].map((g) => (
              <button key={g.id} type="button" aria-pressed={group === g.id} className={chipClass(group === g.id)} onClick={() => setGroup(g.id)}>
                {g.label}
              </button>
            ))}
          </div>
          <div className={`grid grid-cols-2 gap-3 ${lite ? "mx-auto max-w-[560px] sm:gap-5" : "mt-4 sm:grid-cols-3 xl:grid-cols-4"}`} role="group" aria-label="템플릿">
            {cards
              .filter(({ t }) => group === "all" || t.group === group)
              .map(({ t, input: card }) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={now?.id === t.id}
                  onClick={() => update((p) => ({ ...p, style: applyTemplate(p.style ?? DEFAULT_TRAVEL_STYLE, t) }))}
                  className={`flex min-w-0 flex-col rounded-2xl border-2 p-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25 motion-reduce:transition-none ${
                    now?.id === t.id ? "border-[#0a7c86] bg-[#eef7f8]" : "border-[#e3e6ec] bg-white hover:border-[#c9ced8]"
                  }`}
                >
                  {card ? (
                    <FrameThumb input={card} at={CAPTION_SHOWN_SEC} fontTick={fontTick} scale={lite ? 2 : undefined} label="" className="block w-full rounded-xl border border-[#e3e6ec]" />
                  ) : (
                    <span className="block aspect-[9/16] w-full animate-pulse rounded-xl bg-[#eceef3] motion-reduce:animate-none" />
                  )}
                  <span className="mt-2 block text-[15px] font-bold leading-snug text-[#0e1016]">{t.label}</span>
                  <span className="mt-0.5 block text-[13px] leading-snug text-[#5c6170]">{t.description}</span>
                </button>
              ))}
          </div>

          {showsTitle ? (
            <div className="mt-7 grid gap-3 sm:grid-cols-2">
              {([0, 1] as const).map((row) => (
                <label key={row} className={labelClass}>
                  {row === 0 ? "제목 윗줄" : "제목 아랫줄 (강조 색)"}
                  <input
                    value={variant.headline[row]}
                    maxLength={20}
                    onChange={(e) =>
                      update((p) => ({
                        ...p,
                        variants: p.variants.map((v) =>
                          v === selectedTravelScript(p)
                            ? { ...v, headline: row === 0 ? [e.target.value, v.headline[1]] : [v.headline[0], e.target.value] }
                            : v,
                        ),
                      }))
                    }
                    className={`${inputClass} w-full border`}
                  />
                </label>
              ))}
            </div>
          ) : null}
          <label className={`mt-5 block ${labelClass}`}>
            채널 이름 (화면 아래에 작게, 비우면 안 나와요)
            <input value={style.handle} maxLength={24} placeholder="예: @trip.wings" onChange={(e) => patchStyle({ handle: e.target.value })} className={`${inputClass} w-full border`} />
          </label>
          {lite ? null : (
            <p className="mt-3 text-[15px] leading-relaxed text-[#5c6170]">글꼴, 자막 크기와 위치는 완성 단계의 &apos;자막 스타일&apos;에서 더 고칠 수 있어요.</p>
          )}
        </div>
      </div>
      <NextButton onClick={onNext} label="목소리 고르기" />
    </StepCard>
  );
}
