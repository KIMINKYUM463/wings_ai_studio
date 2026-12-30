"use client";

/** AI 영상 검수: 장면마다 클립을 보고 「다시 만들기」(고칠 점 버튼·메모) 또는 「빼기」(사진으로) — maystudio 검수 방식 */

import { useEffect, useState } from "react";
import { isAiClip } from "@/lib/travel-shorts/scene-edit";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TRAVEL_REVIEW_FIXES } from "@/lib/travel-shorts/review-fixes";
import type { TravelPhoto } from "@/lib/travel-shorts/types";
import { btnInk, chipClass, inputClass } from "./travel-ui";

type Review = NonNullable<TravelPhoto["review"]>;

function ClipThumb({ video }: { video: Blob }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const u = URL.createObjectURL(video);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [video]);
  if (!url) return <div className="aspect-[9/16] w-28 shrink-0 rounded-lg bg-black" />;
  return (
    <video
      src={`${url}#t=0.1`}
      muted
      loop
      playsInline
      controls
      preload="metadata"
      className="aspect-[9/16] w-28 shrink-0 rounded-lg bg-black object-cover"
    />
  );
}

export function TravelClipReview({
  photos,
  busy,
  open,
  onOpen,
  onReview,
  onDrop,
  onRedo,
  onUse,
}: {
  /** 장면에 쓰인 사진 (순서대로) */
  photos: TravelPhoto[];
  busy: boolean;
  open: boolean;
  onOpen: (open: boolean) => void;
  onReview: (photoId: string, review: Review) => void;
  /** 클립 빼고 사진으로 */
  onDrop: (photoId: string) => void;
  onRedo: () => void;
  /** 빼 둔 영상을 그래도 쓰기 */
  onUse: (photoId: string) => void;
}) {
  const clips = photos.filter((p) => isAiClip(p) || p.heldVideo);
  const redoCount = clips.filter((p) => p.review?.redo).length;
  if (!clips.length) return null;

  return (
    <div className="mt-5 border-t border-[#eef0f4] pt-4">
      <button
        type="button"
        onClick={() => onOpen(!open)}
        aria-expanded={open}
        className="text-sm font-semibold text-[#0a7c86] underline-offset-4 hover:underline"
      >
        {open ? "검수 닫기" : `AI 영상 검수하기 (${clips.length}개)`}
      </button>
      {open ? (
        <>
          <p className="mt-2 text-[13px] text-[#5c6170]">
            어색한 영상은 「다시 만들기」를 눌러 고르고, 고칠 점을 적은 뒤 맨 아래 버튼을 누르세요. 「빼기」는 그 장면을
            사진(카메라 움직임)으로 바꿔요. 원본과 다른 곳이 보이는 영상은 자동으로 빼 두고, 그 장면은 사진으로 나와요.
          </p>
          <ul className="mt-3 space-y-3">
            {clips.map((p, i) => {
              const r = p.review ?? {};
              const set = (patch: Partial<Review>) => onReview(p.id, { ...r, ...patch });
              return (
                <li key={p.id} id={`clip-${p.id}`} className="flex gap-3 rounded-xl border border-[#eef0f4] p-3">
                  <ClipThumb video={(p.video ?? p.heldVideo)!} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#0e1016]">
                      장면 {photos.indexOf(p) + 1}
                      {p.note ? <span className="font-normal text-[#5c6170]"> · {p.note}</span> : null}
                      {p.clipVersion && p.clipVersion > 1 ? (
                        <span className="ml-2 rounded-full bg-[#e6f4f5] px-2 py-0.5 text-xs text-[#0a7c86]">
                          다시 만듦 v{p.clipVersion}
                        </span>
                      ) : null}
                    </p>
                    {p.heldVideo ? (
                      <div className="mt-2">
                        <p className="text-[13px] text-[#6b4700]">영상에 넣지 않았어요. {p.clipNote}</p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button type="button" className={chipClass(false)} onClick={() => onUse(p.id)}>
                            그래도 쓰기
                          </button>
                          <button type="button" className={chipClass(false)} onClick={() => onDrop(p.id)}>
                            지우기
                          </button>
                        </div>
                      </div>
                    ) : (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button type="button" className={chipClass(!r.redo)} onClick={() => set({ redo: false })}>
                        좋음
                      </button>
                      <button type="button" className={chipClass(Boolean(r.redo))} onClick={() => set({ redo: true })}>
                        다시 만들기
                      </button>
                      <button type="button" className={chipClass(false)} onClick={() => onDrop(p.id)}>
                        빼기
                      </button>
                    </div>
                    )}
                    {r.redo ? (
                      <div className="mt-3">
                        <div className="flex flex-wrap gap-1.5" role="group" aria-label={`장면 ${i + 1} 고칠 점`}>
                          {TRAVEL_REVIEW_FIXES.map((f) => {
                            const on = r.fixes?.includes(f.id) ?? false;
                            return (
                              <button
                                key={f.id}
                                type="button"
                                aria-pressed={on}
                                className={`${chipClass(on)} px-3 py-1 text-[13px]`}
                                onClick={() =>
                                  set({ fixes: on ? r.fixes?.filter((x) => x !== f.id) : [...(r.fixes ?? []), f.id] })
                                }
                              >
                                {f.label}
                              </button>
                            );
                          })}
                        </div>
                        <input
                          value={r.note ?? ""}
                          onChange={(e) => set({ note: e.target.value })}
                          placeholder="그 밖에 고칠 점 (한국어로 적어도 돼요)"
                          aria-label={`장면 ${i + 1} 메모`}
                          className={`${inputClass} w-full border`}
                        />
                      </div>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
          <Button type="button" disabled={busy || !redoCount} onClick={onRedo} className={`${btnInk} mt-4`}>
            <RefreshCw className="mr-2 h-4 w-4" />
            {redoCount ? `고른 영상 ${redoCount}개 다시 만들기` : "다시 만들 영상을 고르세요"}
          </Button>
        </>
      ) : null}
    </div>
  );
}
