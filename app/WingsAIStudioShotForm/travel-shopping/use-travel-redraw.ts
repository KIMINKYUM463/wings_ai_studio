"use client";

import { useEffect, useRef, useState } from "react";
import { REPLICATE_KEY_MISSING, shotformReplicateKey } from "@/lib/travel-shorts/animate";
import { clipPrompt } from "@/lib/travel-shorts/clip-prompt";
import { askRedrawCheck } from "@/lib/travel-shorts/ai-client";
import { CLIP_UNCHECKED } from "@/lib/travel-shorts/clip-check";
import { holdRedraw, mustRedraw, redrawPrompt, redrawQualityOf, withRedraw } from "@/lib/travel-shorts/redraw";
import { loadPhotoBitmap, photoToSmallDataUrl } from "@/lib/travel-shorts/render";
import { loadTravelProject, saveTravelProject } from "@/lib/travel-shorts/store";
import type { TravelPhoto, TravelProject } from "@/lib/travel-shorts/types";
import { checkTravelRedraw, startTravelRedraw } from "./redraw-actions";
import { assertPhotoOpens, isPhotoFile } from "./travel-ui";

export const FLOW_URL = "https://flow.google.com/";
const MAX_WAIT_MS = 5 * 60_000;
const MAX_VIDEO_BYTES = 60 * 1024 * 1024;

/** Flow 에서 만들 것: 아직 새로 그리지 않은 사진이면 그림, 그린 뒤면 영상 */
export const flowKind = (p: TravelPhoto): "image" | "video" => (p.original && !p.heldRedraw ? "video" : "image");
export type TravelRedraw = {
  /** 자동으로 그리는 중인 사진 id */
  working: string[];
  error: string;
  auto: (photos: TravelPhoto[]) => Promise<void>;
  /** 영상으로 만들기 전에: 참고로만 쓸 사진은 먼저 새로 그림. 아직 쓸 수 없는 사진은 빼고 돌려줌 */
  prepare: (photos: TravelPhoto[]) => Promise<TravelPhoto[]>;
  /** Flow 에 붙여 넣을 지시문 */
  flowPrompt: (photo: TravelPhoto) => string;
  /** Flow 에 올릴 사진을 내려받음 */
  savePicture: (photo: TravelPhoto, index: number) => Promise<void>;
  /** Flow 에서 내려받은 그림·영상 */
  receive: (photoId: string, file: File) => Promise<void>;
};

/** 아직 만드는 중 — 주문 번호를 지우지 않음 */
class StillWaiting extends Error {}

async function waitForRedraw(id: string, key: string): Promise<string> {
  const until = Date.now() + MAX_WAIT_MS;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 3000));
    // 잠깐 끊긴 것이면 이미 주문한 그림이라 계속 기다림
    const { url, error } = await checkTravelRedraw(id, key).catch(() => ({ url: undefined, error: undefined }));
    if (error) throw new Error(error);
    if (url) return url;
  }
  throw new StillWaiting("그림이 오래 걸리고 있어요. 프로젝트를 다시 열면 이어서 받아요.");
}

/** 원본과 다른 곳이 보이면 이유, 괜찮으면 빈 문자열 */
async function redrawProblem(original: Blob, drawn: Blob): Promise<string> {
  try {
    const [a, b] = await Promise.all([photoToSmallDataUrl(original, 1280, 0.85), photoToSmallDataUrl(drawn, 1280, 0.85)]);
    const { ok, why } = await askRedrawCheck(a, b);
    return ok ? "" : why;
  } catch {
    return CLIP_UNCHECKED;
  }
}

/** 숙소 사진을 참고로 화면을 새로 그리기. 단계를 옮겨도 계속되게 페이지에서 한 번만 씀 */
export function useTravelRedraw(
  project: TravelProject | null,
  update: (fn: (prev: TravelProject) => TravelProject) => void,
): TravelRedraw {
  const [working, setWorking] = useState<string[]>([]);
  const [error, setError] = useState("");
  const openId = useRef<string>();
  /** 지금 이 창에서 기다리는 사진 (이어받기가 겹치지 않게) */
  const waiting = useRef(new Set<string>());
  const id = project?.id;
  useEffect(() => {
    openId.current = id;
    setError("");
    return () => {
      openId.current = undefined;
    };
  }, [id]);

  // 돈을 낸 결과라 다른 프로젝트나 화면으로 옮겼어도 원래 프로젝트에 저장
  const save = async (projectId: string, photoId: string, change: (photo: TravelPhoto) => TravelPhoto) => {
    const fix = (p: TravelPhoto) => (p.id === photoId ? change(p) : p);
    const apply = (p: TravelProject) => ({ ...p, photos: p.photos.map(fix), sparePhotos: p.sparePhotos?.map(fix) });
    if (openId.current === projectId) return update((p) => (p.id === projectId ? apply(p) : p));
    const stored = await loadTravelProject(projectId);
    if (stored) await saveTravelProject(apply(stored));
  };

  /** 원본과 비교해 괜찮으면 장면에 바로 쓰고, 다른 곳이 보이면 따로 둠. 쓰게 된 사진을 돌려줌 */
  const place = async (projectId: string, photo: TravelPhoto, drawn: Blob): Promise<TravelPhoto | null> => {
    const why = await redrawProblem(photo.original?.blob ?? photo.blob, drawn);
    await save(projectId, photo.id, (p) => (why ? holdRedraw(p, drawn, why) : withRedraw(p, drawn)));
    return why ? null : withRedraw(photo, drawn);
  };

  /** 주문한 그림이 완성되면 받아서 검사 */
  const finish = async (projectId: string, photo: TravelPhoto, order: string, key: string) => {
    const res = await fetch(await waitForRedraw(order, key));
    if (!res.ok) throw new Error(`완성된 그림을 받지 못했어요. (${res.status})`);
    return place(projectId, photo, await res.blob());
  };

  const store = async (projectId: string, photo: TravelPhoto, file: File) => {
    if (file.type.startsWith("video/")) {
      if (file.size > MAX_VIDEO_BYTES) throw new Error("영상은 60MB 이하로 올려 주세요.");
      return save(projectId, photo.id, (p) => ({ ...p, video: file, heldVideo: undefined, clipVersion: 1, review: undefined, clipNote: undefined }));
    }
    if (!isPhotoFile(file)) throw new Error("그림이나 영상 파일을 골라 주세요.");
    await assertPhotoOpens(file);
    setWorking((now) => [...now, photo.id]);
    try {
      await place(projectId, photo, file);
    } finally {
      setWorking((now) => now.filter((x) => x !== photo.id));
    }
  };
  const fail = (e: unknown, text: string) => setError(e instanceof Error ? e.message : text);

  /** 새로 그려서 장면에 쓰게 된 사진들 */
  const draw = async (photos: TravelPhoto[]): Promise<TravelPhoto[]> => {
    const drawn: TravelPhoto[] = [];
    if (!project) return drawn;
    const queue = photos.filter((p) => !waiting.current.has(p.id));
    if (!queue.length) return drawn;
    const key = shotformReplicateKey();
    if (!key) {
      setError(REPLICATE_KEY_MISSING);
      return drawn;
    }
    queue.forEach((p) => waiting.current.add(p.id));
    const projectId = project.id;
    const quality = redrawQualityOf(project);
    const failed: string[] = [];
    setError("");
    // queue 는 아래에서 비워지므로 번호를 먼저 적어 둠
    const ids = queue.map((p) => p.id);
    setWorking((now) => [...now, ...ids]);
    const worker = async () => {
      for (let photo = queue.shift(); photo; photo = queue.shift()) {
        const { id: photoId } = photo;
        try {
          const source = photo.original ? { ...photo, ...photo.original } : photo;
          const image = await photoToSmallDataUrl(source.blob, 1600, 0.92);
          const started = await startTravelRedraw(image, redrawPrompt(source, quality), key, quality);
          if (!started.id) throw new Error(started.error || "그림을 만들지 못했어요.");
          const order = started.id;
          await save(projectId, photoId, (p) => ({ ...p, redrawId: order }));
          const used = await finish(projectId, photo, order, key);
          if (used) drawn.push(used);
        } catch (e) {
          failed.push(e instanceof Error ? e.message : String(e));
          if (!(e instanceof StillWaiting))
            await save(projectId, photoId, (p) => ({ ...p, redrawId: undefined })).catch(() => undefined);
        } finally {
          waiting.current.delete(photoId);
          setWorking((now) => now.filter((x) => x !== photoId));
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    if (failed.length) setError(`${failed.length}장은 그리지 못했어요: ${failed[0]}`);
    return drawn;
  };
  const auto = async (photos: TravelPhoto[]) => void (await draw(photos));

  const prepare = async (photos: TravelPhoto[]) => {
    const raw = new Set<string>();
    for (const p of photos) {
      const bmp = await loadPhotoBitmap(p.blob);
      if (mustRedraw(p, bmp.width, bmp.height)) raw.add(p.id);
      bmp.close();
    }
    // 이미 그려서 확인을 기다리는 그림이 있으면 또 결제하지 않음
    const drawn = await draw(photos.filter((p) => raw.has(p.id) && !p.heldRedraw));
    return photos.flatMap((p) => (raw.has(p.id) ? drawn.filter((d) => d.id === p.id) : [p]));
  };

  // 그리는 중에 창을 닫았으면, 다시 열었을 때 이미 결제한 그림을 이어서 받음
  useEffect(() => {
    const key = shotformReplicateKey();
    if (!project || !key) return;
    for (const photo of project.photos) {
      const { id: photoId, redrawId } = photo;
      if (!redrawId || waiting.current.has(photoId)) continue;
      waiting.current.add(photoId);
      setWorking((now) => [...now, photoId]);
      finish(project.id, photo, redrawId, key)
        .catch(async (e) => {
          fail(e, "그리던 그림을 받지 못했어요.");
          if (!(e instanceof StillWaiting)) await save(project.id, photoId, (p) => ({ ...p, redrawId: undefined }));
        })
        .catch(() => undefined)
        .finally(() => {
          waiting.current.delete(photoId);
          setWorking((now) => now.filter((x) => x !== photoId));
        });
    }
    // 프로젝트를 열 때 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const flowSource = (photo: TravelPhoto) => (photo.original && photo.heldRedraw ? { ...photo, ...photo.original } : photo);
  const flowPrompt = (photo: TravelPhoto) =>
    flowKind(photo) === "image"
      ? redrawPrompt(flowSource(photo))
      : `Make one vertical 9:16 video that starts from the attached picture as its first frame. ` + clipPrompt(photo, Boolean(project?.animatePeople), "", { shot: photo.userShot ?? "living", life: "" });

  const savePicture = async (photo: TravelPhoto, index: number) => {
    setError("");
    try {
      const href = await photoToSmallDataUrl(flowSource(photo).blob, 1920, 0.92);
      const name = flowKind(photo) === "image" ? "참고사진" : "첫장면";
      Object.assign(document.createElement("a"), { href, download: `${index + 1}-${name}.jpg` }).click();
    } catch (e) {
      fail(e, "사진을 저장하지 못했어요.");
    }
  };

  const receive = async (photoId: string, file: File) => {
    const photo = project?.photos.find((p) => p.id === photoId);
    if (!project || !photo) return;
    setError("");
    try {
      await store(project.id, photo, file);
    } catch (e) {
      fail(e, "파일을 읽지 못했어요.");
    }
  };

  return { working, error, auto, prepare, flowPrompt, savePicture, receive };
}
