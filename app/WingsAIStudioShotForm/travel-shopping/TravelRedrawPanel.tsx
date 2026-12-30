"use client";

/** 작은 사진을 AI 로 새로 그리기: Replicate(유료·자동) 또는 Flow(무료·직접). 완성되면 바로 장면에 쓰임 */

import { useEffect, useState } from "react";
import { ExternalLink, Loader2, Sparkles, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { REDRAW_USD, needsRedraw, undoRedraw } from "@/lib/travel-shorts/redraw";
import type { TravelPhoto } from "@/lib/travel-shorts/types";
import { ErrorNote, btnGhost, btnInk, btnPrimary, panelClass, useBlobUrl } from "./travel-ui";
import type { TravelRedraw } from "./use-travel-redraw";

type Size = [number, number];

/** 사진마다 가로·세로 (파일이 바뀐 것만 다시 잼) */
function useSizes(photos: TravelPhoto[]): Map<Blob, Size> {
  const [sizes, setSizes] = useState(new Map<Blob, Size>());
  useEffect(() => {
    let gone = false;
    const missing = photos.map((p) => p.blob).filter((b) => !sizes.has(b));
    if (!missing.length) return;
    void Promise.all(
      missing.map(async (b): Promise<[Blob, Size]> => {
        const bmp = await createImageBitmap(b).catch(() => null);
        const size: Size = [bmp?.width ?? 0, bmp?.height ?? 0];
        bmp?.close();
        return [b, size];
      }),
    ).then((found) => !gone && setSizes((now) => new Map([...now, ...found])));
    return () => {
      gone = true;
    };
  }, [photos, sizes]);
  return sizes;
}

function Picture({ blob, label, size }: { blob: Blob; label: string; size?: Size }) {
  const url = useBlobUrl(blob);
  return (
    <figure className="min-w-0 max-w-[180px] flex-1">
      <div className="flex aspect-[9/16] items-center justify-center overflow-hidden rounded-xl bg-[#0e1016]">
        {url ? <img src={url} alt={label} className="h-full w-full object-contain" /> : null}
      </div>
      <figcaption className="mt-1.5 text-center text-[13px] text-[#5c6170]">
        {label}
        {size?.[0] ? ` · ${size[0]}×${size[1]}` : ""}
      </figcaption>
    </figure>
  );
}

const usd = (n: number) => `약 ${(n * REDRAW_USD).toFixed(2)}달러`;

export function TravelRedrawPanel({
  photos,
  redraw,
  clipping,
  onPatch,
}: {
  photos: TravelPhoto[];
  redraw: TravelRedraw;
  /** AI 영상으로 만드는 중인 사진 id */
  clipping: string[];
  onPatch: (id: string, patch: Partial<TravelPhoto>) => void;
}) {
  const [all, setAll] = useState(false);
  const sizes = useSizes(photos);
  const stills = photos.filter((p) => !p.video && !clipping.includes(p.id));
  const isSmall = (p: TravelPhoto) => {
    const [w, h] = sizes.get(p.blob) ?? [0, 0];
    return w > 0 && !p.original && needsRedraw(w, h);
  };
  const small = stills.filter(isSmall);
  const todo = small.filter((p) => !redraw.working.includes(p.id));
  const shown = stills.filter((p) => all || isSmall(p) || p.original || redraw.working.includes(p.id));
  const hidden = stills.length - shown.length;

  return (
    <section aria-labelledby="ai-redraw" className={`mt-6 ${panelClass}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 max-w-2xl">
          <h3 id="ai-redraw" className="text-[16px] font-bold text-[#0e1016]">
            AI로 고화질 다시 그리기
          </h3>
          <p className="mt-1 text-[14px] leading-relaxed text-[#5c6170]">
            {small.length
              ? `작은 사진 ${small.length}장은 영상을 만들 때 무료로 선명하게 다듬어요. 그래도 아쉬울 때만 쓰세요. `
              : "흐려질 만큼 작은 사진은 없어요. "}
            사진은 참고만 하고 세로 화면을 새로 그려서 바로 장면에 넣어요. 실제 숙소와 다르면 「새로 만들기」를 누르세요. 자동은 내 Replicate 계정에서 결제돼요.
          </p>
          <p className="mt-1 text-[13px] leading-relaxed text-[#5c6170]">
            자동으로 그리는 중에 창을 닫았다면 1시간 안에 이 프로젝트를 다시 열어 주세요. 완성된 그림은 1시간만 보관돼요.
          </p>
        </div>
        {todo.length ? (
          <Button type="button" className={btnInk} onClick={() => void redraw.auto(todo)}>
            <Sparkles className="mr-2 h-4 w-4" aria-hidden />
            작은 사진 {todo.length}장 자동으로 ({usd(todo.length)})
          </Button>
        ) : null}
      </div>

      {shown.length ? (
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((p) => {
            const index = photos.indexOf(p);
            const name = `${index + 1}번 사진`;
            const got = p.original ? sizes.get(p.blob) : undefined;
            return (
              <li key={p.id} className="flex flex-col gap-3 rounded-2xl border border-[#e3e6ec] bg-white p-4">
                <p className="truncate text-[14px] font-bold text-[#0e1016]">
                  {name}
                  {p.note ? <span className="font-normal text-[#5c6170]"> · {p.note}</span> : null}
                </p>
                <div className="flex gap-3">
                  <Picture
                    blob={p.original?.blob ?? p.blob}
                    label="원본"
                    size={p.original ? undefined : sizes.get(p.blob)}
                  />
                  {p.original ? <Picture blob={p.blob} label="새 그림" size={got} /> : null}
                </div>
                {got?.[0] && got[0] < 1080 ? (
                  <p className="text-[13px] leading-relaxed text-[#6b4700]">
                    받은 그림이 1080보다 작아요. Flow에서 2K로 내려받아 올리면 더 선명해요.
                  </p>
                ) : null}
                {redraw.working.includes(p.id) ? (
                  <p role="status" className="flex items-center gap-2 text-[14px] font-bold text-[#0a7c86]">
                    <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />
                    새로 그리는 중이에요
                  </p>
                ) : (
                  <div className="mt-auto flex flex-wrap gap-2">
                    <Button
                      type="button"
                      className={btnPrimary}
                      aria-label={`${name} ${p.original ? "새로 만들기" : "자동으로 그리기"}`}
                      onClick={() => void redraw.auto([p])}
                    >
                      <Sparkles className="mr-1.5 h-4 w-4" aria-hidden />
                      {p.original ? "새로 만들기" : "자동으로 그리기"} ({usd(1)})
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className={btnGhost}
                      aria-label={p.original ? `${name} Flow로 영상 만들기` : `${name} Flow로 그리기`}
                      onClick={() => void redraw.toFlow(p, index, p.original ? "video" : "image")}
                    >
                      <ExternalLink className="mr-1.5 h-4 w-4" aria-hidden />
                      {p.original ? "Flow로 영상 만들기 (무료)" : "Flow로 그리기 (무료)"}
                    </Button>
                    <label
                      className={`${btnGhost} inline-flex cursor-pointer items-center has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-[#0a7c86]/25`}
                    >
                      <Upload className="mr-1.5 h-4 w-4" aria-hidden />
                      결과 올리기
                      <input
                        type="file"
                        accept="image/*,video/mp4,video/quicktime,video/webm"
                        aria-label={`${name} 결과 올리기`}
                        className="sr-only"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          if (file) void redraw.receive(p.id, file);
                        }}
                      />
                    </label>
                    {p.original ? (
                      <button
                        type="button"
                        className="h-11 px-2 text-sm font-semibold text-[#5c6170] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25"
                        onClick={() => onPatch(p.id, undoRedraw(p))}
                      >
                        원래 사진으로
                      </button>
                    ) : null}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}

      {hidden > 0 || all ? (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className="mt-4 text-sm font-semibold text-[#0a7c86] underline-offset-4 hover:underline"
        >
          {all ? "작은 사진만 보기" : `다른 사진 ${hidden}장도 보기`}
        </button>
      ) : null}
      {redraw.status ? (
        <p role="status" className="mt-4 rounded-xl bg-[#eef7f8] px-4 py-3 text-[14px] leading-relaxed text-[#0a5c64]">
          {redraw.status}
        </p>
      ) : null}
      <ErrorNote message={redraw.error} />
    </section>
  );
}
