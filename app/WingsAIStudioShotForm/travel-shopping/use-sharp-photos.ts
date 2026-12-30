"use client";

import { patchTravelPhoto } from "@/lib/travel-shorts/scene-edit";
import { sharpenPhoto } from "@/lib/travel-shorts/sharpen";
import { selectedTravelScript, type TravelProject } from "@/lib/travel-shorts/types";
import { usePhotoMaps } from "./usePhotoMaps";

/** 대본에 쓰인 작은 사진을 뒤에서 선명하게 (가져온 사진 수십 장을 모두 하지는 않음). 단계를 옮겨도 계속되게 페이지에서 한 번만 씀 */
export function useSharpPhotos(project: TravelProject | null, update: (fn: (prev: TravelProject) => TravelProject) => void) {
  const script = project ? selectedTravelScript(project) : null;
  return usePhotoMaps(
    "sharp",
    project?.photos ?? [],
    Boolean(script),
    sharpenPhoto,
    (id, picture) => update((p) => patchTravelPhoto(p, id, { sharp: picture })),
    (p) => Boolean(script?.scenes.some((s) => s.photoId === p.id)),
  );
}

export type SharpPhotos = ReturnType<typeof useSharpPhotos>;
