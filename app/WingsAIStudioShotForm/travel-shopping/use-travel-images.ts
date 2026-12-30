"use client";

import { useEffect, useRef, useState } from "react";
import { loadTravelImages, type TravelFrameInput } from "@/lib/travel-shorts/render";
import type { TravelPhoto } from "@/lib/travel-shorts/types";

type Images = TravelFrameInput["images"];
const close = (images: Images | null) => images?.forEach((b) => b.close());

/** 화면에 그릴 사진들. 사진이 바뀌거나 선명한 그림이 생기면 다시 불러옴 */
export function useTravelImages(photos: TravelPhoto[]): Images | null {
  const [images, setImages] = useState<Images | null>(null);
  const shown = useRef<Images | null>(null);
  const latest = useRef(photos);
  latest.current = photos;
  // 순서만 바뀌면 다시 불러오지 않음
  const key = photos.map((p) => `${p.id}:${p.blob.size}:${p.sharp?.size ?? ""}`).sort().join(",");
  useEffect(() => {
    let alive = true;
    void loadTravelImages(latest.current).then((map) => {
      if (!alive) return close(map);
      const old = shown.current;
      shown.current = map;
      setImages(map);
      // 그리던 중인 그림을 닫으면 화면이 멈추므로, 새 그림으로 바뀐 뒤에 닫음
      setTimeout(() => close(old), 1000);
    });
    return () => {
      alive = false;
    };
  }, [key]);
  useEffect(
    () => () => {
      close(shown.current);
      shown.current = null;
    },
    [],
  );
  return images;
}
