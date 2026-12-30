"use client";

import { useRef, useState } from "react";
import { patchTravelPhoto } from "@/lib/travel-shorts/scene-edit";
import { sharpenPhoto, upgradePhoto } from "@/lib/travel-shorts/sharpen";
import { selectedTravelScript, type TravelPhoto, type TravelProject } from "@/lib/travel-shorts/types";
import { usePhotoMaps } from "./usePhotoMaps";

/** 대본에 쓰인 작은 사진을 뒤에서 선명하게 (가져온 사진 수십 장을 모두 하지는 않음). 단계를 옮겨도 계속되게 페이지에서 한 번만 씀 */
export function useSharpPhotos(project: TravelProject | null, update: (fn: (prev: TravelProject) => TravelProject) => void) {
  const script = project ? selectedTravelScript(project) : null;
  const maps = usePhotoMaps(
    "sharp",
    project?.photos ?? [],
    Boolean(script),
    sharpenPhoto,
    (id, picture) => update((p) => patchTravelPhoto(p, id, { sharp: picture })),
    (p) => Boolean(script?.scenes.some((s) => s.photoId === p.id)),
  );

  const [upgrading, setUpgrading] = useState<Blob[]>([]);
  const [upgradeError, setUpgradeError] = useState("");
  const queued = useRef(new Set<Blob>());

  /** 새로 그린 그림을 이 컴퓨터에서 고화질로 키움 (결제 없음). 한 장씩 차례로 */
  const upgrade = async (photos: TravelPhoto[]) => {
    const projectId = project?.id;
    const list = photos.filter((p) => !queued.current.has(p.blob));
    if (!projectId || !list.length) return;
    setUpgradeError("");
    list.forEach((p) => queued.current.add(p.blob));
    setUpgrading([...queued.current]);
    let failed = 0;
    for (const { id, blob } of list) {
      try {
        const sharp = await upgradePhoto(blob);
        // 그동안 다시 그렸거나 다른 프로젝트를 열었으면 넣지 않음
        update((p) => (p.id === projectId && p.photos.some((x) => x.id === id && x.blob === blob) ? patchTravelPhoto(p, id, { sharp }) : p));
      } catch (e) {
        console.warn("[travel-shorts] 고화질로 키우기 실패:", e);
        failed++;
      } finally {
        queued.current.delete(blob);
        setUpgrading([...queued.current]);
      }
    }
    if (failed) setUpgradeError(`${failed}장은 키우지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요. 그림은 그대로 있어요.`);
  };

  return { ...maps, upgrade, upgrading, upgradeError };
}

export type SharpPhotos = ReturnType<typeof useSharpPhotos>;
