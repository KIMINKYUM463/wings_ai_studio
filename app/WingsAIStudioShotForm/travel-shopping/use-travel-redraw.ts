"use client";

import { useEffect, useRef, useState } from "react";
import { REPLICATE_KEY_MISSING, shotformReplicateKey } from "@/lib/travel-shorts/animate";
import { clipPrompt, isCalmClip } from "@/lib/travel-shorts/clip-prompt";
import { redrawPrompt, withRedraw } from "@/lib/travel-shorts/redraw";
import { photoToSmallDataUrl } from "@/lib/travel-shorts/render";
import { loadTravelProject, saveTravelProject } from "@/lib/travel-shorts/store";
import type { TravelPhoto, TravelProject } from "@/lib/travel-shorts/types";
import { checkTravelRedraw, startTravelRedraw } from "./redraw-actions";
import { assertPhotoOpens, isPhotoFile } from "./travel-ui";

const FLOW_URL = "https://flow.google.com/";
const MAX_WAIT_MS = 5 * 60_000;
const MAX_VIDEO_BYTES = 60 * 1024 * 1024;

export type FlowKind = "image" | "video";
export type TravelRedraw = {
  /** 자동으로 그리는 중인 사진 id */
  working: string[];
  error: string;
  /** Flow 작업 안내 */
  status: string;
  auto: (photos: TravelPhoto[]) => Promise<void>;
  /** 확장이 있으면 Flow 로 보내고, 없으면 지시문 복사 + 사진 저장 + Flow 열기 */
  toFlow: (photo: TravelPhoto, index: number, kind: FlowKind) => Promise<void>;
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

/** 작은 사진을 새로 그리기. 단계를 옮겨도 계속되게 페이지에서 한 번만 씀 */
export function useTravelRedraw(
  project: TravelProject | null,
  update: (fn: (prev: TravelProject) => TravelProject) => void,
): TravelRedraw {
  const [working, setWorking] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const hasExtension = useRef(false);
  const jobs = useRef(new Map<string, { projectId: string; photoId: string; kind: FlowKind }>());
  const openId = useRef<string>();
  /** 지금 이 창에서 기다리는 사진 (이어받기가 겹치지 않게) */
  const waiting = useRef(new Set<string>());
  const id = project?.id;
  useEffect(() => {
    openId.current = id;
    setError("");
    setStatus("");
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

  /** 주문한 그림이 완성되면 받아서 장면에 바로 씀 */
  const finish = async (projectId: string, photoId: string, order: string, key: string) => {
    const res = await fetch(await waitForRedraw(order, key));
    if (!res.ok) throw new Error(`완성된 그림을 받지 못했어요. (${res.status})`);
    const blob = await res.blob();
    await save(projectId, photoId, (p) => withRedraw(p, blob));
  };

  const store = async (projectId: string, photoId: string, file: File) => {
    if (file.type.startsWith("video/")) {
      if (file.size > MAX_VIDEO_BYTES) throw new Error("영상은 60MB 이하로 올려 주세요.");
      return save(projectId, photoId, (p) => ({ ...p, video: file, clipVersion: 1, review: undefined, clipNote: undefined }));
    }
    if (!isPhotoFile(file)) throw new Error("그림이나 영상 파일을 골라 주세요.");
    await assertPhotoOpens(file);
    return save(projectId, photoId, (p) => withRedraw(p, file));
  };
  const fail = (e: unknown, text: string) => setError(e instanceof Error ? e.message : text);

  const storeRef = useRef(store);
  storeRef.current = store;
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const data = event.data;
      if (data?.source !== "wings-flow-helper") return;
      if (data.type === "hello") {
        // 0.2 판까지는 Flow 의 새 주소를 모름 → 직접 넣는 방법으로
        hasExtension.current = parseFloat(data.version) >= 0.3;
        return;
      }
      const job = jobs.current.get(data.jobId);
      if (!job) return;
      if (data.type === "job-accepted")
        setStatus("Flow를 열었어요. 확장 패널에서 「Flow에 넣기」를 누르고, 완성되면 「윙즈로 보내기」를 누르세요.");
      else if (data.type === "job-error") setStatus(`확장 오류: ${data.error || "알 수 없음"}`);
      else if (
        (data.type === "image-result" || data.type === "video-result") &&
        data.videoBuffer instanceof ArrayBuffer
      ) {
        const kind: FlowKind = data.type === "image-result" ? "image" : "video";
        if (kind !== job.kind) return;
        const mime =
          typeof data.mime === "string" && data.mime.startsWith(`${kind}/`)
            ? data.mime
            : kind === "image"
              ? "image/png"
              : "video/mp4";
        const file = new File([data.videoBuffer], `flow.${mime.split("/")[1]}`, { type: mime });
        storeRef
          .current(job.projectId, job.photoId, file)
          .then(() =>
            setStatus(
              kind === "image"
                ? "Flow에서 그린 그림을 장면에 넣었어요."
                : "Flow에서 만든 영상을 장면에 넣었어요.",
            ),
          )
          .catch((e) => fail(e, "Flow 결과를 저장하지 못했어요."));
      }
    };
    window.addEventListener("message", onMessage);
    window.postMessage({ source: "wings-app", type: "ping" }, window.location.origin);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const auto = async (photos: TravelPhoto[]) => {
    if (!project) return;
    const queue = photos.filter((p) => !waiting.current.has(p.id));
    if (!queue.length) return;
    const key = shotformReplicateKey();
    if (!key) return setError(REPLICATE_KEY_MISSING);
    queue.forEach((p) => waiting.current.add(p.id));
    const projectId = project.id;
    const failed: string[] = [];
    setError("");
    setWorking((now) => [...now, ...queue.map((p) => p.id)]);
    const worker = async () => {
      for (let photo = queue.shift(); photo; photo = queue.shift()) {
        const { id: photoId } = photo;
        try {
          const source = photo.original ? { ...photo, ...photo.original } : photo;
          const image = await photoToSmallDataUrl(source.blob, 1600, 0.92);
          const started = await startTravelRedraw(image, redrawPrompt(source), key);
          if (!started.id) throw new Error(started.error || "그림을 만들지 못했어요.");
          const order = started.id;
          await save(projectId, photoId, (p) => ({ ...p, redrawId: order }));
          await finish(projectId, photoId, order, key);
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
  };

  // 그리는 중에 창을 닫았으면, 다시 열었을 때 이미 결제한 그림을 이어서 받음
  useEffect(() => {
    const key = shotformReplicateKey();
    if (!project || !key) return;
    for (const { id: photoId, redrawId } of project.photos) {
      if (!redrawId || waiting.current.has(photoId)) continue;
      waiting.current.add(photoId);
      setWorking((now) => [...now, photoId]);
      finish(project.id, photoId, redrawId, key)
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

  const toFlow = async (photo: TravelPhoto, index: number, kind: FlowKind) => {
    if (!project) return;
    setError("");
    try {
      const source = kind === "image" && photo.original ? { ...photo, ...photo.original } : photo;
      const prompt =
        kind === "image"
          ? redrawPrompt(source)
          : clipPrompt(photo, Boolean(project.animatePeople), "", { shot: photo.userShot ?? "living", life: "" }, isCalmClip(photo));
      const imageDataUrl = await photoToSmallDataUrl(source.blob, 1920, 0.92);
      if (hasExtension.current) {
        const jobId = `travel_${Date.now()}_${index}`;
        jobs.current.set(jobId, { projectId: project.id, photoId: photo.id, kind });
        window.postMessage(
          {
            source: "wings-app",
            type: "flow-job",
            job: { jobId, sceneIndex: index, kind, imageDataUrl, prompt, aspect: "9:16" },
          },
          window.location.origin,
        );
        return setStatus("확장으로 보냈어요…");
      }
      await navigator.clipboard.writeText(prompt);
      const name = kind === "image" ? "참고사진" : "첫장면";
      Object.assign(document.createElement("a"), { href: imageDataUrl, download: `${index + 1}-${name}.jpg` }).click();
      window.open(FLOW_URL, "_blank", "noopener");
      setStatus(
        kind === "image"
          ? "지시문을 복사하고 참고 사진을 저장했어요. Flow에서 이미지 · 9:16을 고르고, 사진을 올린 뒤 지시문을 붙여 넣으세요. 완성된 그림은 2K로 내려받아 「결과 올리기」로 넣어 주세요."
          : "지시문을 복사하고 첫 장면을 저장했어요. Flow에서 영상 · 9:16을 고르고, 첫 장면으로 올린 뒤 지시문을 붙여 넣으세요. 완성된 영상은 「결과 올리기」로 넣어 주세요.",
      );
    } catch (e) {
      fail(e, "Flow로 보낼 준비를 하지 못했어요.");
    }
  };

  const receive = async (photoId: string, file: File) => {
    if (!project) return;
    setError("");
    try {
      await store(project.id, photoId, file);
      setStatus("");
    } catch (e) {
      fail(e, "파일을 읽지 못했어요.");
    }
  };

  return { working, error, status, auto, toFlow, receive };
}
