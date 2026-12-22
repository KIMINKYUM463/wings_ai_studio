"use client";

import { useEffect, useRef, useState } from "react";
import { translateReviewNote } from "@/lib/travel-shorts/ai-client";
import { REPLICATE_KEY_MISSING, animateTravelPhotos, shotformReplicateKey } from "@/lib/travel-shorts/animate";
import { estimateTravelTimeline } from "@/lib/travel-shorts/render";
import { travelFixText } from "@/lib/travel-shorts/review-fixes";
import { patchTravelPhoto } from "@/lib/travel-shorts/scene-edit";
import { loadTravelProject, saveTravelProject } from "@/lib/travel-shorts/store";
import { selectedTravelScript, type TravelPhoto, type TravelProject } from "@/lib/travel-shorts/types";

/** 대본이 아직 없어 장면 길이를 모를 때. 장면보다 짧으면 끝에서 멈춰 보이므로 넉넉하게 */
const UNKNOWN_SCENE_SEC = 5;

/** 대본이 있으면 사진마다 화면에 나오는 시간(초) */
export function photoSceneSecs(project: TravelProject): Map<string, number> {
  const secs = new Map<string, number>();
  const variant = selectedTravelScript(project);
  if (!variant) return secs;
  const { scenes } = estimateTravelTimeline(variant);
  variant.scenes.forEach((s, i) => {
    const [start, end] = project.audio?.sceneTimes[i] ?? scenes[i]!;
    secs.set(s.photoId, end - start);
  });
  return secs;
}

export type TravelClips = {
  /** 지금 영상으로 만드는 중인 사진 id */
  working: string[];
  error: string;
  make: (photos: TravelPhoto[], redo?: boolean) => Promise<void>;
};

/** 사진 → AI 영상(유료). 단계를 옮겨도 계속되고 표시가 남게 페이지에서 한 번만 씀 */
export function useTravelClips(
  project: TravelProject | null,
  update: (fn: (prev: TravelProject) => TravelProject) => void,
): TravelClips {
  const [working, setWorking] = useState<string[]>([]);
  const [error, setError] = useState("");
  const openId = useRef<string>();
  const id = project?.id;
  useEffect(() => {
    openId.current = id;
    setError("");
    return () => {
      openId.current = undefined;
    };
  }, [id]);

  const make = async (photos: TravelPhoto[], redo = false) => {
    if (!project) return;
    const list = photos.filter((p) => !working.includes(p.id) && (redo ? p.video : !p.video));
    if (!list.length) return;
    if (!shotformReplicateKey()) return setError(REPLICATE_KEY_MISSING);
    setError("");
    const ids = list.map((p) => p.id);
    setWorking((now) => [...now, ...ids]);

    // 돈을 낸 결과라 다른 프로젝트나 화면으로 옮겼어도 원래 프로젝트에 저장
    const save = async (photoId: string, patch: Partial<TravelPhoto>) => {
      if (openId.current === project.id)
        return update((p) => (p.id === project.id ? patchTravelPhoto(p, photoId, patch) : p));
      const stored = await loadTravelProject(project.id);
      if (stored) await saveTravelProject(patchTravelPhoto(stored, photoId, patch));
    };

    try {
      const known = photoSceneSecs(project);
      const sceneSec = new Map(ids.map((photoId) => [photoId, known.get(photoId) ?? UNKNOWN_SCENE_SEC]));
      const extraById = new Map<string, string>();
      // 사용자가 한국어로 쓴 프롬프트는 영상 AI용 영어로 바꿔 보냄
      let targets = await Promise.all(
        list.map(async (p) => (p.userPrompt?.trim() ? { ...p, userPrompt: await translateReviewNote(p.userPrompt) } : p)),
      );
      if (redo) {
        for (const p of list) {
          const note = await translateReviewNote(p.review?.note ?? "");
          extraById.set(p.id, [travelFixText(p.review?.fixes), note].filter(Boolean).join(" "));
        }
        targets = targets.map((p) => ({
          ...p,
          video: undefined,
          // '바람 약하게'를 고르면 세기 '크게'보다 먼저
          ...(p.review?.fixes?.includes("less-wind") ? { motionPower: "calm" as const } : {}),
        }));
      }
      const { failed } = await animateTravelPhotos(
        targets,
        sceneSec,
        (photoId, video, why) => {
          const before = list.find((p) => p.id === photoId)!;
          setWorking((now) => now.filter((x) => x !== photoId));
          save(
            photoId,
            { video, clipVersion: redo ? (before.clipVersion ?? 1) + 1 : 1, review: undefined, clipNote: why || undefined },
          ).catch(() => setError("만든 영상을 저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요."));
        },
        Boolean(project.animatePeople),
        extraById,
        Boolean(project.clip1080),
      );
      if (failed.length) setError(`${failed.length}장은 영상으로 만들지 못했어요: ${failed[0]}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "영상을 만들지 못했어요.");
    } finally {
      setWorking((now) => now.filter((x) => !ids.includes(x)));
    }
  };

  return { working, error, make };
}
