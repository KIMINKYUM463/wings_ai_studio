"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, MoveHorizontal, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cropWindow } from "@/lib/travel-shorts/photo-pick";
import { loadPhotoBitmap, photoToVerticalDataUrl } from "@/lib/travel-shorts/render";
import type { TravelPhoto } from "@/lib/travel-shorts/types";
import { btnGhost, btnPrimary } from "./travel-ui";

/** 사진을 자르지 않고 크게. 점선 = 영상에 나오는 구간, 끌어서 옮김 */
export function PhotoZoom({
  photos,
  id,
  onChange,
  onFocus,
  onAdd,
  full,
}: {
  photos: TravelPhoto[];
  id: string;
  onChange: (id: string) => void;
  onFocus: (id: string, focusX: number) => void;
  /** 안 쓴 사진을 볼 때만: 영상에 넣기 */
  onAdd?: (photo: TravelPhoto) => void;
  /** 영상에 더 넣을 자리가 없음 */
  full?: boolean;
}) {
  const index = photos.findIndex((p) => p.id === id);
  const photo = photos[index];
  const go = (step: number) =>
    onChange(photos[(index + step + photos.length) % photos.length]!.id);
  return (
    <Dialog open={Boolean(photo)} onOpenChange={(open) => !open && onChange("")}>
      {photo ? (
        <DialogContent
          aria-describedby={undefined}
          className="light-keep w-[95vw] max-w-[1200px] gap-3 rounded-2xl border-0 bg-white p-4 sm:max-w-[1200px]"
        >
          <DialogTitle className="pr-10 text-[17px] font-bold text-[#0e1016]">
            {index + 1}/{photos.length} {photo.note}
          </DialogTitle>
          {photo.video ? (
            <ZoomVideo key={photo.id} file={photo.video} />
          ) : (
            <CropPicker key={photo.id} photo={photo} onFocus={(x) => onFocus(photo.id, x)} />
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button type="button" variant="outline" className={btnGhost} onClick={() => go(-1)}>
              <ChevronLeft className="mr-1 h-4 w-4" aria-hidden />
              이전 사진
            </Button>
            {onAdd ? (
              <Button
                type="button"
                disabled={full}
                className={`${btnPrimary} max-sm:order-first max-sm:w-full`}
                onClick={() => {
                  // 넣은 뒤에는 다음 안 쓴 사진을 이어서 봄
                  onChange((photos[index + 1] ?? photos[index - 1])?.id ?? "");
                  onAdd(photo);
                }}
              >
                <Plus className="mr-1.5 h-4 w-4" aria-hidden />
                {full ? "자리가 꽉 찼어요" : "영상에 넣기"}
              </Button>
            ) : null}
            <Button type="button" variant="outline" className={btnGhost} onClick={() => go(1)}>
              다음 사진
              <ChevronRight className="ml-1 h-4 w-4" aria-hidden />
            </Button>
          </div>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

function CropPicker({ photo, onFocus }: { photo: TravelPhoto; onFocus: (focusX: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [aspect, setAspect] = useState(0);
  const [focus, setFocus] = useState(photo.focusX ?? 0.5);
  /** 잡은 곳과 구간 가운데의 차이 */
  const grab = useRef<number | null>(null);

  // 영상과 똑같이 흰 여백을 걷어낸 사진 위에서 고르게 함
  useEffect(() => {
    let gone = false;
    void loadPhotoBitmap(photo.blob)
      .then((bmp) => {
        const el = canvas.current;
        if (!gone && el) {
          el.width = bmp.width;
          el.height = bmp.height;
          el.getContext("2d")!.drawImage(bmp, 0, 0);
          setAspect(bmp.width / bmp.height);
        }
        bmp.close();
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [photo.blob]);

  const { left, width } = cropWindow(aspect || 1, focus);
  const center = left + width / 2;
  const movable = aspect > 0 && width < 0.98;
  const clamp = (x: number) => Math.min(1 - width / 2, Math.max(width / 2, x));
  const at = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return (e.clientX - r.left) / r.width;
  };
  const drop = () => {
    if (grab.current === null) return;
    grab.current = null;
    onFocus(center);
  };

  return (
    <>
      <div
        className={`relative mx-auto touch-none select-none overflow-hidden rounded-xl bg-[#f1f3f6] ${movable ? "cursor-grab active:cursor-grabbing" : ""}`}
        style={{ aspectRatio: aspect || 1.5, width: `min(100%, calc(70vh * ${aspect || 1.5}))` }}
        onPointerDown={(e) => {
          if (!movable || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const x = at(e);
          // 구간 밖을 누르면 그곳이 가운데로
          const inside = x >= left && x <= left + width;
          grab.current = inside ? x - center : 0;
          if (!inside) setFocus(clamp(x));
        }}
        onPointerMove={(e) => {
          if (grab.current !== null) setFocus(clamp(at(e) - grab.current));
        }}
        onPointerUp={drop}
        onPointerCancel={drop}
      >
        <canvas ref={canvas} className="block h-full w-full" role="img" aria-label={photo.note || "사진"} />
        {movable ? (
          <div
            role="slider"
            tabIndex={0}
            aria-label="영상에 나올 구간"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round((left / (1 - width)) * 100)}
            onKeyDown={(e) => {
              const step = e.key === "ArrowLeft" ? -0.02 : e.key === "ArrowRight" ? 0.02 : 0;
              if (!step) return;
              e.preventDefault();
              const next = clamp(center + step);
              setFocus(next);
              onFocus(next);
            }}
            className="absolute inset-y-0 border-[3px] border-dashed border-white shadow-[0_0_0_9999px_rgba(6,20,26,0.6)] focus-visible:border-[#7ff0e6] focus-visible:outline-none"
            style={{ left: `${left * 100}%`, width: `${width * 100}%` }}
          >
            <span className="absolute bottom-3 left-1/2 grid h-11 w-11 -translate-x-1/2 place-items-center rounded-full bg-white text-[#0a7c86] shadow-lg">
              <MoveHorizontal className="h-5 w-5" aria-hidden />
            </span>
          </div>
        ) : null}
      </div>
      <p className="text-center text-[15px] text-[#3a4050]">
        {movable
          ? "점선 안이 영상에 나와요. 끌어서 원하는 곳으로 옮기세요."
          : aspect
            ? "세로 사진이라 좌우를 자르지 않고 그대로 나와요."
            : "사진을 여는 중이에요"}
      </p>
    </>
  );
}

/** 목록 카드에도 영상에 실제로 나올 구간을 보여 줌 */
export function CroppedPhoto({ photo }: { photo: TravelPhoto }) {
  const [src, setSrc] = useState("");
  const { blob, focusX } = photo;
  useEffect(() => {
    let gone = false;
    void photoToVerticalDataUrl(blob, focusX, 640)
      .then((url) => !gone && setSrc(url))
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [blob, focusX]);
  return src ? <img src={src} alt="" className="h-full w-full object-cover" /> : null;
}

function ZoomVideo({ file }: { file: Blob }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return url ? (
    <video src={url} controls autoPlay muted playsInline className="mx-auto max-h-[70vh] max-w-full rounded-xl" />
  ) : null;
}
