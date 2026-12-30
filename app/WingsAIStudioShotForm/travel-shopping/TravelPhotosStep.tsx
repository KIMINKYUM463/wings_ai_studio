"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ImagePlus,
  Loader2,
  Plus,
  Sparkles,
  RefreshCw,
  Trash2,
  Undo2,
  Video,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  classifyTravelPhotos,
  hasTravelAiKey,
  pickTravelPhotos,
} from "@/lib/travel-shorts/ai-client";
import { alignScenesToPhotos, freeMotions, isAiClip, movePhotoScene, movePhotoTo, patchTravelPhoto, sortPhotosByScenes } from "@/lib/travel-shorts/scene-edit";
import { videoPosterBlob } from "@/lib/travel-shorts/render";
import { CLIP_WAYS, clipWayOf, clipWon } from "@/lib/travel-shorts/clip-quality";
import { FREE_MOTION, SHOT_LABELS, type ClipShot } from "@/lib/travel-shorts/clip-shot";
import {
  TRAVEL_MAX_PHOTOS,
  TRAVEL_PHOTO_ROLES,
  type TravelPhoto,
  type TravelPhotoRole,
} from "@/lib/travel-shorts/types";
import { CroppedPhoto, PhotoZoom } from "./PhotoZoom";
import {
  PhotoArrangeScene,
  arrangeFinaleMs,
  type ArrangeState,
} from "./PhotoArrangeScene";
import {
  BusyNote,
  ErrorNote,
  NextButton,
  StepCard,
  assertPhotoOpens,
  btnGhost,
  btnInk,
  isPhotoFile,
  panelClass,
  useBlobUrl,
  usePhotoUrls,
  type TravelStepProps,
} from "./travel-ui";
import { TravelClipReview } from "./TravelClipReview";
import { mustRedraw, redrawQualityOf, redrawWon } from "@/lib/travel-shorts/redraw";
import { TravelRedrawPanel, usePhotoSizes } from "./TravelRedrawPanel";
import { type TravelClips } from "./use-travel-clips";
import type { TravelRedraw } from "./use-travel-redraw";
import type { SharpPhotos } from "./use-sharp-photos";

/** 프로젝트가 브라우저(IndexedDB)에 통째로 저장되므로 너무 큰 원본은 막음 */
const MAX_VIDEO_BYTES = 60 * 1024 * 1024;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const ROLE_COLOR: Record<TravelPhotoRole, string> = {
  water: "bg-cyan-100 text-cyan-800",
  hero: "bg-amber-100 text-amber-800",
  room: "bg-sky-100 text-sky-800",
  unique: "bg-violet-100 text-violet-800",
  food: "bg-rose-100 text-rose-800",
  around: "bg-emerald-100 text-emerald-800",
};

/** 좋은 여행 숏폼 사진 구성인지 짧게 점검 */
function compositionTips(photos: TravelPhoto[]): string[] {
  const count = (role: TravelPhotoRole) =>
    photos.filter((p) => p.role === role).length;
  const tips: string[] = [];
  if (photos.length < 5)
    tips.push(
      `사진이 ${photos.length}장이에요. 7~10장이면 22~35초 영상이 됩니다.`,
    );
  if (!count("water") && !count("hero"))
    tips.push("첫 컷으로 쓸 물놀이(수영장·자쿠지)나 '시선 강탈' 사진이 없어요.");
  if (!count("room"))
    tips.push("객실 사진이 한 장은 있어야 예약 문의로 이어져요.");
  if (count("water") + count("hero") + count("unique") < 2)
    tips.push("여기서만 볼 수 있는 장면이 2장 이상이면 저장·공유가 늘어요.");
  return tips;
}

function CardVideo({ file }: { file: Blob }) {
  const url = useBlobUrl(file);
  return url ? (
    <video src={url} autoPlay muted loop playsInline className="h-full w-full object-cover" />
  ) : null;
}

/** 누르면 프롬프트 칸에 붙는 움직임 예시 (사진에 그게 보일 때 쓰기) */
const MOTION_EXAMPLES = ["파도가 크게 쳐요", "김이 피어올라요", "나무가 바람에 흔들려요", "구름이 빠르게 흘러가요", "물이 반짝이며 일렁여요", "불빛이 반짝여요"];

const cardBtn =
  "flex h-11 flex-1 items-center justify-center gap-1.5 text-[13px] font-bold text-[#0a7c86] hover:bg-[#eef7f8] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-[#0a7c86]/40 disabled:opacity-50";

export function TravelPhotosStep({
  project,
  update,
  onNext,
  clips,
  redraw,
  sharp,
}: TravelStepProps & { clips: TravelClips; redraw?: TravelRedraw; sharp?: SharpPhotos }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [scene, setScene] = useState<ArrangeState | null>(null);
  const busy = scene !== null;
  const making = clips.working.length;
  const [reviewing, setReviewing] = useState(false);
  /** 영상으로 만들려고 고른 사진 id */
  const [chosen, setChosen] = useState<string[]>([]);
  /** 크게 보는 사진 id */
  const [zoomed, setZoomed] = useState("");
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  /** 끌어 옮기는 사진 id 와 놓을 자리 */
  const [dragId, setDragId] = useState("");
  const [overId, setOverId] = useState("");
  const { photos, sparePhotos: spares = [] } = project;
  const urls = usePhotoUrls(spares);

  const setPhotos = (next: TravelPhoto[], nextSpares = spares) =>
    update((p) => ({
      ...p,
      photos: next,
      sparePhotos: nextSpares,
      variants: p.variants.map((v) => alignScenesToPhotos(v, p.photos, next)),
    }));

  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const room = TRAVEL_MAX_PHOTOS - photos.length;
    const picked = Array.from(files)
      .filter((f) => isPhotoFile(f) || f.type.startsWith("video/"))
      .slice(0, room);
    if (files.length > room)
      setError(
        `사진·영상은 합쳐서 최대 ${TRAVEL_MAX_PHOTOS}개까지 넣을 수 있어요.`,
      );
    else setError("");
    const added: TravelPhoto[] = [];
    for (const [i, file] of picked.entries()) {
      const isVideo = file.type.startsWith("video/");
      if (isVideo && file.size > MAX_VIDEO_BYTES) {
        setError(
          `영상은 ${MAX_VIDEO_BYTES / 1024 / 1024}MB 이하로 올려 주세요. (${file.name})`,
        );
        continue;
      }
      try {
        if (!isVideo) await assertPhotoOpens(file);
        added.push({
          id: `ph-${Date.now().toString(36)}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          blob: isVideo ? await videoPosterBlob(file) : file,
          ...(isVideo ? { video: file } : {}),
          role: photos.length + added.length === 0 ? "hero" : "room",
        });
      } catch (e) {
        setError(e instanceof Error ? e.message : "파일을 읽지 못했습니다.");
      }
    }
    if (added.length)
      update((p) => {
        const next = [...p.photos, ...added];
        return { ...p, photos: next, variants: p.variants.map((v) => alignScenesToPhotos(v, p.photos, next)) };
      });
  };

  const moveTo = (from: number, to: number) => {
    const next = movePhotoTo(photos, from, to);
    if (next === photos) return;
    update((p) => ({
      ...p,
      photos: next,
      variants: p.variants.map((v) => movePhotoScene(v, next, photos[from]!.id, to > from)),
    }));
  };

  const patchPhoto = (id: string, patch: Partial<TravelPhoto>) =>
    setPhotos(photos.map((p) => (p.id === id ? { ...p, ...patch } : p)));

  /** 가져온 사진 전체에서 쓸 것만 골라 영상 순서로 놓음. 움직이는 영상은 항상 남김 */
  const arrange = async () => {
    if (!hasTravelAiKey()) {
      setError("AI가 사진을 고르려면 설정에서 OpenAI 또는 Gemini API 키를 먼저 넣어 주세요.");
      return;
    }
    const all = [...photos, ...spares];
    const clips = all.filter((p) => p.video);
    setError("");
    setScene({ all, picked: null, done: false });
    window.scrollTo({ top: 0, behavior: "smooth" });
    // 라이트판은 장면 없이 바로
    const show = (ms: number) => (project.lite ? undefined : wait(ms));
    try {
      // AI 답이 너무 빨라도 장면이 보이게 최소 시간을 둠
      const [stills] = await Promise.all([
        pickTravelPhotos(all.filter((p) => !p.video)),
        show(4500),
      ]);
      const picked = [...clips, ...stills].slice(0, TRAVEL_MAX_PHOTOS);
      setScene({ all, picked, done: false });
      const [kept] = await Promise.all([
        classifyTravelPhotos(picked),
        show(2500),
      ]);
      setScene({ all, picked: kept, done: true });
      await show(arrangeFinaleMs(kept.length));
      update((p) => {
        if (p.id !== project.id) return p;
        const variants = p.variants.map((v) => alignScenesToPhotos(v, p.photos, kept));
        return {
          ...p,
          // 대본이 있으면 영상(문장) 순서대로 보여 줌
          photos: sortPhotosByScenes(kept, (variants[p.selectedVariant] ?? variants[0])?.scenes ?? []),
          sparePhotos: all.filter((x) => !kept.some((k) => k.id === x.id)),
          arrangePending: false,
          variants,
        };
      });
    } catch (e) {
      update((p) => ({ ...p, arrangePending: false }));
      setError(e instanceof Error ? e.message : "사진 분류에 실패했습니다.");
    } finally {
      setScene(null);
    }
  };

  // 숙소 사진을 새로 가져온 뒤 처음 들어오면 바로 배치
  const started = useRef(false);
  useEffect(() => {
    if (!project.arrangePending || started.current || !hasTravelAiKey()) return;
    started.current = true;
    void arrange();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const useSpare = (photo: TravelPhoto) => {
    if (photos.length >= TRAVEL_MAX_PHOTOS) {
      setError(`영상에는 ${TRAVEL_MAX_PHOTOS}장까지 쓸 수 있어요. 위에서 한 장을 빼고 넣어 주세요.`);
      return;
    }
    setError("");
    setPhotos([...photos, photo], spares.filter((p) => p !== photo));
  };

  const tips = compositionTips(photos);
  const picked = photos.filter((p) => chosen.includes(p.id) && !p.video && !clips.working.includes(p.id));

  const way = clipWayOf(project);
  const redoing = photos.filter((p) => isAiClip(p) && p.review?.redo);
  const [freeNote, setFreeNote] = useState("");
  const sizes = usePhotoSizes(photos);
  /** 효과를 넣거나 영상으로 만들기 전에 새로 그릴 사진 (그 값도 함께 결제됨) */
  const isRaw = (p: TravelPhoto) => mustRedraw(p, ...(sizes.get(p.blob) ?? [9999, 9999]));
  const drawFirst = (way === "free" ? picked : [...picked, ...redoing]).filter((p) => isRaw(p) && !p.heldRedraw && !redraw?.working.includes(p.id));
  /** 무료 효과는 결제하지 않음: 새 그림이 준비된 사진에만 넣고, 나머지는 그리는 방법을 직접 고르게 함 */
  const freeReady = picked.filter((p) => !isRaw(p));
  const freeWait = picked.filter((p) => isRaw(p) && !redraw?.working.includes(p.id));

  const makePicked = () => {
    setFreeNote("");
    if (way !== "free") {
      setChosen([]);
      return void clips.make(picked, false, redraw?.prepare);
    }
    const ids = new Set(freeReady.map((p) => p.id));
    setChosen((now) => now.filter((id) => !ids.has(id)));
    const wanted = new Map(freeReady.map((p) => [p.id, p.userShot && FREE_MOTION[p.userShot]]));
    update((p) => ({ ...p, variants: p.variants.map((v) => freeMotions(v, ids, wanted)) }));
    setFreeNote(
      project.variants.length
        ? `${freeReady.length}장에 무료 효과를 넣었어요. 완성 단계에서 움직이는 모습을 볼 수 있어요.`
        : "대본을 만들면 사진마다 무료 효과가 자동으로 들어가요.",
    );
  };
  const backToPhoto = (id: string) => {
    if (window.confirm("이 AI 영상을 지우고 사진으로 되돌릴까요? 다시 쓰려면 새로 만들어야 해요."))
      update((p) => patchTravelPhoto(p, id, { video: undefined, heldVideo: undefined, clipVersion: undefined, review: undefined, clipNote: undefined }));
  };
  const useHeld = (id: string) =>
    update((p) => patchTravelPhoto(p, id, { video: p.photos.find((x) => x.id === id)?.heldVideo, heldVideo: undefined, clipNote: undefined }));
  const askRedo = (photo: TravelPhoto) => {
    update((p) => patchTravelPhoto(p, photo.id, { review: { ...photo.review, redo: true } }));
    showReview(photo.id);
  };
  const showReview = (id: string) => {
    setReviewing(true);
    window.setTimeout(() => document.getElementById(`clip-${id}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 50);
  };

  return (
    <StepCard
      title={photos.length ? `영상에 쓸 사진 ${photos.length}장` : "사진 넣기"}
      description={`사진 한 장이 장면 하나가 돼요. 사진을 끌어서 순서를 바꿀 수 있어요.${project.variants.length ? " 대본 문장도 함께 옮겨져요." : ""}`}
      actions={
        <>
          <Button
            type="button"
            variant="outline"
            className={btnGhost}
            disabled={busy || photos.length >= TRAVEL_MAX_PHOTOS}
            onClick={() => inputRef.current?.click()}
          >
            <ImagePlus className="mr-2 h-4 w-4" />
            사진·영상 추가
          </Button>
          <Button
            type="button"
            disabled={busy || making > 0 || Boolean(redraw?.working.length) || photos.length < 2}
            onClick={() => void arrange()}
            className={btnInk}
          >
            {busy ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" />
            ) : (
              <Sparkles className="mr-2 h-4 w-4" />
            )}
            AI로 고르고 배치하기
          </Button>
        </>
      }
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/*,video/mp4,video/quicktime,video/webm"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = e.target.files;
          void addFiles(files).finally(() => {
            e.target.value = "";
          });
        }}
      />

      {scene && project.lite ? (
        <BusyNote text={scene.picked ? "사진 순서를 정하고 있어요" : `사진 ${scene.all.length}장을 보고 고르는 중이에요`} />
      ) : scene ? (
        <PhotoArrangeScene {...scene} />
      ) : photos.length === 0 ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void addFiles(e.dataTransfer.files);
          }}
          className={`flex w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-20 text-[#5c6170] transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25 motion-reduce:transition-none ${
            dragging
              ? "border-[#0a7c86] bg-[#eef7f8]"
              : "border-[#d5d9e1] bg-[#f8f9fb] hover:border-[#0a7c86]"
          }`}
        >
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white shadow-sm">
            <ImagePlus className="h-6 w-6 text-[#0a7c86]" />
          </span>
          <span className="mt-4 text-base font-bold text-[#0e1016]">
            사진·영상을 끌어다 놓거나 눌러서 선택
          </span>
          <span className="mt-1.5 max-w-md text-center text-sm leading-relaxed">
            최대 {TRAVEL_MAX_PHOTOS}개 · 직접 찍은 MP4 영상도 장면이 됩니다 ·
            세로가 아니어도 화면을 꽉 채워 잘라 씁니다
          </span>
        </button>
      ) : (
        <div
          className={`grid grid-cols-2 gap-4 rounded-2xl sm:grid-cols-3 lg:grid-cols-5 ${dragging ? "ring-4 ring-[#0a7c86]/25" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            if (!dragId) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (!dragId) void addFiles(e.dataTransfer.files);
          }}
        >
          {photos.map((photo, index) => (
            <div
              key={photo.id}
              onDragOver={() => {
                if (dragId && overId !== photo.id) setOverId(photo.id);
              }}
              onDrop={() => {
                if (dragId) moveTo(photos.findIndex((p) => p.id === dragId), index);
              }}
              className={`overflow-hidden rounded-2xl border bg-white shadow-[0_8px_20px_-16px_rgba(14,16,22,0.4)] ${
                dragId && overId === photo.id && dragId !== photo.id ? "border-[#0a7c86] ring-4 ring-[#0a7c86]/40" : "border-[#e3e6ec]"
              } ${dragId === photo.id ? "opacity-40" : ""}`}
            >
              <div
                draggable={!busy}
                onDragStart={(e) => {
                  e.dataTransfer.setData("text/plain", photo.id);
                  setDragId(photo.id);
                }}
                onDragEnd={() => {
                  setDragId("");
                  setOverId("");
                }}
                className="relative aspect-[9/16] cursor-grab bg-[#eceef3] active:cursor-grabbing"
              >
                  <button
                    type="button"
                    aria-label={`${index + 1}번 사진 크게 보기`}
                    onClick={() => setZoomed(photo.id)}
                    className="block h-full w-full cursor-zoom-in focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-[#0a7c86]"
                  >
                    {photo.video ? <CardVideo file={photo.video} /> : <CroppedPhoto photo={photo} />}
                  </button>
                {clips.working.includes(photo.id) || redraw?.working.includes(photo.id) ? (
                  <span role="status" className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0e1016]/60 px-3 text-center text-[14px] font-bold text-white">
                    <Loader2 className="h-7 w-7 animate-spin motion-reduce:animate-none" aria-hidden />
                    {redraw?.working.includes(photo.id) ? "AI로 새로 그리는 중" : "영상 만드는 중"}
                    <span className="text-[13px] font-normal">한 장씩 차례로 만들어요</span>
                  </span>
                ) : null}
                <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-[#0e1016]/75 px-2.5 py-1 text-xs font-bold text-white backdrop-blur">
                  {index + 1}
                  {photo.video ? (isAiClip(photo) ? ` AI 영상${photo.clipShot ? ` · ${SHOT_LABELS[photo.clipShot].split(" · ")[0]!.split(" (")[0]}` : ""}` : " 영상") : ""}
                </span>
                <div className="absolute right-2 top-2 flex flex-col gap-1.5">
                  {[
                    {
                      icon: ArrowUp,
                      label: "앞으로",
                      dir: -1 as const,
                      off: index === 0,
                    },
                    {
                      icon: ArrowDown,
                      label: "뒤로",
                      dir: 1 as const,
                      off: index === photos.length - 1,
                    },
                  ].map(({ icon: Icon, label, dir, off }) => (
                    <button
                      key={label}
                      type="button"
                      aria-label={label}
                      disabled={off}
                      onClick={() => moveTo(index, index + dir)}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-[#0e1016] shadow-sm hover:bg-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/40 disabled:opacity-30"
                    >
                      <Icon className="h-4 w-4" />
                    </button>
                  ))}
                  <button
                    type="button"
                    aria-label="삭제"
                    disabled={clips.working.includes(photo.id)}
                    onClick={() =>
                      setPhotos(
                        photos.filter((p) => p.id !== photo.id),
                        // 숙소에서 가져온 사진은 아래 '안 쓴 사진'으로
                        photo.id.startsWith("cp-") ? [photo, ...spares] : spares,
                      )
                    }
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-[#c2362b] shadow-sm hover:bg-white disabled:opacity-30 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                {photo.clipNote ? (
                  <span className="pointer-events-none absolute inset-x-2 bottom-2 rounded-lg bg-[#fff3d6] px-2 py-1.5 text-[13px] leading-snug text-[#6b4700]">
                    <b className="block">{photo.heldVideo ? "AI 영상을 뺐어요" : "한번 확인해 보세요"}</b>
                    {photo.clipNote}
                  </span>
                ) : photo.note ? (
                  <span className="pointer-events-none absolute inset-x-2 bottom-2 rounded-lg bg-[#0e1016]/70 px-2 py-1.5 text-xs leading-snug text-white backdrop-blur">
                    <span className="line-clamp-2">{photo.note}</span>
                  </span>
                ) : null}
              </div>
              <div className="flex divide-x divide-[#e3e6ec]">
                {photo.heldVideo && !project.lite ? (
                  <button type="button" className={cardBtn} aria-label={`${index + 1}번 빼 둔 영상 보기`} onClick={() => showReview(photo.id)}>
                    뺀 영상 보기
                  </button>
                ) : null}
                {project.lite ? null : !photo.video ? (
                  <label
                    className={`flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 text-[14px] font-bold has-[:disabled]:cursor-default has-[:disabled]:opacity-50 has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-[#0a7c86]/40 ${
                      chosen.includes(photo.id) ? "bg-[#0a7c86] text-white" : "text-[#0a7c86] hover:bg-[#eef7f8]"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={chosen.includes(photo.id)}
                      disabled={clips.working.includes(photo.id)}
                      onChange={(e) =>
                        setChosen((now) => (e.target.checked ? [...now, photo.id] : now.filter((x) => x !== photo.id)))
                      }
                      aria-label={`${index + 1}번 사진 영상으로 만들기`}
                      className="h-[18px] w-[18px] accent-[#0a7c86] focus-visible:outline-none"
                    />
                    영상으로
                  </label>
                ) : isAiClip(photo) ? (
                  <>
                    <button
                      type="button"
                      className={cardBtn}
                      disabled={clips.working.includes(photo.id)}
                      aria-label={`${index + 1}번 영상 다시 만들기`}
                      onClick={() => askRedo(photo)}
                    >
                      <RefreshCw className="h-4 w-4" aria-hidden />
                      다시
                    </button>
                    <button
                      type="button"
                      className={cardBtn}
                      disabled={clips.working.includes(photo.id)}
                      aria-label={`${index + 1}번 영상을 사진으로 되돌리기`}
                      onClick={() => backToPhoto(photo.id)}
                    >
                      <Undo2 className="h-4 w-4" aria-hidden />
                      사진으로
                    </button>
                  </>
                ) : (
                  <span className="flex h-11 flex-1 items-center justify-center text-[13px] text-[#5c6170]">직접 올린 영상</span>
                )}
              </div>
              {!project.lite && (!photo.video || isAiClip(photo)) ? (
                <>
                <div className="border-t border-[#e3e6ec] px-2.5 py-2">
                  <span aria-hidden className="text-[12px] font-bold text-[#5c6170]">영상 프롬프트 (선택)</span>
                  <textarea
                    rows={2}
                    maxLength={300}
                    value={photo.userPrompt ?? ""}
                    disabled={clips.working.includes(photo.id)}
                    onChange={(e) => patchPhoto(photo.id, { userPrompt: e.target.value })}
                    placeholder="예: 파도가 크게 치고 야자수가 바람에 흔들려요"
                    aria-label={`${index + 1}번 사진 영상 프롬프트`}
                    className="mt-1 w-full resize-none rounded-lg border border-[#e3e6ec] px-2 py-1.5 text-[13px] leading-snug text-[#0e1016] placeholder:text-[#9aa0ad] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/30 disabled:opacity-50"
                  />
                  <span className="mt-1 flex flex-wrap gap-1">
                    {MOTION_EXAMPLES.map((ex) => (
                      <button
                        key={ex}
                        type="button"
                        disabled={clips.working.includes(photo.id)}
                        onClick={() => patchPhoto(photo.id, { userPrompt: [photo.userPrompt?.trim(), ex].filter(Boolean).join(", ") })}
                        className="rounded-full bg-[#eef7f8] px-2 py-0.5 text-[12px] text-[#0a7c86] hover:bg-[#dcf0f2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a7c86]/40 disabled:opacity-50"
                      >
                        + {ex}
                      </button>
                    ))}
                  </span>
                </div>
                <label className="block px-2.5 pb-2">
                  <span className="text-[12px] font-bold text-[#5c6170]">영상 효과 (추가 요금 없음)</span>
                  <select
                    value={photo.userShot ?? ""}
                    disabled={clips.working.includes(photo.id)}
                    onChange={(e) => patchPhoto(photo.id, { userShot: (e.target.value || undefined) as ClipShot | undefined })}
                    aria-label={`${index + 1}번 사진 영상 효과`}
                    className="mt-1 h-9 w-full rounded-lg border border-[#e3e6ec] bg-white px-2 text-[13px] text-[#0e1016] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/30 disabled:opacity-50"
                  >
                    <option value="">자동 (앞뒤 사진과 다르게)</option>
                    {(Object.keys(SHOT_LABELS) as ClipShot[]).map((k) => (
                      <option key={k} value={k} disabled={way === "free" && !FREE_MOTION[k]}>{SHOT_LABELS[k]}</option>
                    ))}
                  </select>
                </label>
                </>
              ) : null}
              <select
                value={photo.role}
                onChange={(e) =>
                  patchPhoto(photo.id, {
                    role: e.target.value as TravelPhotoRole,
                  })
                }
                aria-label={`${index + 1}번 사진 역할`}
                className={`h-10 w-full border-0 px-2.5 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-[#0a7c86]/40 ${ROLE_COLOR[photo.role]}`}
                title={
                  TRAVEL_PHOTO_ROLES.find((r) => r.id === photo.role)?.hint
                }
              >
                {TRAVEL_PHOTO_ROLES.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      )}

      {photos.length && !scene && !project.lite && redraw ? (
        <TravelRedrawPanel
          photos={photos}
          sizes={sizes}
          redraw={redraw}
          sharp={sharp}
          quality={redrawQualityOf(project)}
          onQuality={(redrawQuality) => update((p) => ({ ...p, redrawQuality }))}
          clipping={clips.working}
          onPatch={(id, patch) => update((p) => patchTravelPhoto(p, id, patch))}
        />
      ) : null}

      {photos.length && !scene && !project.lite ? (
        <section aria-labelledby="ai-clips" className={`mt-6 ${panelClass}`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 id="ai-clips" className="text-[16px] font-bold text-[#0e1016]">
                사진을 영상으로
              </h3>
              <p className="mt-1 text-[14px] leading-relaxed text-[#5c6170]">
                위에서 「영상으로」를 체크하고 만드는 방식을 고르세요. 방식을 바꿔 가며 나눠 만들면 사진마다 다르게 쓸 수 있어요. AI 영상은 내 Replicate 계정에서 장마다 결제되고, 만드는 동안 다음 단계로 가도 돼요.
              </p>
            </div>
            <Button type="button" disabled={!(way === "free" ? freeReady : picked).length} onClick={makePicked} className={btnInk}>
              {making ? <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Video className="mr-2 h-4 w-4" />}
              {picked.length
                ? way === "free"
                  ? freeReady.length
                    ? `고른 ${freeReady.length}장에 무료 효과 넣기`
                    : "새 그림이 먼저 필요해요"
                  : `고른 ${picked.length}장 영상으로 만들기`
                : making
                  ? `${making}장 만드는 중`
                  : "영상으로 만들 사진을 고르세요"}
            </Button>
          </div>
          <fieldset className="mt-4">
            <legend className="text-[14px] font-bold text-[#0e1016]">만드는 방식</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {CLIP_WAYS.map((w) => (
                <label
                  key={w.id}
                  className={`flex cursor-pointer flex-col rounded-xl border p-3 has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-[#0a7c86]/40 ${
                    way === w.id ? "border-[#0a7c86] bg-[#eef7f8] ring-1 ring-[#0a7c86]" : "border-[#e3e6ec] bg-white hover:border-[#0a7c86]"
                  }`}
                >
                  <span className="flex items-center gap-2 whitespace-nowrap text-[15px] font-bold text-[#0e1016]">
                    <input
                      type="radio"
                      name="clip-way"
                      checked={way === w.id}
                      onChange={() => {
                        setFreeNote("");
                        update((p) => ({ ...p, clipWay: w.id }));
                      }}
                      className="h-4 w-4 accent-[#0a7c86] focus-visible:outline-none"
                    />
                    {w.name}
                    <span className="ml-auto text-[12px] font-medium tabular-nums text-[#5c6170]">
                      {w.id === "free" ? "0원" : `3초 ${clipWon(w.id, 3)}원 · 5초 ${clipWon(w.id, 5)}원`}
                    </span>
                  </span>
                  <span className="mt-1 text-[13px] leading-snug text-[#5c6170]">{w.good}</span>
                </label>
              ))}
            </div>
            <p className="mt-2 text-[13px] text-[#5c6170]">
              영상 길이는 그 장면의 대본 길이에 맞춰 3초에서 10초 사이로 정해지고, 1초 단위로 결제돼요. 10초가 넘는 장면은 10초 뒤에 마지막 화면에서 멈춰요. 대본이 아직 없으면 5초로 만들어요. 금액은 환율에 따라 조금 달라질 수 있어요.
            </p>
            {way === "free" && freeWait.length ? (
              <div role="status" className="mt-3 rounded-xl border border-[#e3e6ec] bg-white p-3">
                <p className="text-[14px] font-bold text-[#0e1016]">고른 사진 가운데 {freeWait.length}장은 새로 그린 뒤에 무료 효과를 넣을 수 있어요</p>
                <p className="mt-0.5 text-[13px] leading-relaxed text-[#5c6170]">쿠팡 사진이거나 작은 사진이에요. 그리는 방법을 골라 주세요. 효과를 넣는 것은 0원이에요.</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className={btnGhost}
                    onClick={() => document.getElementById("ai-redraw")?.scrollIntoView({ block: "center", behavior: "smooth" })}
                  >
                    Flow에서 직접 그리기 (결제 없음)
                  </Button>
                  {drawFirst.length ? (
                    <Button type="button" variant="outline" className={btnGhost} onClick={() => void redraw?.auto(drawFirst)}>
                      {drawFirst.length}장 자동으로 그리기 (약 {redrawWon(drawFirst.length, redrawQualityOf(project))}원)
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}
            {way !== "free" && drawFirst.length ? (
              <p role="status" className="mt-2 text-[14px] font-bold text-[#0a5c64]">
                고른 사진 가운데 {drawFirst.length}장은 쿠팡 사진이거나 작은 사진이라 AI로 새로 그려서 써요 (그림 약 {redrawWon(drawFirst.length, redrawQualityOf(project))}원 추가)
              </p>
            ) : null}
            {freeNote ? <p role="status" className="mt-2 text-[14px] font-bold text-[#0a7c86]">{freeNote}</p> : null}
          </fieldset>
          <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-sm text-[#2a2e38]">
            <input
              type="checkbox"
              checked={Boolean(project.animatePeople)}
              onChange={(e) => update((p) => ({ ...p, animatePeople: e.target.checked }))}
              className="mt-0.5 h-5 w-5 shrink-0 accent-[#0a7c86]"
            />
            <span>
              사람 등장 연출 (멀리 보이는 뒷모습)
              <span className="mt-0.5 block text-[13px] text-[#5c6170]">
                없던 사람을 만들어 어색해지기 쉬우니 권하지 않아요. 인스타에 올릴 때 &apos;AI 정보&apos; 표시를 켜 주세요.
              </span>
            </span>
          </label>
          <TravelClipReview
            photos={photos}
            busy={making > 0}
            open={reviewing}
            onOpen={setReviewing}
            onReview={(id, review) => update((p) => patchTravelPhoto(p, id, { review }))}
            onDrop={backToPhoto}
            onRedo={() => void clips.make(redoing, true, redraw?.prepare)}
            onUse={useHeld}
          />
          <ErrorNote message={clips.error} />
        </section>
      ) : null}

      {spares.length && !scene ? (
        <section aria-labelledby="spare-photos" className="mt-7">
          <h3 id="spare-photos" className="text-[16px] font-bold text-[#0e1016]">
            안 쓴 사진 {spares.length}장
          </h3>
          <p className="mt-1 text-[14px] text-[#5c6170]">사진을 누르면 크게 보이고, + 를 누르면 영상 끝에 넣어요.</p>
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {spares.map((p) => (
              <li key={p.id} className="relative">
                <button
                  type="button"
                  onClick={() => setZoomed(p.id)}
                  aria-label={`안 쓴 사진 크게 보기: ${p.note || "설명 없음"}`}
                  className="block aspect-[3/2] w-full cursor-zoom-in overflow-hidden rounded-xl bg-[#eceef3] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/40"
                >
                  <img src={urls.get(p.id)} alt="" className="h-full w-full object-cover" />
                </button>
                <button
                  type="button"
                  onClick={() => useSpare(p)}
                  aria-label={`${p.note || "사진"} 영상에 넣기`}
                  className="absolute bottom-2 right-2 grid h-10 w-10 place-items-center rounded-full bg-white text-[#0a7c86] shadow-md hover:bg-[#0a7c86] hover:text-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/40"
                >
                  <Plus className="h-5 w-5" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {photos.length && !scene ? (
        <div className={`mt-6 text-sm ${panelClass}`}>
          <p className="text-[15px] font-bold text-[#0e1016]">
            {tips.length
              ? "사진 구성 점검"
              : "구성 좋아요 — 첫 컷과 마지막 컷이 가장 중요해요"}
          </p>
          {tips.length ? (
            <ul className="mt-2 list-disc space-y-1.5 pl-5 leading-relaxed text-[#5c6170]">
              {tips.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <PhotoZoom
        photos={spares.some((p) => p.id === zoomed) ? spares : photos}
        id={zoomed}
        onChange={setZoomed}
        onFocus={(id, focusX) => {
          const pick = (p: TravelPhoto) =>
            p.id === id ? { ...p, focusX, focusByUser: true } : p;
          setPhotos(photos.map(pick), spares.map(pick));
        }}
        onAdd={spares.some((p) => p.id === zoomed) ? useSpare : undefined}
        full={photos.length >= TRAVEL_MAX_PHOTOS}
      />
      <ErrorNote message={error} />
      <NextButton
        onClick={onNext}
        disabled={busy || photos.length < 2}
        hint="사진을 2장 이상 넣어 주세요."
      />
    </StepCard>
  );
}
