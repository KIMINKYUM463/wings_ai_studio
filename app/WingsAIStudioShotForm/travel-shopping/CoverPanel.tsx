"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Check, Download, Loader2, Paintbrush, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { hasTravelAiKey, OPENAI_KEY_MISSING, suggestCoverTexts } from "@/lib/travel-shorts/ai-client";
import type { CoverIdea } from "@/lib/travel-shorts/cover-ideas";
import type { CapturedVideoFrame } from "@/lib/mvp-thumbnail-capture";
import { photoToVerticalDataUrl, type TravelFrameInput } from "@/lib/travel-shorts/render";
import { LITE_COVERS } from "@/lib/travel-shorts/lite";
import {
  TRAVEL_COVERS,
  type TravelPhoto,
  type TravelProject,
  type TravelStyle,
  pictureOf,
} from "@/lib/travel-shorts/types";
import { ErrorNote, StepCard, btnGhost, btnInk, btnPrimary, chipClass, inputClass, labelClass, usePhotoUrls } from "./travel-ui";

/** 리믹스 쇼핑숏폼과 같은 썸네일 편집기 (무거워서 열 때만 불러옴) */
const ThumbnailStudio = dynamic(
  () => import("../shortform-studio/MvpThumbnailAdvancedEditor").then((m) => m.MvpThumbnailAdvancedEditor),
  { ssr: false },
);

export function CoverPanel({
  project,
  input,
  style,
  photos,
  fontTick,
  patchStyle,
  drawCover,
  onSave,
  onStudio,
  onCoverFirst,
}: {
  project: TravelProject;
  input: TravelFrameInput;
  style: TravelStyle;
  /** 영상에 쓰는 사진 */
  photos: TravelPhoto[];
  fontTick: number;
  patchStyle: (next: Partial<TravelStyle>) => void;
  /** 지금 고른 썸네일을 그림 */
  drawCover: (ctx: CanvasRenderingContext2D, input: TravelFrameInput) => void;
  onSave: () => void;
  /** 스튜디오에서 만든 썸네일 저장 */
  onStudio: (thumb: NonNullable<TravelProject["thumb"]>, lines: [string, string]) => void;
  /** 영상 맨 앞에 넣기·빼기 */
  onCoverFirst: (on: boolean) => void;
}) {
  const urls = usePhotoUrls(photos);
  const text = style.coverText ?? ["", ""];
  const [ideas, setIdeas] = useState<CoverIdea[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const suggest = async () => {
    if (!hasTravelAiKey()) return setError(OPENAI_KEY_MISSING);
    setBusy(true);
    setError("");
    try {
      setIdeas(await suggestCoverTexts(project, input.variant));
    } catch (e) {
      setError(e instanceof Error ? e.message : "문구를 추천하지 못했어요.");
    } finally {
      setBusy(false);
    }
  };
  const coverPhoto = photos.some((p) => p.id === style.coverPhotoId)
    ? style.coverPhotoId
    : input.variant.scenes[0]?.photoId;
  const { thumb } = project;
  const custom = style.cover === "custom" && Boolean(thumb);
  const bigRef = useRef<HTMLCanvasElement>(null);
  // 스튜디오 그림은 늦게 불러와지므로 그릴 때마다 다시
  useEffect(() => {
    const ctx = bigRef.current?.getContext("2d");
    if (ctx) drawCover(ctx, input);
  }, [drawCover, input, fontTick]);
  const [frames, setFrames] = useState<CapturedVideoFrame[] | null>(null);
  const [studioPhoto, setStudioPhoto] = useState<string | undefined>();
  const [opening, setOpening] = useState(false);
  const openStudio = async () => {
    setOpening(true);
    setError("");
    try {
      setFrames(
        await Promise.all(
          photos.map(async (p, i) => ({
            id: p.id,
            timeSec: 0,
            label: `${i + 1}번 사진`,
            dataUrl: await photoToVerticalDataUrl(pictureOf(p), p.focusX, 1920, 0.9),
          })),
        ),
      );
      setStudioPhoto(coverPhoto);
    } catch {
      setError("사진을 불러오지 못해 스튜디오를 열 수 없어요. 새로고침한 뒤 다시 눌러 주세요.");
    } finally {
      setOpening(false);
    }
  };
  /** 같은 사진이면 만들던 것을 이어서 고침 */
  const keepDesign = thumb && thumb.photoId === coverPhoto ? thumb.design : null;
  const hooking = useMemo(
    () => ({ line1: text[0].trim() || input.variant.headline[0], line2: text[1].trim() || input.variant.headline[1] }),
    [text[0], text[1], input.variant.headline],
  );

  return (
    <StepCard
      title="썸네일"
      description={`피드에 보이는 첫 장이에요. ${project.lite ? "디자인과 사진을 고르고 문구를 적으세요." : "문구와 사진을 고르고, 디자인은 썸네일 스튜디오에서 고르세요."}`}
      actions={
        project.lite ? undefined : <Button type="button" className={btnInk} disabled={opening} onClick={() => void openStudio()}>
          {opening ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" />
          ) : (
            <Paintbrush className="mr-2 h-4 w-4" />
          )}
          {opening ? "여는 중" : thumb ? "썸네일 스튜디오에서 고치기" : "썸네일 스튜디오 열기"}
        </Button>
      }
    >
      <div className="mb-7 flex flex-col items-center gap-5 rounded-2xl bg-[#f4f6f9] p-5 sm:flex-row sm:items-center">
        <canvas
          ref={bigRef}
          width={540}
          height={960}
          role="img"
          aria-label="지금 고른 썸네일"
          className="w-[200px] shrink-0 rounded-2xl shadow-[0_16px_40px_-20px_rgba(14,16,22,0.5)]"
        />
        <div className="flex w-full min-w-0 flex-col gap-2.5">
          <p className="text-[17px] font-bold text-[#0e1016]">영상 맨 앞에 넣기</p>
          <p className="text-[15px] leading-relaxed text-[#5c6170]">
            첫 장면 한 장(0.01초)만 이 썸네일로 바뀌어요. 재생할 때는 거의 안 보이고, 올릴 때 표지로 고를 수 있어요.
          </p>
          <Button
            type="button"
            variant={project.coverFirst ? "outline" : "default"}
            aria-pressed={Boolean(project.coverFirst)}
            className={project.coverFirst ? btnGhost : btnPrimary}
            onClick={() => onCoverFirst(!project.coverFirst)}
          >
            {project.coverFirst ? <Check className="mr-2 h-4 w-4 text-[#0a7c86]" /> : null}
            {project.coverFirst ? "맨 앞에 들어가 있어요 (눌러서 빼기)" : "영상 맨 앞 0.01초에 넣기"}
          </Button>
          <Button type="button" variant="outline" className={btnGhost} onClick={onSave}>
            <Download className="mr-2 h-4 w-4" />
            썸네일만 저장 (1080×1920)
          </Button>
        </div>
      </div>
      {project.lite ? (
        <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="썸네일 디자인">
          {TRAVEL_COVERS.filter((c) => LITE_COVERS.includes(c.id)).map((c) => (
            <button key={c.id} type="button" aria-pressed={style.cover === c.id} className={chipClass(style.cover === c.id)} onClick={() => patchStyle({ cover: c.id })}>
              {c.label}
            </button>
          ))}
        </div>
      ) : null}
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

      <Button type="button" variant="outline" className={project.lite ? "hidden" : `${btnGhost} mt-3`} disabled={busy} onClick={() => void suggest()}>
        {busy ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" />
        ) : (
          <Sparkles className="mr-2 h-4 w-4" />
        )}
        {busy ? "문구 쓰는 중" : ideas.length ? "문구 다시 추천" : "AI 문구 추천"}
      </Button>
      <ErrorNote message={error} />
      {ideas.length ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-2" role="group" aria-label="추천 문구">
          {ideas.map((idea) => {
            const on = text[0] === idea.lines[0] && text[1] === idea.lines[1];
            return (
              <button
                key={idea.lines.join("/")}
                type="button"
                aria-pressed={on}
                onClick={() => patchStyle({ coverText: idea.lines })}
                className={`rounded-xl border-2 px-3.5 py-2.5 text-left text-[15px] font-bold leading-snug text-[#0e1016] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25 ${
                  on ? "border-[#0a7c86] bg-[#eef7f8]" : "border-[#e3e6ec] bg-white hover:border-[#c9ced8]"
                }`}
              >
                {idea.kind ? <span className="mb-0.5 block text-xs font-semibold text-[#5c6170]">{idea.kind}</span> : null}
                {idea.lines[0]}
                <br />
                {idea.lines[1]}
              </button>
            );
          })}
        </div>
      ) : null}

      {custom ? (
        <p className="mt-4 rounded-xl bg-[#eef7f8] px-4 py-3 text-[15px] text-[#0a5f67]">
          스튜디오에서 만든 썸네일이에요. 여기서 바꾼 문구와 사진은 스튜디오를 다시 열어 적용하면 바뀌어요.
        </p>
      ) : null}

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

      {frames ? (
        <ThumbnailStudio
          open
          travel
          onOpenChange={(open) => !open && setFrames(null)}
          backgroundUrl={keepDesign?.backgroundUrl || frames.find((f) => f.id === coverPhoto)?.dataUrl || frames[0]?.dataUrl || ""}
          videoFrames={frames}
          selectedVideoFrameId={studioPhoto ?? null}
          onSelectVideoFrame={(f) => setStudioPhoto(f.id)}
          hookingText={hooking}
          productName={project.info.placeName || project.name}
          initialDesign={keepDesign}
          onApply={(dataUrl, lines, design) => {
            void fetch(dataUrl)
              .then((r) => r.blob())
              .then((image) => onStudio({ image, design, photoId: studioPhoto }, [lines.line1, lines.line2]))
              .catch(() => setError("썸네일을 저장하지 못했어요. 스튜디오를 다시 열어 적용해 주세요."));
          }}
        />
      ) : null}
    </StepCard>
  );
}
