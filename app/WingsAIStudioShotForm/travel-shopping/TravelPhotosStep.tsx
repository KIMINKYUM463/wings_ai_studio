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
import { PHOTO_ONLY, alignScenesToPhotos, isAiClip, ownClipPatch, patchTravelPhoto, swapScenePhotos } from "@/lib/travel-shorts/scene-edit";
import { videoPosterBlob, videoSeconds } from "@/lib/travel-shorts/render";
import { CLIP_POWERS, SHOT_LABELS, type ClipPower, type ClipShot } from "@/lib/travel-shorts/clip-shot";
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
import { TravelRedrawPanel } from "./TravelRedrawPanel";
import { photoSceneSecs, type TravelClips } from "./use-travel-clips";
import type { TravelRedraw } from "./use-travel-redraw";

/** 프로젝트가 브라우저(IndexedDB)에 통째로 저장되므로 너무 큰 원본은 막음 */
const MAX_VIDEO_BYTES = 60 * 1024 * 1024;
const VIDEO_ACCEPT = "video/mp4,video/quicktime,video/webm";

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
}: TravelStepProps & { clips: TravelClips; redraw?: TravelRedraw }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const swapRef = useRef<HTMLInputElement>(null);
  /** 내 영상으로 바꿀 자리의 사진 id */
  const swapId = useRef("");
  /** 내 영상을 읽는 중인 사진 id */
  const [swapping, setSwapping] = useState("");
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

  const move = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= photos.length) return;
    const [a, b] = [photos[index]!, photos[target]!];
    update((p) => ({
      ...p,
      photos: photos.map((ph) => (ph === a ? b : ph === b ? a : ph)),
      variants: p.variants.map((v) => swapScenePhotos(v, a.id, b.id)),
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
        return {
          ...p,
          photos: kept,
          sparePhotos: all.filter((x) => !kept.some((k) => k.id === x.id)),
          arrangePending: false,
          variants: p.variants.map((v) => alignScenesToPhotos(v, p.photos, kept)),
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

  const makePicked = () => {
    setChosen([]);
    void clips.make(picked);
  };
  const backToPhoto = (id: string) => {
    const own = photos.find((p) => p.id === id)?.ownClip;
    if (window.confirm(own ? "넣은 영상을 빼고 원래 사진으로 되돌릴까요?" : "이 AI 영상을 지우고 사진으로 되돌릴까요? 다시 쓰려면 새로 만들어야 해요."))
      update((p) => patchTravelPhoto(p, id, PHOTO_ONLY));
  };
  const pickOwnClip = (photo: TravelPhoto) => {
    if (isAiClip(photo) && !window.confirm("지금 AI 영상을 지우고 내 영상으로 바꿀까요? AI 영상을 다시 쓰려면 새로 만들어야 해요.")) return;
    swapId.current = photo.id;
    swapRef.current?.click();
  };
  /** 순서·대본·음성은 그대로 두고 이 자리의 화면만 내 영상으로 */
  const swapClip = async (file: File | undefined) => {
    const id = swapId.current;
    if (!file || !id) return;
    if (!file.type.startsWith("video/")) return setError("영상 파일(MP4, MOV, WebM)을 골라 주세요.");
    if (file.size > MAX_VIDEO_BYTES)
      return setError(`영상은 ${MAX_VIDEO_BYTES / 1024 / 1024}MB 이하로 올려 주세요. (${file.name})`);
    setError("");
    setSwapping(id);
    try {
      const [poster, sec] = await Promise.all([videoPosterBlob(file), videoSeconds(file)]);
      const need = photoSceneSecs(project).get(id) ?? 0;
      const short = sec && need - sec > 0.2 ? `영상(${sec.toFixed(1)}초)이 장면(${need.toFixed(1)}초)보다 짧아 끝에서 멈춰 보여요.` : undefined;
      update((p) => {
        const now = p.photos.find((x) => x.id === id);
        return now ? patchTravelPhoto(p, id, ownClipPatch(now, file, poster, short)) : p;
      });
      setChosen((now) => now.filter((x) => x !== id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "영상을 읽지 못했습니다.");
    } finally {
      setSwapping("");
    }
  };
  const askRedo = (photo: TravelPhoto) => {
    update((p) => patchTravelPhoto(p, photo.id, { review: { ...photo.review, redo: true } }));
    setReviewing(true);
    window.setTimeout(() => document.getElementById(`clip-${photo.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 50);
  };

  return (
    <StepCard
      title={photos.length ? `영상에 쓸 사진 ${photos.length}장` : "사진 넣기"}
      description="사진 한 장이 장면 하나가 돼요. AI가 쓸 사진을 고르고 영상 순서대로 놓아요."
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
        accept={`image/*,${VIDEO_ACCEPT}`}
        multiple
        className="hidden"
        onChange={(e) => {
          const files = e.target.files;
          void addFiles(files).finally(() => {
            e.target.value = "";
          });
        }}
      />

      <input
        ref={swapRef}
        type="file"
        accept={VIDEO_ACCEPT}
        className="hidden"
        aria-label="바꿔 넣을 내 영상"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          void swapClip(file);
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
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void addFiles(e.dataTransfer.files);
          }}
        >
          {photos.map((photo, index) => (
            <div
              key={photo.id}
              className="overflow-hidden rounded-2xl border border-[#e3e6ec] bg-white shadow-[0_8px_20px_-16px_rgba(14,16,22,0.4)]"
            >
              <div className="relative aspect-[9/16] bg-[#eceef3]">
                  <button
                    type="button"
                    aria-label={`${index + 1}번 사진 크게 보기`}
                    onClick={() => setZoomed(photo.id)}
                    className="block h-full w-full cursor-zoom-in focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-[#0a7c86]"
                  >
                    {photo.video ? <CardVideo file={photo.video} /> : <CroppedPhoto photo={photo} />}
                  </button>
                {clips.working.includes(photo.id) ? (
                  <span role="status" className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0e1016]/60 px-3 text-center text-[14px] font-bold text-white">
                    <Loader2 className="h-7 w-7 animate-spin motion-reduce:animate-none" aria-hidden />
                    영상 만드는 중
                    <span className="text-[13px] font-normal">한 장씩 차례로 만들어요</span>
                  </span>
                ) : null}
                <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-[#0e1016]/75 px-2.5 py-1 text-xs font-bold text-white backdrop-blur">
                  {index + 1}
                  {photo.video ? (isAiClip(photo) ? " AI 영상" : photo.ownClip ? " 내 영상" : " 영상") : ""}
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
                      onClick={() => move(index, dir)}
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
                    <b className="block">한번 확인해 보세요</b>
                    {photo.clipNote}
                  </span>
                ) : photo.note ? (
                  <span className="pointer-events-none absolute inset-x-2 bottom-2 rounded-lg bg-[#0e1016]/70 px-2 py-1.5 text-xs leading-snug text-white backdrop-blur">
                    <span className="line-clamp-2">{photo.note}</span>
                  </span>
                ) : null}
              </div>
              <div className="flex divide-x divide-[#e3e6ec]">
                {project.lite && !photo.video ? null : !photo.video ? (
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
                ) : isAiClip(photo) || photo.ownClip ? (
                  <>
                    {isAiClip(photo) ? (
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
                    ) : null}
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
              <button
                type="button"
                className={`${cardBtn} w-full border-t border-[#e3e6ec]`}
                disabled={clips.working.includes(photo.id) || Boolean(swapping)}
                aria-label={`${index + 1}번 화면을 내 영상으로 바꾸기`}
                onClick={() => pickOwnClip(photo)}
              >
                {swapping === photo.id ? (
                  <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />
                ) : (
                  <Video className="h-4 w-4" aria-hidden />
                )}
                {photo.video && !isAiClip(photo) ? "다른 영상으로 바꾸기" : "내 영상으로 바꾸기"}
              </button>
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
                  <span className="text-[12px] font-bold text-[#5c6170]">촬영 방식</span>
                  <select
                    value={photo.userShot ?? ""}
                    disabled={clips.working.includes(photo.id)}
                    onChange={(e) => patchPhoto(photo.id, { userShot: (e.target.value || undefined) as ClipShot | undefined })}
                    aria-label={`${index + 1}번 사진 촬영 방식`}
                    className="mt-1 h-9 w-full rounded-lg border border-[#e3e6ec] bg-white px-2 text-[13px] text-[#0e1016] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/30 disabled:opacity-50"
                  >
                    <option value="">AI가 사진 보고 고르기</option>
                    {(Object.keys(SHOT_LABELS) as ClipShot[]).map((k) => (
                      <option key={k} value={k}>{SHOT_LABELS[k]}</option>
                    ))}
                  </select>
                </label>
                <label className="block px-2.5 pb-2">
                  <span className="text-[12px] font-bold text-[#5c6170]">움직임 세기</span>
                  <select
                    value={photo.motionPower ?? "normal"}
                    disabled={clips.working.includes(photo.id)}
                    onChange={(e) => patchPhoto(photo.id, { motionPower: e.target.value === "normal" ? undefined : (e.target.value as ClipPower) })}
                    aria-label={`${index + 1}번 사진 움직임 세기`}
                    className="mt-1 h-9 w-full rounded-lg border border-[#e3e6ec] bg-white px-2 text-[13px] text-[#0e1016] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/30 disabled:opacity-50"
                  >
                    {CLIP_POWERS.map((k) => (
                      <option key={k.id} value={k.id}>{k.label}</option>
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
          redraw={redraw}
          clipping={clips.working}
          onPatch={(id, patch) => update((p) => patchTravelPhoto(p, id, patch))}
        />
      ) : null}

      {photos.length && !scene && !project.lite ? (
        <section aria-labelledby="ai-clips" className={`mt-6 ${panelClass}`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 id="ai-clips" className="text-[16px] font-bold text-[#0e1016]">
                사진을 AI 영상으로 (유료)
              </h3>
              <p className="mt-1 text-[14px] leading-relaxed text-[#5c6170]">
                위에서 「영상으로」를 체크한 사진만 만들어요. AI가 사진을 한 장씩 자세히 보고 김, 물결, 바람, 불처럼 그곳에서 벌어지는 일을 영상으로 만들어요. 사진과 달라 보이는 곳이 있으면 사진 칸에 알려 드려요. 내 Replicate 계정에서 장마다 결제되고, 만드는 동안 다음 단계로 가도 돼요.
              </p>
            </div>
            <Button type="button" disabled={!picked.length} onClick={makePicked} className={btnInk}>
              {making ? <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Video className="mr-2 h-4 w-4" />}
              {picked.length
                ? `고른 ${picked.length}장 영상으로 만들기 (약 ${(picked.length * (project.clip1080 ? 0.3 : 0.15)).toFixed(2)}달러)`
                : making
                  ? `${making}장 만드는 중`
                  : "영상으로 만들 사진을 고르세요"}
            </Button>
          </div>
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
          <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-sm text-[#2a2e38]">
            <input
              type="checkbox"
              checked={Boolean(project.clip1080)}
              onChange={(e) => update((p) => ({ ...p, clip1080: e.target.checked }))}
              className="mt-0.5 h-5 w-5 shrink-0 accent-[#0a7c86]"
            />
            <span>
              1080p 고화질로 만들기 (요금 2배)
              <span className="mt-0.5 block text-[13px] text-[#5c6170]">
                5초 영상 하나에 약 0.30달러예요. 끄면 720p로 약 0.15달러예요. 새로 그린 그림이나 큰 사진에서 차이가 나요.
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
            onRedo={() => void clips.make(photos.filter((p) => isAiClip(p) && p.review?.redo), true)}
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
