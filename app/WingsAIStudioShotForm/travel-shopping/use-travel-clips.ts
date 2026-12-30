"use client";

import { useEffect, useRef, useState } from "react";
import { translateReviewNote } from "@/lib/travel-shorts/ai-client";
import { REPLICATE_KEY_MISSING, animateTravelPhotos, isSmallPhoto, shotformReplicateKey } from "@/lib/travel-shorts/animate";
import { estimateTravelTimeline } from "@/lib/travel-shorts/render";
import { CLIP_UNKNOWN_SEC, clipSecondsFor, clipWayOf, type ClipQuality, type ClipWay } from "@/lib/travel-shorts/clip-quality";
import { autoShots } from "@/lib/travel-shorts/clip-shot";
import { travelFixText } from "@/lib/travel-shorts/review-fixes";
import { patchTravelPhoto } from "@/lib/travel-shorts/scene-edit";
import { loadTravelProject, saveTravelProject } from "@/lib/travel-shorts/store";
import { selectedTravelScript, travelScriptKey, type TravelPhoto, type TravelProject } from "@/lib/travel-shorts/types";

/** 다시 만들 방식. 무료 효과를 고른 채면 그 영상을 처음 만든 방식으로 */
export const redoQuality = (way: ClipWay, photo: TravelPhoto): ClipQuality => (way === "free" ? (photo.clipQuality ?? "save") : way);

/** 사진마다 만들 영상 길이(초). 장면 길이만큼만, 여러 장면에 쓰면 긴 쪽 */
export function clipSecondsById(project: TravelProject): Map<string, number> {
  const out = new Map(project.photos.map((p) => [p.id, 0]));
  const variant = selectedTravelScript(project);
  if (variant) {
    const voiced = project.audio?.scriptKey === travelScriptKey(variant) ? project.audio.sceneTimes : undefined;
    const { scenes } = estimateTravelTimeline(variant);
    variant.scenes.forEach((s, i) => {
      const [start, end] = voiced?.[i] ?? scenes[i]!;
      if (out.has(s.photoId)) out.set(s.photoId, Math.max(out.get(s.photoId)!, clipSecondsFor(end - start, Boolean(voiced?.[i]))));
    });
  }
  out.forEach((sec, id) => sec || out.set(id, CLIP_UNKNOWN_SEC));
  return out;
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
    const way = clipWayOf(project);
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
      const extraById = new Map<string, string>();
      // 번역하기 전 한국어 글에서 카메라 움직임을 읽음. 다시 만들 때 적은 메모가 먼저
      const shots = autoShots(
        await Promise.all(
          project.photos.map(async (p) => ({
            ...p,
            userPrompt: [redo ? p.review?.note : "", p.userPrompt].filter(Boolean).join(" "),
            small: ids.includes(p.id) && (await isSmallPhoto(p).catch(() => false)),
          })),
        ),
        new Set(ids),
      );
      // 사용자가 한국어로 쓴 프롬프트는 영상 AI용 영어로 바꿔 보냄
      let targets = await Promise.all(
        list.map(async (p) => (p.userPrompt?.trim() ? { ...p, userPrompt: await translateReviewNote(p.userPrompt) } : p)),
      );
      if (redo) {
        for (const p of list) {
          const note = await translateReviewNote(p.review?.note ?? "");
          extraById.set(p.id, [travelFixText(p.review?.fixes), note].filter(Boolean).join(" "));
        }
        targets = targets.map((p) => ({ ...p, video: undefined }));
      }
      const { failed } = await animateTravelPhotos(
        targets,
        clipSecondsById(project),
        (photoId, video, why) => {
          const before = list.find((p) => p.id === photoId)!;
          setWorking((now) => now.filter((x) => x !== photoId));
          save(
            photoId,
            { video, clipShot: shots.get(photoId), clipQuality: redoQuality(way, before), clipVersion: redo ? (before.clipVersion ?? 1) + 1 : 1, review: undefined, clipNote: why || undefined },
          ).catch(() => setError("만든 영상을 저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요."));
        },
        Boolean(project.animatePeople),
        extraById,
        (photo) => redoQuality(way, photo),
        shots,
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
