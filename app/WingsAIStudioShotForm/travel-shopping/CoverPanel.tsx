"use client";

import { useEffect, useRef } from "react";
import { Image as ImageIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { drawTravelCover, type TravelFrameInput } from "@/lib/travel-shorts/render";
import {
  TRAVEL_COVERS,
  TRAVEL_FONTS,
  type TravelCoverId,
  type TravelPhoto,
  type TravelStyle,
} from "@/lib/travel-shorts/types";
import { StepCard, btnInk, chipClass, inputClass, labelClass, usePhotoUrls } from "./travel-ui";

/** 커버 한 장 미리보기 (고르는 버튼) */
function CoverThumb({
  input,
  cover,
  label,
  active,
  fontTick,
  onPick,
}: {
  input: TravelFrameInput;
  cover: TravelCoverId;
  label: string;
  active: boolean;
  fontTick: number;
  onPick: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (ctx) drawTravelCover(ctx, input, cover);
  }, [input, cover, fontTick]);
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={active}
      className={`overflow-hidden rounded-xl border-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25 motion-reduce:transition-none ${
        active ? "border-[#0a7c86]" : "border-[#e3e6ec] hover:border-[#c9ced8]"
      }`}
    >
      <canvas ref={ref} width={270} height={480} className="block w-full" />
      <span
        className={`block px-1 py-1.5 text-center text-[13px] font-semibold ${
          active ? "bg-[#eef7f8] text-[#0a7c86]" : "text-[#2a2e38]"
        }`}
      >
        {label}
      </span>
    </button>
  );
}

export function CoverPanel({
  input,
  style,
  photos,
  fontTick,
  patchStyle,
  onSave,
}: {
  input: TravelFrameInput;
  style: TravelStyle;
  /** 영상에 쓰는 사진 */
  photos: TravelPhoto[];
  fontTick: number;
  patchStyle: (next: Partial<TravelStyle>) => void;
  onSave: () => void;
}) {
  const urls = usePhotoUrls(photos);
  const text = style.coverText ?? ["", ""];
  const coverPhoto = photos.some((p) => p.id === style.coverPhotoId)
    ? style.coverPhotoId
    : input.variant.scenes[0]?.photoId;
  return (
    <StepCard
      title="썸네일"
      description="피드에 보이는 첫 장이에요. 문구·사진·글꼴은 썸네일에만 적용되고 영상은 그대로예요."
      actions={
        <Button type="button" className={btnInk} onClick={onSave}>
          <ImageIcon className="mr-2 h-4 w-4" />
          썸네일 저장
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {([0, 1] as const).map((row) => (
          <label key={row} className={labelClass}>
            {row === 0 ? "윗줄" : "아랫줄 (크게)"}
            <input
              value={text[row]}
              maxLength={20}
              onChange={(e) =>
                patchStyle({ coverText: row === 0 ? [e.target.value, text[1]] : [text[0], e.target.value] })
              }
              placeholder={input.variant.headline[row] || "문구를 적어 주세요"}
              className={`${inputClass} w-full border`}
            />
          </label>
        ))}
      </div>

      <p className={`mt-5 ${labelClass}`} id="cover-photo">
        사진
      </p>
      <div className="mt-2 flex flex-wrap gap-2" role="group" aria-labelledby="cover-photo">
        {photos.map((p, i) => (
          <button
            key={p.id}
            type="button"
            onClick={() => patchStyle({ coverPhotoId: p.id })}
            aria-pressed={coverPhoto === p.id}
            aria-label={`${i + 1}번 사진`}
            className={`h-[72px] w-[54px] overflow-hidden rounded-xl border-2 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25 ${
              coverPhoto === p.id ? "border-[#0a7c86]" : "border-transparent"
            }`}
          >
            {urls.get(p.id) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={urls.get(p.id)} alt="" className="h-full w-full object-cover" />
            ) : null}
          </button>
        ))}
      </div>

      <p className={`mt-5 ${labelClass}`} id="cover-font">
        썸네일 글꼴
      </p>
      <div className="mt-2 flex flex-wrap gap-2" role="group" aria-labelledby="cover-font">
        {[{ id: undefined, label: "디자인 기본" }, ...TRAVEL_FONTS].map((f) => (
          <button
            key={f.label}
            type="button"
            onClick={() => patchStyle({ coverFont: f.id })}
            aria-pressed={style.coverFont === f.id}
            className={chipClass(style.coverFont === f.id)}
          >
            {f.label}
          </button>
        ))}
      </div>

      <p className={`mt-5 ${labelClass}`}>디자인</p>
      <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4" role="group" aria-label="썸네일 디자인">
        {TRAVEL_COVERS.map((c) => (
          <CoverThumb
            key={c.id}
            input={input}
            cover={c.id}
            label={c.label}
            active={(style.cover ?? "auto") === c.id}
            fontTick={fontTick}
            onPick={() => patchStyle({ cover: c.id })}
          />
        ))}
      </div>
    </StepCard>
  );
}
