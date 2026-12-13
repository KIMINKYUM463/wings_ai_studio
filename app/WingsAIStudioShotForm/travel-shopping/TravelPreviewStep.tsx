"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  FileText,
  ImageIcon,
  Images,
  Loader2,
  Music,
  Pause,
  Play,
  Sparkles,
  Video,
  Maximize2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { TRAVEL_AFFILIATE_DISCLOSURE, translateReviewNote, writeTravelMotionPrompts } from "@/lib/travel-shorts/ai-client";
import { travelFixText } from "@/lib/travel-shorts/review-fixes";
import { TravelClipReview } from "./TravelClipReview";
import { renderTravelInCloud } from "@/lib/travel-shorts/cloud-render";
import {
  REPLICATE_KEY_MISSING,
  animateTravelPhotos,
  shotformReplicateKey,
} from "@/lib/travel-shorts/animate";
import {
  TRAVEL_CANVAS_H,
  TRAVEL_CANVAS_W,
  buildTravelSrt,
  disposeTravelVideos,
  drawTravelFrame,
  drawTravelCover,
  ensureTravelCoverFonts,
  estimateTravelTimeline,
  loadTravelImages,
  loadTravelVideos,
  prepareTravelSfx,
  recordTravelVideo,
  sceneIndexAt,
  travelCaptionY,
  travelEnding,
  type TravelFrameInput,
  type TravelTimeline,
} from "@/lib/travel-shorts/render";
import { getTravelLang } from "@/lib/travel-shorts/langs";
import { travelSfxPlan } from "@/lib/travel-shorts/sfx-plan";
import {
  DEFAULT_TRAVEL_STYLE,
  TRAVEL_CAPTION_SCALE,
  TRAVEL_CAPTION_Y,
  TRAVEL_FONTS,
  TRAVEL_LOOKS,
  TRAVEL_MAX_HASHTAGS,
  selectedTravelScript,
  travelScriptKey,
  type TravelStyle,
} from "@/lib/travel-shorts/types";
import {
  ErrorNote,
  StepCard,
  btnGhost,
  btnInk,
  btnPrimary,
  chipClass,
  downloadBlob,
  inputClass,
  labelClass,
  type TravelStepProps,
} from "./travel-ui";
import { CoverPanel } from "./CoverPanel";
import { EndingEditor } from "./EndingEditor";
import { useTravelDepth } from "./useTravelDepth";
import { FrameThumb, SceneEditor } from "./SceneEditor";
import { SfxPicker } from "./SfxPicker";
import { TravelLocalizePanel } from "./TravelLocalizePanel";
import { TravelSfxPanel } from "./TravelSfxPanel";
import { TravelTimelineBar } from "./TravelTimelineBar";

const PREVIEW_W = 360;
const EDIT_TABS = ["장면", "효과음", "자막 스타일", "썸네일", "움직이는 영상", "업로드", "해외버전"] as const;
type EditTab = (typeof EDIT_TABS)[number];
/** 첫 자막이 다 떠 있는 시각 — 0초는 자막이 나타나기 전이라 바뀐 글꼴이 안 보임 */
const CAPTION_SHOWN_SEC = 0.5;

function CopyBlock({ label, text }: { label: string; text: string }) {
  const [done, setDone] = useState(false);
  if (!text.trim()) return null;
  return (
    <div className="rounded-2xl border border-[#e3e6ec] bg-[#f8f9fb] p-4">
      <div className="mb-2 flex items-center justify-between gap-3">
        <span className="text-[13px] font-semibold text-[#5c6170]">
          {label}
        </span>
        <button
          type="button"
          aria-label={`${label} 복사`}
          className="flex h-8 items-center gap-1.5 rounded-lg border border-[#e3e6ec] bg-white px-2.5 text-[13px] font-semibold text-[#0a7c86] hover:border-[#0a7c86] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25"
          onClick={() => {
            void navigator.clipboard.writeText(text).then(() => {
              setDone(true);
              window.setTimeout(() => setDone(false), 1500);
            });
          }}
        >
          {done ? (
            <Check className="h-3.5 w-3.5" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
          {done ? "복사됨" : "복사"}
        </button>
      </div>
      <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-[#0e1016]">
        {text}
      </p>
    </div>
  );
}

export function TravelPreviewStep({
  project,
  update,
  onOpenProject,
}: Omit<TravelStepProps, "onNext"> & { onOpenProject: (id: string) => void }) {
  const [tab, setTab] = useState<EditTab>("장면");
  const [sfxAt, setSfxAt] = useState<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  /** 크게 보기 창. 열려 있는 동안은 큰 화면에만 그림 */
  const [big, setBig] = useState(false);
  const bigCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [bigTick, setBigTick] = useState(0);
  const attachBigCanvas = useCallback((el: HTMLCanvasElement | null) => {
    bigCanvasRef.current = el;
    setBigTick((n) => n + 1);
  }, []);
  const audioRef = useRef<HTMLAudioElement>(null);
  const rafRef = useRef(0);
  const [images, setImages] = useState<Map<string, ImageBitmap> | null>(null);
  const [videos, setVideos] = useState<Map<string, HTMLVideoElement>>(
    new Map(),
  );
  /** 멈춘 화면에서 클립 탐색(seek)이 끝나면 다시 그리기 위한 신호 */
  const [seekTick, setSeekTick] = useState(0);
  const style = project.style ?? DEFAULT_TRAVEL_STYLE;
  const patchStyle = (next: Partial<TravelStyle>) =>
    update((p) => ({
      ...p,
      style: { ...(p.style ?? DEFAULT_TRAVEL_STYLE), ...next },
    }));
  const depth = useTravelDepth(project.photos, !style.flat, (id, map) =>
    update((p) => ({ ...p, photos: p.photos.map((ph) => (ph.id === id ? { ...ph, depth: map } : ph)) })),
  );
  const cover = style.cover ?? "auto";
  const [logoImg, setLogoImg] = useState<ImageBitmap | null>(null);
  useEffect(() => {
    let off = false;
    if (!style.logo) return setLogoImg(null);
    fetch(style.logo)
      .then((r) => r.blob())
      .then((b) => createImageBitmap(b))
      .then((bmp) => void (off || setLogoImg(bmp)))
      .catch(() => setLogoImg(null));
    return () => {
      off = true;
    };
  }, [style.logo]);
  /** 로고는 긴 변 256px PNG 로 줄여 프로젝트에 저장 (투명 배경 유지) */
  const pickLogo = async (file: File | undefined) => {
    if (!file) return;
    try {
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, 256 / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas");
      c.width = Math.round(bmp.width * k);
      c.height = Math.round(bmp.height * k);
      c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
      patchStyle({ logo: c.toDataURL("image/png") });
    } catch {
      setError("로고 이미지를 읽지 못했어요. PNG나 JPG로 넣어 주세요.");
    }
  };
  const [coverFontTick, setCoverFontTick] = useState(0);
  /** 스타일 글꼴이 늦게 들어오면 다시 그림 */
  useEffect(() => {
    void ensureTravelCoverFonts(style).then(() => {
      setSeekTick((n) => n + 1);
      setCoverFontTick((n) => n + 1);
    });
  }, [style.look, style.font, style.coverFont]);
  const [animating, setAnimating] = useState("");
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const patchCaption = (next: Partial<TravelStyle>) => {
    patchStyle(next);
    if (!playing) setTime((t) => Math.max(t, CAPTION_SHOWN_SEC));
  };
  const [exporting, setExporting] = useState<number | null>(null);
  const [cloud, setCloud] = useState<{ label: string; ratio: number } | null>(
    null,
  );
  const cloudAbortRef = useRef<AbortController | null>(null);
  const [error, setError] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  const variant = selectedTravelScript(project);
  const audio =
    project.audio && project.audio.scriptKey === travelScriptKey(variant)
      ? project.audio
      : null;
  // 순서만 바뀌었을 때 다시 불러오면 쓰던 그림이 닫혀 화면이 죽음 → 정렬해서 비교
  const photoKey = project.photos.map((p) => p.id).sort().join(",");
  const photosRef = useRef(project.photos);
  photosRef.current = project.photos;

  useEffect(() => {
    let alive = true;
    let loaded: Map<string, ImageBitmap> | null = null;
    void loadTravelImages(photosRef.current).then((map) => {
      if (alive) {
        loaded = map;
        setImages(map);
      } else map.forEach((b) => b.close());
    });
    return () => {
      alive = false;
      loaded?.forEach((b) => b.close());
    };
  }, [photoKey]);

  const videoKey = project.photos
    .map((p) => `${p.id}:${p.video?.size ?? 0}`)
    .sort()
    .join(",");
  useEffect(() => {
    let alive = true;
    let loaded: Map<string, HTMLVideoElement> | null = null;
    void loadTravelVideos(photosRef.current).then((map) => {
      if (!alive) return disposeTravelVideos(map);
      loaded = map;
      map.forEach((video) =>
        video.addEventListener("seeked", () => setSeekTick((n) => n + 1)),
      );
      setVideos(map);
    });
    return () => {
      alive = false;
      if (loaded) disposeTravelVideos(loaded);
    };
  }, [videoKey]);

  const audioUrl = useMemo(
    () => (audio ? URL.createObjectURL(audio.blob) : ""),
    [audio],
  );
  useEffect(
    () => () => (audioUrl ? URL.revokeObjectURL(audioUrl) : undefined),
    [audioUrl],
  );

  const timeline: TravelTimeline | null = useMemo(() => {
    if (!variant) return null;
    return audio
      ? { scenes: audio.sceneTimes, durationSec: audio.durationSec }
      : estimateTravelTimeline(variant);
  }, [variant, audio]);

  const frameInput: TravelFrameInput | null = useMemo(
    () =>
      variant && images && timeline
        ? {
            variant,
            images,
            videos,
            timeline,
            info: project.info,
            adLabel: project.adLabel,
            commentKeyword: project.publish?.commentKeyword ?? "",
            ending: travelEnding(project.ending, project.publish?.commentKeyword),
            style,
            depth: style.flat
              ? undefined
              : new Map(project.photos.flatMap((ph) => (ph.depth ? [[ph.id, ph.depth] as const] : []))),
            logo: logoImg ?? undefined,
            focusX: new Map(
              project.photos.flatMap((ph) => (typeof ph.focusX === "number" ? [[ph.id, ph.focusX] as const] : [])),
            ),
          }
        : null,
    [
      variant,
      images,
      videos,
      timeline,
      project.photos,
      project.info,
      project.adLabel,
      project.publish?.commentKeyword,
      project.ending,
      style,
      logoImg,
    ],
  );

  const [thumbImg, setThumbImg] = useState<ImageBitmap | null>(null);
  useEffect(() => {
    let off = false;
    if (!project.thumb) return setThumbImg(null);
    void createImageBitmap(project.thumb.image).then(
      (bmp) => void (off || setThumbImg(bmp)),
      () => setThumbImg(null),
    );
    return () => {
      off = true;
    };
  }, [project.thumb]);
  /** 지금 고른 썸네일 한 장 (스튜디오에서 만든 것 또는 디자인 틀) */
  const drawCover = (ctx: CanvasRenderingContext2D, input: TravelFrameInput) =>
    cover === "custom" && thumbImg
      ? ctx.drawImage(thumbImg, 0, 0, ctx.canvas.width, ctx.canvas.height)
      : drawTravelCover(ctx, input, cover);
  const firstFrame = useMemo(() => {
    if (!project.coverFirst || !frameInput) return undefined;
    const c = document.createElement("canvas");
    c.width = TRAVEL_CANVAS_W;
    c.height = TRAVEL_CANVAS_H;
    drawCover(c.getContext("2d")!, frameInput);
    return c;
  }, [project.coverFirst, frameInput, cover, thumbImg, coverFontTick]);
  /** 맨 앞 썸네일까지 넣은, 실제로 저장되는 영상 */
  const videoInput = useMemo(
    () => (frameInput ? { ...frameInput, firstFrame } : null),
    [frameInput, firstFrame],
  );

  const draw = useCallback(
    (t: number, live = false) => {
      const ctx = (bigCanvasRef.current ?? canvasRef.current)?.getContext("2d");
      if (ctx && videoInput) drawTravelFrame(ctx, videoInput, t, live);
    },
    [videoInput],
  );

  useEffect(() => {
    if (!playing) draw(time);
  }, [draw, playing, time, seekTick, bigTick]);

  /** 재생 중에는 오디오 시계(없으면 실제 시간)를 기준으로 매 프레임 그림 */
  useEffect(() => {
    if (!playing || !timeline) return;
    const el = audioRef.current;
    const startedAt = performance.now() - time * 1000;
    const tick = () => {
      const t =
        el && audio ? el.currentTime : (performance.now() - startedAt) / 1000;
      if (t >= timeline.durationSec) {
        setPlaying(false);
        setTime(0);
        return;
      }
      draw(t, true);
      setTime(t);
      rafRef.current = requestAnimationFrame(tick);
    };
    if (el && audio) {
      el.currentTime = time;
      void el.play();
    }
    // 저장한 영상과 같은 효과음을 미리보기에서도 들려줌
    let stopSfx = () => {};
    if (style.sfx && variant) {
      const ctx = new AudioContext();
      let nodes: AudioBufferSourceNode[] = [];
      stopSfx = () => {
        nodes.forEach((n) => n.stop());
        void ctx.close().catch(() => undefined);
      };
      void prepareTravelSfx(ctx, ctx.destination, travelSfxPlan(timeline, variant.scenes)).then((play) => {
        if (ctx.state === "closed") return;
        nodes = play(ctx.currentTime, el && audio ? el.currentTime : (performance.now() - startedAt) / 1000);
      });
    }
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafRef.current);
      stopSfx();
      el?.pause();
    };
  }, [playing]);

  const exportVideo = async () => {
    if (!videoInput) return;
    setError("");
    setPlaying(false);
    const controller = new AbortController();
    abortRef.current = controller;
    setExporting(0);
    try {
      const { blob, ext, fps } = await recordTravelVideo({
        input: videoInput,
        audioBlob: audio?.blob ?? null,
        onProgress: (r) => setExporting(Math.min(1, r)),
        signal: controller.signal,
      });
      downloadBlob(blob, `${project.name || "travel-shorts"}.${ext}`);
      if (fps < 24)
        setError(
          fps === 0
            ? "저장하는 동안 이 탭이 가려져서 영상이 끊겼을 수 있어요. 올릴 영상은 '고화질 저장'으로 받아 주세요."
            : `이 PC에서는 초당 ${Math.round(fps)}장밖에 못 그려서 영상이 끊겨 보일 수 있어요. 올릴 영상은 '고화질 저장'으로 받아 주세요.`,
        );
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        setError(e instanceof Error ? e.message : "영상 저장 실패");
    } finally {
      setExporting(null);
      abortRef.current = null;
    }
  };

  /** 클라우드 PC 고화질 렌더 — 탭을 다른 곳으로 옮겨도 되고, 끝나면 mp4 로 받음 */
  const exportCloud = async () => {
    if (!variant || !timeline) return;
    setError("");
    setPlaying(false);
    const controller = new AbortController();
    cloudAbortRef.current = controller;
    setCloud({ label: "준비 중", ratio: 0 });
    try {
      const blob = await renderTravelInCloud({
        // 편집 뒤 안 맞는 옛 소리가 들어가지 않게, 지금 장면과 맞는 것만
        project: { ...project, audio, photos: await depth.settle(project.photos) },
        variant,
        timeline,
        firstFrame,
        onStatus: (label, ratio) => setCloud({ label, ratio }),
        signal: controller.signal,
      });
      downloadBlob(blob, `${project.name || "travel-shorts"}-HQ.mp4`);
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        setError(e instanceof Error ? e.message : "고화질 렌더 실패");
    } finally {
      setCloud(null);
      cloudAbortRef.current = null;
    }
  };

  const usedPhotos = variant
    ? project.photos.filter((p) =>
        variant.scenes.some((s) => s.photoId === p.id),
      )
    : [];
  const clipCount = usedPhotos.filter((p) => p.video).length;

  /** @param redo 검수에서 「다시 만들기」 표시한 클립만 고칠 점을 붙여 다시 만듦 */
  const animatePhotos = async (redo = false) => {
    if (!variant || !timeline) return;
    if (!shotformReplicateKey()) return setError(REPLICATE_KEY_MISSING);
    setError("");
    setPlaying(false);
    const redoPhotos = usedPhotos.filter((p) => p.video && p.review?.redo);
    const extraById = new Map<string, string>();
    if (redo) {
      setAnimating("고칠 점 정리 중");
      for (const p of redoPhotos) {
        const note = await translateReviewNote(p.review?.note ?? "");
        extraById.set(p.id, [travelFixText(p.review?.fixes), note].filter(Boolean).join(" "));
      }
    }
    let targets = redo ? redoPhotos.map((ph) => ({ ...ph, video: undefined })) : usedPhotos;
    if (!redo) {
      // maystudio: 대본 줄과 사진을 같이 보고 사진마다 움직임 한 줄 (카메라 이동을 영상 전체에 섞음)
      setAnimating("움직임 정하는 중");
      const prompts = await writeTravelMotionPrompts(usedPhotos.filter((p) => !p.video), variant);
      if (prompts.size) {
        targets = targets.map((ph) => (prompts.has(ph.id) ? { ...ph, motionPrompt: prompts.get(ph.id) } : ph));
        update((p) => ({
          ...p,
          photos: p.photos.map((ph) => (prompts.has(ph.id) ? { ...ph, motionPrompt: prompts.get(ph.id) } : ph)),
        }));
      }
    }
    const total = targets.filter((p) => !p.video).length;
    let finished = 0;
    setAnimating(`0/${total}`);
    const sceneSec = new Map(
      variant.scenes.map((s, i) => {
        const [start, end] = timeline.scenes[i] ?? [0, 4];
        return [s.photoId, end - start] as const;
      }),
    );
    try {
      const { failed } = await animateTravelPhotos(
        targets,
        sceneSec,
        (photoId, video) => {
          finished += 1;
          setAnimating(`${finished}/${total}`);
          update((p) => ({
            ...p,
            photos: p.photos.map((ph) =>
              ph.id === photoId
                ? {
                    ...ph,
                    video,
                    clipVersion: (ph.clipVersion ?? 1) + (redo ? 1 : 0),
                    review: redo ? undefined : ph.review,
                  }
                : ph,
            ),
          }));
        },
        Boolean(project.animatePeople),
        extraById,
      );
      if (failed.length)
        setError(`${failed.length}장은 영상으로 만들지 못했어요: ${failed[0]}`);
    } finally {
      setAnimating("");
    }
  };

  const clearClips = () =>
    update((p) => ({
      ...p,
      photos: p.photos.map(({ video: _video, ...ph }) => ph),
    }));

  const exportThumbnail = () => {
    if (!frameInput) return;
    const canvas = document.createElement("canvas");
    canvas.width = TRAVEL_CANVAS_W;
    canvas.height = TRAVEL_CANVAS_H;
    drawCover(canvas.getContext("2d")!, frameInput);
    canvas.toBlob(
      (blob) =>
        blob && downloadBlob(blob, `${project.name || "travel"}-thumbnail.png`),
      "image/png",
    );
  };

  /** 캐러셀: 커버 + 장면별 한 장(자막 포함)을 zip 으로. 클립 대신 사진으로 그림 */
  const exportCarousel = async () => {
    if (!frameInput || !timeline) return;
    setError("");
    try {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      const canvas = document.createElement("canvas");
      canvas.width = TRAVEL_CANVAS_W;
      canvas.height = TRAVEL_CANVAS_H;
      const ctx = canvas.getContext("2d")!;
      const shot = () =>
        new Promise<Blob>((resolve, reject) =>
          canvas.toBlob(
            (b) => (b ? resolve(b) : reject(new Error("이미지 변환 실패"))),
            "image/jpeg",
            0.92,
          ),
        );
      const stills = { ...frameInput, videos: undefined };
      drawCover(ctx, stills);
      zip.file("01-cover.jpg", await shot());
      for (const [i, [start, end]] of timeline.scenes.entries()) {
        // 자막이 다 뜨고 전환이 끝난 시점
        drawTravelFrame(ctx, stills, start + Math.min(1, (end - start) * 0.6));
        zip.file(`${String(i + 2).padStart(2, "0")}-scene.jpg`, await shot());
      }
      downloadBlob(
        await zip.generateAsync({ type: "blob" }),
        `${project.name || "travel"}-carousel.zip`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "캐러셀 저장 실패");
    }
  };

  if (!variant || !timeline) {
    return (
      <StepCard eyebrow="6단계 · 완성" title="미리보기">
        <p className="text-[15px] text-[#5c6170]">
          대본을 먼저 만들어 주세요. 3단계에서 AI로 만들거나 직접 쓸 수 있어요.
        </p>
      </StepCard>
    );
  }

  const pub = project.publish;
  const hashtags = pub?.hashtags.slice(0, TRAVEL_MAX_HASHTAGS).map((h) => `#${h}`).join(" ") ?? "";
  const lang = getTravelLang(style.lang);
  const disclosure = lang?.disclosure ?? TRAVEL_AFFILIATE_DISCLOSURE;
  const postText = [pub?.caption, hashtags, disclosure]
    .filter(Boolean)
    .join("\n\n");
  const keyword = pub?.commentKeyword.trim() || "링크";
  const pinnedComment = lang?.pinned(keyword) ?? `📌 숙소 정보는 댓글에 '${keyword}' 남기면 DM으로 보내드려요! (광고·제휴 링크 포함)`;
  const dmReply = project.info.bookingUrl.trim()
    ? [
        lang?.dm ?? `안녕하세요! 영상 속 숙소는 ${project.info.placeName.trim() || "여기"}예요 👇`,
        project.info.bookingUrl.trim(),
        project.info.priceText.trim()
          ? `💰 ${project.info.priceText.trim()}${lang ? "" : " (날짜별로 가격이 달라요)"}`
          : "",
        "",
        disclosure,
      ]
        .filter((line, i, arr) => line !== "" || arr[i - 1] !== "")
        .join("\n")
    : "";
  const firstLine = variant.scenes[0]?.line.trim() ?? "";
  const checklist: Array<{ ok: boolean; label: string }> = [
    {
      ok: variant.scenes.every((s) => s.line.trim()),
      label: "모든 장면에 대본이 있어요",
    },
    {
      ok: (Boolean(lang) || firstLine.replace(/\s/g, "").length <= 22) && Boolean(firstLine),
      label: "첫 장면 훅이 짧아요 (22자 이내)",
    },
    {
      ok: Boolean(audio),
      label: audio
        ? "음성이 지금 대본으로 만들어졌어요"
        : "음성이 없거나 대본과 안 맞아요 (장면 편집에서 다시 맞추기)",
    },
    {
      ok: timeline.durationSec >= 12 && timeline.durationSec <= 45,
      label: `영상 길이 12~45초 권장 (지금 ${timeline.durationSec.toFixed(0)}초)`,
    },
    {
      ok: usedPhotos.length >= 5,
      label: `사진 5장 이상 권장 (지금 ${usedPhotos.length}장)`,
    },
    {
      ok: Boolean(project.info.bookingUrl.trim()),
      label: "예약(제휴) 링크를 넣었어요",
    },
    { ok: project.adLabel, label: "영상 속 '광고' 표시가 켜져 있어요" },
    {
      ok: Boolean(pub?.caption.trim()) && Boolean(pub?.hashtags.length),
      label: "게시글 본문과 해시태그가 있어요",
    },
  ];
  const checklistDone = checklist.filter((c) => c.ok).length;

  const current = sceneIndexAt(timeline, time);
  /** 장면별 효과음을 통째로 바꿈. 전체 효과음을 꺼 둔 채 골라도 들리게 켬 */
  const setSceneSfx = (next: Array<string | undefined>) =>
    update((p) => ({
      ...p,
      style: { ...(p.style ?? DEFAULT_TRAVEL_STYLE), sfx: true },
      variants: p.variants.map((v) =>
        v === variant ? { ...v, scenes: v.scenes.map((s, i) => ({ ...s, sfx: next[i] })) } : v,
      ),
    }));
  /** @param stay 글을 고치는 중이면 화면을 움직이지 않음 */
  const seek = (sec: number, stay = false) => {
    setPlaying(false);
    setTime(sec);
    // 휴대폰에서는 미리보기가 화면 위로 벗어나 있음 (다 보이면 움직이지 않음)
    if (!stay) canvasRef.current?.scrollIntoView({ block: "nearest" });
  };

  const controls = (
    <div
      className="mx-auto mt-4 flex w-full items-center gap-3"
      style={{ maxWidth: PREVIEW_W + 20 }}
    >
      <Button
        type="button"
        size="icon"
        disabled={!frameInput || exporting !== null}
        onClick={() => setPlaying((v) => !v)}
        className={`${btnPrimary} h-11 w-11 shrink-0 rounded-full px-0`}
        aria-label={playing ? "일시정지" : "재생"}
      >
        {playing ? (
          <Pause className="h-4 w-4" />
        ) : (
          <Play className="h-4 w-4" />
        )}
      </Button>
      <input
        type="range"
        min={0}
        max={timeline.durationSec}
        step={0.05}
        value={time}
        onChange={(e) => seek(Number(e.target.value), true)}
        className="w-full accent-[#0a7c86] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25"
        aria-label="재생 위치"
      />
      <span className="w-20 shrink-0 text-right text-[13px] tabular-nums text-[#5c6170]">
        {time.toFixed(1)}/{timeline.durationSec.toFixed(1)}s
      </span>
    </div>
  );

  return (
    <div className="space-y-4">
      <section className="rounded-[20px] border border-[#e3e6ec] bg-white px-5 py-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="min-w-0 flex-1 basis-64">
            <h2 className="text-xl font-black tracking-[-0.02em]">{lang ? `${lang.name} 버전 완성` : "영상 완성"}</h2>
            <p className="mt-0.5 text-sm text-[#5c6170]">
              고화질 저장은 1~3분 걸리고 다른 탭을 봐도 돼요. 빠른 저장은 확인용이에요.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {cloud === null ? (
              <Button
                type="button"
                disabled={!frameInput || exporting !== null}
                onClick={() => void exportCloud()}
                className={btnPrimary}
              >
                <Video className="mr-2 h-4 w-4" />
                고화질 저장
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                className={btnGhost}
                onClick={() => cloudAbortRef.current?.abort()}
              >
                <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" />
                {cloud.label}
                {cloud.ratio > 0 ? ` ${Math.round(cloud.ratio * 100)}%` : ""} · 취소
              </Button>
            )}
            {exporting === null ? (
              <Button
                type="button"
                variant="outline"
                disabled={!frameInput || cloud !== null}
                onClick={() => void exportVideo()}
                className={btnGhost}
              >
                <Video className="mr-2 h-4 w-4" />
                빠른 저장
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                className={btnGhost}
                onClick={() => abortRef.current?.abort()}
              >
                <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" />
                녹화 중 {Math.round(exporting * 100)}% · 취소
              </Button>
            )}
          </div>
        </div>
          {exporting !== null ? (
            <div
              className="mt-4 h-2 overflow-hidden rounded-full bg-[#eceef3]"
              role="progressbar"
              aria-label="영상 녹화 진행"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(exporting * 100)}
            >
              <div
                className="h-full rounded-full bg-[#0a7c86] transition-[width] motion-reduce:transition-none"
                style={{ width: `${exporting * 100}%` }}
              />
            </div>
          ) : null}
          {!audio ? (
            <p
              role="status"
              className="mt-4 rounded-xl border border-[#f0dcae] bg-[#fdf8ec] px-4 py-3 text-sm text-[#7a5410]"
            >
              <Download className="mr-1 inline h-3.5 w-3.5" />
              음성이 없거나 대본과 맞지 않아요. 지금 저장하면 소리 없는 영상이
              됩니다.
            </p>
          ) : null}
          <ErrorNote message={error} />
      </section>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[324px_minmax(0,1fr)]">
        <section aria-label="미리보기" className="min-w-0 rounded-[20px] border border-[#e3e6ec] bg-white p-4">
          {/* 폰 프레임 */}
          <div
            className="mx-auto w-full rounded-[44px] bg-[#0e1016] p-2.5 shadow-[0_30px_60px_-30px_rgba(14,16,22,0.6)]"
            style={{ maxWidth: 290 }}
          >
            <div className="relative">
              <span
                aria-hidden
                className="absolute left-1/2 top-2.5 z-10 h-5 w-20 -translate-x-1/2 rounded-full bg-[#0e1016]"
              />
              <canvas
                ref={canvasRef}
                width={PREVIEW_W * 2}
                height={(PREVIEW_W * 2 * TRAVEL_CANVAS_H) / TRAVEL_CANVAS_W}
                style={{
                  width: "100%",
                  aspectRatio: `${TRAVEL_CANVAS_W} / ${TRAVEL_CANVAS_H}`,
                }}
                className="block rounded-[34px] bg-[#1b1e27]"
                aria-label="숏폼 미리보기 화면"
              />
            </div>
          </div>
          {audioUrl ? (
            <audio ref={audioRef} src={audioUrl} preload="auto" />
          ) : null}
          {controls}
          <Button type="button" variant="outline" className={`${btnGhost} mt-3 w-full`} disabled={!frameInput} onClick={() => setBig(true)}>
            <Maximize2 className="mr-2 h-4 w-4" />
            크게 보기
          </Button>
          <label
            className="mx-auto mt-3 flex w-full cursor-pointer items-center gap-2.5 text-sm text-[#2a2e38]"
            style={{ maxWidth: PREVIEW_W + 20 }}
          >
            <input
              type="checkbox"
              checked={project.adLabel}
              onChange={(e) =>
                update((p) => ({ ...p, adLabel: e.target.checked }))
              }
              className="h-5 w-5 shrink-0 accent-[#0a7c86]"
            />
            화면에 &apos;광고&apos; 표시 (제휴 링크를 쓰면 켜 두세요)
          </label>
        </section>

        {/* 넓은 화면: 높이는 미리보기에 맞추고 안에서 스크롤. 휴대폰: 타임라인 아래로 */}
        <section className="order-3 min-w-0 overflow-hidden rounded-[20px] border border-[#e3e6ec] bg-white lg:relative lg:order-2">
          <div className="flex min-h-0 flex-col lg:absolute lg:inset-0">
            <div
              className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-[#e3e6ec] px-4 py-3 [scrollbar-width:none]"
              role="tablist"
              aria-label="편집 메뉴"
            >
              {EDIT_TABS.map((x) => (
                <button
                  key={x}
                  type="button"
                  role="tab"
                  aria-selected={tab === x}
                  onClick={() => setTab(x)}
                  className={`shrink-0 ${chipClass(tab === x)}`}
                >
                  {x}
                </button>
              ))}
            </div>
            <div
              data-tab-scroll
              role="tabpanel"
              aria-label={tab}
              className="min-h-0 min-w-0 flex-1 overflow-y-auto [&>section+section]:border-t [&>section]:rounded-none [&>section]:border-0 [&>section]:!p-5 [&>section]:shadow-none"
            >
              {tab === "장면" && frameInput ? (
                <SceneEditor
                  project={project}
                  variant={variant}
                  frameInput={frameInput}
                  fontTick={coverFontTick}
                  disabled={exporting !== null || cloud !== null || !!animating}
                  update={update}
                  onSeek={seek}
                  current={current}
                  playing={playing}
                  onSfx={setSfxAt}
                />
              ) : null}
              {tab === "효과음" ? (
                <TravelSfxPanel
                  variant={variant}
                  timeline={timeline}
                  photos={project.photos}
                  on={style.sfx}
                  disabled={exporting !== null || cloud !== null}
                  current={current}
                  onToggle={(sfx) => patchStyle({ sfx })}
                  onChange={setSceneSfx}
                  onPick={setSfxAt}
                  onSeek={(sec) => seek(sec, true)}
                />
              ) : null}
              {tab === "자막 스타일" ? (
        <StepCard
          title="자막 스타일"
          description="스타일을 고르면 한 번에 바뀌고, 글꼴·자막 크기·위치·색은 아래에서 따로 고칠 수 있어요. 미리보기에 바로 보여요."
        >
          <p className={labelClass} id="style-band">
            화면 틀
          </p>
          <div className="mt-2 grid grid-cols-3 gap-2" role="group" aria-labelledby="style-band">
            {([
              [undefined, "꽉 찬 화면"],
              ["black", "검정 여백 + 제목"],
              ["white", "흰 여백 + 제목"],
            ] as const).map(([band, label]) => (
              <button
                key={label}
                type="button"
                onClick={() => patchCaption({ band })}
                aria-pressed={style.band === band}
                className={`flex flex-col items-center gap-2 rounded-2xl border-2 px-2 py-3 text-center text-[15px] font-bold text-[#0e1016] transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25 motion-reduce:transition-none ${
                  style.band === band ? "border-[#0a7c86] bg-[#eef7f8]" : "border-[#e3e6ec] bg-white hover:border-[#c9ced8]"
                }`}
              >
                {frameInput ? (
                  <FrameThumb
                    input={{ ...frameInput, style: { ...style, band } }}
                    at={CAPTION_SHOWN_SEC}
                    fontTick={coverFontTick}
                    label=""
                    className="block w-[72px] rounded-lg border border-[#e3e6ec]"
                  />
                ) : null}
                {label}
              </button>
            ))}
          </div>
          {style.band ? (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {([0, 1] as const).map((row) => (
                <label key={row} className={labelClass}>
                  {row === 0 ? "제목 윗줄" : "제목 아랫줄 (강조 색)"}
                  <input
                    value={variant.headline[row]}
                    maxLength={20}
                    onChange={(e) =>
                      update((p) => ({
                        ...p,
                        variants: p.variants.map((v, i) =>
                          i === p.selectedVariant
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

          <p className={`mb-2 mt-5 ${labelClass}`}>자막 스타일</p>
          <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="채널 스타일">
            {TRAVEL_LOOKS.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => patchStyle({ look: l.id })}
                aria-pressed={style.look === l.id}
                className={`rounded-2xl border-2 px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25 motion-reduce:transition-none ${
                  style.look === l.id
                    ? "border-[#0a7c86] bg-[#eef7f8]"
                    : "border-[#e3e6ec] bg-white hover:border-[#c9ced8]"
                }`}
              >
                <span className="block text-[15px] font-bold text-[#0e1016]">{l.label}</span>
                <span className="mt-0.5 block text-[13px] text-[#5c6170]">{l.description}</span>
              </button>
            ))}
          </div>

          <div className="flex gap-3">
            <div className="min-w-0 flex-1">
              <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
                <p className={labelClass} id="style-font">
                  글꼴
                </p>
                {style.font || style.captionScale || style.captionY || style.captionColor ? (
                  <button
                    type="button"
                    className={chipClass(false)}
                    onClick={() =>
                      patchCaption({
                        font: undefined,
                        captionScale: undefined,
                        captionY: undefined,
                        captionColor: undefined,
                      })
                    }
                  >
                    되돌리기
                  </button>
                ) : null}
              </div>
              <div className="mt-2 flex flex-wrap gap-2" role="group" aria-labelledby="style-font">
                {[{ id: undefined, label: "스타일 기본" }, ...TRAVEL_FONTS].map((f) => (
                  <button
                    key={f.label}
                    type="button"
                    onClick={() => patchCaption({ font: f.id })}
                    aria-pressed={style.font === f.id}
                    className={chipClass(style.font === f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <label className={`block ${labelClass}`}>
                  자막 크기 {Math.round((style.captionScale ?? 1) * 100)}%
                  <input
                    type="range"
                    min={TRAVEL_CAPTION_SCALE.min}
                    max={TRAVEL_CAPTION_SCALE.max}
                    step={0.05}
                    value={style.captionScale ?? 1}
                    onChange={(e) => patchCaption({ captionScale: Number(e.target.value) })}
                    className="mt-1 h-11 w-full accent-[#0a7c86]"
                  />
                </label>
                <label className={`block ${labelClass}`}>
                  자막 높이 (왼쪽이 위)
                  <input
                    type="range"
                    min={TRAVEL_CAPTION_Y.min}
                    max={TRAVEL_CAPTION_Y.max}
                    step={0.01}
                    value={travelCaptionY(style)}
                    onChange={(e) => patchCaption({ captionY: Number(e.target.value) })}
                    className="mt-1 h-11 w-full accent-[#0a7c86]"
                  />
                </label>
              </div>

              <p className={`mt-5 ${labelClass}`} id="style-caption-color">
                자막 색
              </p>
              <div className="mt-2 flex flex-wrap gap-2" role="group" aria-labelledby="style-caption-color">
                {[
                  [undefined, "스타일 기본"],
                  ["#ffffff", "흰색"],
                  ["#ffe14d", "노랑"],
                  ["#7ef0d8", "민트"],
                  ["#ff8fb1", "핑크"],
                ].map(([color, label]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => patchCaption({ captionColor: color })}
                    aria-pressed={style.captionColor === color}
                    className={chipClass(style.captionColor === color)}
                  >
                    {color ? (
                      <span
                        aria-hidden
                        className="mr-1.5 inline-block h-3 w-3 rounded-full border border-black/15 align-[-1px]"
                        style={{ background: color }}
                      />
                    ) : null}
                    {label}
                  </button>
                ))}
              </div>
              <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-2.5 text-[15px] font-semibold text-[#0e1016]">
                <input
                  type="checkbox"
                  checked={!style.plainCaption}
                  onChange={(e) => patchCaption({ plainCaption: e.target.checked ? undefined : true })}
                  className="h-5 w-5 shrink-0 accent-[#0a7c86]"
                />
                수영장·불멍 같은 핵심 단어만 다른 색으로
              </label>
            </div>
            {frameInput ? (
              <FrameThumb
                input={frameInput}
                at={CAPTION_SHOWN_SEC}
                fontTick={coverFontTick}
                label="자막 미리보기"
                className="sticky top-40 mt-5 block w-[84px] shrink-0 self-start rounded-xl shadow-md lg:hidden"
              />
            ) : null}
          </div>

          <p className={`mt-5 ${labelClass}`} id="style-accent">
            강조 색 (상단 둘째 줄)
          </p>
          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-labelledby="style-accent">
            {[
              ["", "스타일 기본"],
              ["#ffe14d", "노랑"],
              ["#7ef0d8", "민트"],
              ["#ff8fb1", "핑크"],
              ["#d8b46a", "골드"],
              ["#ffffff", "흰색"],
            ].map(([color, label]) => (
              <button
                key={label}
                type="button"
                onClick={() => patchStyle({ accent: color })}
                aria-pressed={style.accent === color}
                className={chipClass(style.accent === color)}
              >
                {color ? (
                  <span
                    aria-hidden
                    className="mr-1.5 inline-block h-3 w-3 rounded-full border border-black/15 align-[-1px]"
                    style={{ background: color }}
                  />
                ) : null}
                {label}
              </button>
            ))}
          </div>

          <div className="mt-5">
            <EndingEditor project={project} update={update} />
          </div>

          <label htmlFor="style-handle" className={`mt-5 block ${labelClass}`}>
            채널 이름 워터마크 (선택)
          </label>
          <input
            id="style-handle"
            value={style.handle}
            onChange={(e) => patchStyle({ handle: e.target.value.slice(0, 24) })}
            className={inputClass}
            placeholder="예: @trip.wings"
          />

          <p className={`mt-5 ${labelClass}`}>채널 로고 (선택 · 왼쪽 위)</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <label className={`${chipClass(false)} cursor-pointer`}>
              {style.logo ? "로고 바꾸기" : "로고 이미지 넣기"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => {
                  void pickLogo(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
            {style.logo ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={style.logo} alt="채널 로고" className="h-9 w-9 rounded-md border border-[#e3e6ec] object-contain" />
                <button type="button" className={chipClass(false)} onClick={() => patchStyle({ logo: undefined })}>
                  로고 빼기
                </button>
              </>
            ) : null}
          </div>
        </StepCard>
              ) : null}
              {tab === "움직이는 영상" ? (
        <>
        <StepCard
          title="입체 카메라"
          description="사진의 깊이를 읽어 가까운 것은 크게, 먼 것은 작게 움직여요. 사진에 없던 것이 생기지 않고 비용도 들지 않아요."
        >
          <label className="flex cursor-pointer items-center gap-2.5 text-[15px] font-semibold text-[#0e1016]">
            <input
              type="checkbox"
              checked={!style.flat}
              onChange={(e) => patchStyle({ flat: e.target.checked ? undefined : true })}
              className="h-5 w-5 shrink-0 accent-[#0a7c86]"
            />
            입체 카메라 쓰기
          </label>
          {style.flat ? null : (
            <p className="mt-2 flex items-center gap-2 text-[15px] text-[#5c6170]" role="status">
              {depth.busy ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : null}
              {depth.busy
                ? `사진 깊이 읽는 중 ${depth.ready}/${project.photos.length} (처음 한 번은 준비에 1분쯤 걸려요)`
                : `사진 ${depth.ready}/${project.photos.length}장 준비됐어요. 재생하면 바로 보여요.`}
            </p>
          )}
          {depth.error && !style.flat ? (
            <>
              <ErrorNote message={`깊이를 읽지 못한 사진은 평평하게 움직여요. (${depth.error})`} />
              <Button type="button" variant="outline" className={`${btnGhost} mt-2`} onClick={depth.retry}>
                다시 읽기
              </Button>
            </>
          ) : null}
        </StepCard>
        <StepCard
          title="AI 영상으로 바꾸기 (유료)"
          description="사진을 AI로 몇 초짜리 영상으로 바꿔요. 물결·커튼·구름처럼 장면에 있는 것만 자연스럽게 움직입니다."
        >
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              disabled={
                !!animating ||
                exporting !== null ||
                clipCount === usedPhotos.length
              }
              onClick={() => void animatePhotos()}
              className={btnInk}
            >
              {animating ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" />
              ) : (
                <Sparkles className="mr-2 h-4 w-4" />
              )}
              {animating
                ? `영상 만드는 중 ${animating}`
                : clipCount === usedPhotos.length
                  ? "모든 장면이 영상이에요"
                  : clipCount > 0
                    ? `남은 ${usedPhotos.length - clipCount}장 영상으로`
                    : `사진 ${usedPhotos.length}장 모두 영상으로`}
            </Button>
            {clipCount > 0 && !animating ? (
              <Button
                type="button"
                variant="outline"
                className={btnGhost}
                onClick={clearClips}
              >
                사진으로 되돌리기
              </Button>
            ) : null}
            <span className="text-sm text-[#5c6170]">
              영상 {clipCount}/{usedPhotos.length}장 · Replicate 유료(장당 수 초
              분량) · 1장에 1~2분
            </span>
          </div>
          <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-sm text-[#2a2e38]">
            <input
              type="checkbox"
              checked={Boolean(project.animatePeople)}
              onChange={(e) =>
                update((p) => ({ ...p, animatePeople: e.target.checked }))
              }
              className="mt-0.5 h-5 w-5 shrink-0 accent-[#0a7c86]"
            />
            <span>
              사람 등장 연출 (커플·가족 뒷모습, 물에 손 담그는 1인칭)
              <span className="mt-0.5 block text-[13px] text-[#5c6170]">
                다음에 만드는 영상부터 적용돼요. 인스타에 올릴 때 &apos;AI 정보&apos;
                표시를 켜 주세요.
              </span>
            </span>
          </label>
          <TravelClipReview
            photos={usedPhotos}
            busy={!!animating || exporting !== null}
            onReview={(photoId, review) =>
              update((p) => ({
                ...p,
                photos: p.photos.map((ph) => (ph.id === photoId ? { ...ph, review } : ph)),
              }))
            }
            onDrop={(photoId) =>
              update((p) => ({
                ...p,
                photos: p.photos.map((ph) =>
                  ph.id === photoId ? { ...ph, video: undefined, review: undefined } : ph,
                ),
              }))
            }
            onRedo={() => void animatePhotos(true)}
          />
        </StepCard>
        </>
              ) : null}
              {tab === "썸네일" && frameInput ? (
          <CoverPanel
            project={project}
            input={frameInput}
            style={style}
            photos={usedPhotos}
            fontTick={coverFontTick}
            patchStyle={patchStyle}
            drawCover={drawCover}
            onSave={exportThumbnail}
            onStudio={(thumb, lines) =>
              update((p) => ({
                ...p,
                thumb,
                style: { ...(p.style ?? DEFAULT_TRAVEL_STYLE), cover: "custom", coverText: lines, coverPhotoId: thumb.photoId },
              }))
            }
            onCoverFirst={(on) => {
              setPlaying(false);
              setTime(0);
              update((p) => ({ ...p, coverFirst: on }));
            }}
          />
              ) : null}
              {tab === "업로드" ? (
                <>
        <StepCard
          title="따로 받기"
          description="영상은 위의 고화질 저장으로 받아요. 썸네일, 사진 여러 장 게시물, 자막, 소리만 필요하면 여기서 받으세요."
        >
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className={btnGhost}
              disabled={!frameInput}
              onClick={exportThumbnail}
            >
              <ImageIcon className="mr-2 h-4 w-4" />
              썸네일 PNG
            </Button>
            <Button
              type="button"
              variant="outline"
              className={btnGhost}
              disabled={!frameInput}
              onClick={() => void exportCarousel()}
            >
              <Images className="mr-2 h-4 w-4" />
              캐러셀 ZIP
            </Button>
            <Button
              type="button"
              variant="outline"
              className={btnGhost}
              onClick={() =>
                downloadBlob(
                  new Blob([buildTravelSrt(variant, timeline)], {
                    type: "text/plain;charset=utf-8",
                  }),
                  `${project.name || "travel"}.srt`,
                )
              }
            >
              <FileText className="mr-2 h-4 w-4" />
              자막 SRT
            </Button>
            <Button
              type="button"
              variant="outline"
              className={btnGhost}
              disabled={!audio}
              onClick={() =>
                audio &&
                downloadBlob(
                  audio.blob,
                  `${project.name || "travel"}-voice.wav`,
                )
              }
            >
              <Music className="mr-2 h-4 w-4" />
              음성 WAV
            </Button>
          </div>
        </StepCard>
        <StepCard
          title={`업로드 전 체크 ${checklistDone}/${checklist.length}`}
          description="빠진 게 있어도 올릴 수는 있어요. 주황색 항목만 한 번 더 봐 주세요."
        >
          <ul className="space-y-2">
            {checklist.map((c) => (
              <li
                key={c.label}
                className={`flex items-start gap-2.5 text-sm ${
                  c.ok ? "text-[#2a2e38]" : "font-semibold text-[#a86a00]"
                }`}
              >
                <span
                  aria-hidden
                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                    c.ok
                      ? "bg-[#0a7c86] text-white"
                      : "border border-[#e2b65a] bg-[#fdf8ec] text-[#a86a00]"
                  }`}
                >
                  {c.ok ? <Check className="h-3 w-3" /> : "!"}
                </span>
                <span>
                  <span className="sr-only">{c.ok ? "완료: " : "확인 필요: "}</span>
                  {c.label}
                </span>
              </li>
            ))}
          </ul>
        </StepCard>

        <StepCard
          title="업로드 패키지"
          description="릴스·쇼츠에 그대로 붙여 넣으세요."
        >
          <div className="space-y-3">
            {pub?.titles.map((title, i) => (
              <CopyBlock key={title} label={`제목 ${i + 1}`} text={title} />
            ))}
            <CopyBlock
              label="게시글 (본문 + 해시태그 + 제휴 고지)"
              text={postText}
            />
            <CopyBlock label="고정 댓글" text={pinnedComment} />
            <CopyBlock label="DM 답장 (예약 링크)" text={dmReply} />
            {!dmReply ? (
              <p className="text-sm text-[#5c6170]">
                1단계에 예약 링크를 넣으면 DM 답장 문구도 만들어 드려요.
              </p>
            ) : null}
          </div>
        </StepCard>
                </>
              ) : null}
              {tab === "해외버전" ? (
                <TravelLocalizePanel project={project} variant={variant} onOpen={onOpenProject} />
              ) : null}
            </div>
          </div>
        </section>

        <div className="order-2 min-w-0 lg:order-3 lg:col-span-2">
          <TravelTimelineBar
            variant={variant}
            timeline={timeline}
            photos={project.photos}
            audio={audio}
            sfxOn={style.sfx}
            time={time}
            current={current}
            onSeek={(sec) => seek(sec)}
            onSfx={(scene) => {
              setTab("효과음");
              seek((timeline.scenes[scene]?.[0] ?? 0) + 0.3, true);
              setSfxAt(scene);
            }}
          />
        </div>
      </div>
      <Dialog open={big} onOpenChange={setBig}>
        {/* 흰 창 없이 휴대폰과 재생 막대만. 바깥을 누르거나 X 로 닫음 */}
        <DialogContent
          showCloseButton={false}
          className="w-auto max-w-none gap-0 border-0 bg-transparent p-0 text-[#0e1016] shadow-none sm:max-w-none"
        >
          <DialogTitle className="sr-only">크게 보기</DialogTitle>
          <DialogDescription className="sr-only">저장될 영상과 같은 크기로 그린 미리보기</DialogDescription>
          {/* 세로 화면 전체가 한눈에 들어오는 가장 큰 크기 */}
          <canvas
            ref={attachBigCanvas}
            width={TRAVEL_CANVAS_W}
            height={TRAVEL_CANVAS_H}
            onClick={() => setPlaying((v) => !v)}
            style={{
              height: "min(calc(100dvh - 120px), calc((100vw - 52px) * 16 / 9))",
              aspectRatio: `${TRAVEL_CANVAS_W} / ${TRAVEL_CANVAS_H}`,
            }}
            className="mx-auto block cursor-pointer rounded-[44px] border-[10px] border-[#0e1016] bg-[#1b1e27]"
            aria-label="큰 미리보기 화면. 누르면 재생하거나 멈춰요"
          />
          <div className="mx-auto mt-3 flex items-center gap-2 rounded-full bg-white py-1.5 pl-1.5 pr-2 [&>div]:mt-0">
            {controls}
            <DialogClose
              aria-label="닫기"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#5c6170] hover:bg-[#f0f2f5] hover:text-[#0e1016] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25"
            >
              <X className="h-5 w-5" />
            </DialogClose>
          </div>
        </DialogContent>
      </Dialog>
      <SfxPicker
        scene={sfxAt === null ? null : sfxAt + 1}
        value={sfxAt === null ? undefined : variant.scenes[sfxAt]?.sfx}
        onClose={() => setSfxAt(null)}
        onPick={(id) => {
          setSceneSfx(variant.scenes.map((s, i) => (i === sfxAt ? id : s.sfx)));
          setSfxAt(null);
        }}
      />
    </div>
  );
}
