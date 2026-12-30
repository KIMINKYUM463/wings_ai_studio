/** 여행쇼핑숏폼 클라우드 PC 고화질 렌더 (브라우저 쪽) — 파일을 GCS 에 올리고, 렌더를 맡기고, 끝나면 mp4 를 받음 */

import { loadTravelImages, smallPhotoPosters, travelEnding, type TravelTimeline } from "@/lib/travel-shorts/render"
import {
  DEFAULT_TRAVEL_STYLE,
  type TravelProject,
  type TravelScriptVariant,
} from "@/lib/travel-shorts/types"

async function uploadToGcs(blob: Blob, name: string, contentType: string): Promise<string> {
  const ext = contentType.includes("jpeg") ? "jpg" : contentType.includes("wav") ? "wav" : contentType.includes("webm") ? "webm" : "mp4"
  const fileName = `travel_${name}_${Date.now()}.${ext}`
  const res = await fetch("/api/upload-to-gcs/signed-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    // 쇼핑 전용 버킷(wings_short)은 결제 계정이 해지돼 업로드가 403. 렌더 입력은 임시라 하루 뒤 지워지는 기본 버킷에 둔다
    body: JSON.stringify({ fileName, contentType }),
  })
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || `업로드 주소 실패 (${res.status})`)
  const { signedUrl, fileName: stored } = (await res.json()) as { signedUrl: string; fileName: string }
  const put = await fetch(signedUrl, { method: "PUT", body: blob, headers: { "Content-Type": contentType } })
  if (!put.ok) throw new Error("파일 업로드 실패")
  const read = await fetch("/api/upload-to-gcs/signed-read-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fileName: stored }),
  })
  if (!read.ok) throw new Error("읽기 주소 생성 실패")
  return ((await read.json()) as { readUrl: string }).readUrl
}

/** 미리보기와 같은 '여백 걷어낸' 사진을 JPEG 로 */
async function bitmapToJpeg(bmp: ImageBitmap | HTMLCanvasElement): Promise<Blob> {
  const canvas = document.createElement("canvas")
  canvas.width = bmp.width
  canvas.height = bmp.height
  canvas.getContext("2d")!.drawImage(bmp, 0, 0)
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("사진 변환 실패"))), "image/jpeg", 0.93)
  )
}

const toBase64 = (bytes: Uint8Array) => {
  let s = ""
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(s)
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function renderTravelInCloud(args: {
  project: TravelProject
  variant: TravelScriptVariant
  timeline: TravelTimeline
  /** 영상 맨 앞 한 장면으로 넣을 썸네일 */
  firstFrame?: HTMLCanvasElement
  onStatus: (label: string, ratio: number) => void
  signal?: AbortSignal
}): Promise<Blob> {
  const { project, variant, timeline, firstFrame, onStatus, signal } = args
  const used = project.photos.filter((p) => variant.scenes.some((s) => s.photoId === p.id))
  const bitmaps = await loadTravelImages(used, project.lite)
  const photos: Array<{ id: string; url: string; videoUrl?: string; focusX?: number; focusY?: number; water?: { w: number; h: number; data: string }; depth?: { w: number; h: number; data: string } }> = []
  for (const [i, p] of used.entries()) {
    onStatus(`사진 올리는 중 ${i + 1}/${used.length}`, 0)
    const bmp = bitmaps.get(p.id)
    if (!bmp) throw new Error("사진을 읽지 못했어요")
    // 짜 맞춘 작은 사진에는 원본 기준의 깊이·물 지도가 맞지 않음
    const maps = !smallPhotoPosters.has(bmp)
    const url = await uploadToGcs(await bitmapToJpeg(bmp), `photo${i}`, "image/jpeg")
    const videoUrl = p.video ? await uploadToGcs(p.video, `clip${i}`, p.video.type || "video/mp4") : undefined
    photos.push({ id: p.id, url, ...(videoUrl ? { videoUrl } : {}), ...(typeof p.focusX === "number" ? { focusX: p.focusX } : {}), ...(typeof p.focusY === "number" ? { focusY: p.focusY } : {}), ...(maps && p.water?.w && !videoUrl && project.style?.fx === "cinema" ? { water: { w: p.water.w, h: p.water.h, data: toBase64(p.water.data) } } : {}), ...(maps && p.depth && !videoUrl && !project.style?.flat ? { depth: { w: p.depth.w, h: p.depth.h, data: toBase64(p.depth.data) } } : {}) })
  }
  bitmaps.forEach((b) => b.close())
  onStatus("음성 올리는 중", 0)
  const audioUrl = project.audio ? await uploadToGcs(project.audio.blob, "voice", project.audio.blob.type || "audio/wav") : undefined

  const coverUrl = firstFrame ? await uploadToGcs(await bitmapToJpeg(firstFrame), "cover", "image/jpeg") : undefined

  const res = await fetch("/api/ai-shopping/render-pro/travel", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      variant,
      timeline,
      info: project.style?.hideRegion ? { ...project.info, region: "" } : project.info,
      adLabel: project.adLabel,
      commentKeyword: project.publish?.commentKeyword ?? "",
      ending: travelEnding(project.ending, project.publish?.commentKeyword),
      style: project.style ?? DEFAULT_TRAVEL_STYLE,
      photos,
      audioUrl,
      coverUrl,
    }),
    signal,
  })
  const started = (await res.json().catch(() => ({}))) as { id?: string; url?: string; error?: string }
  if (!res.ok || !started.url) throw new Error(started.error || `렌더 시작 실패 (${res.status})`)

  for (;;) {
    if (signal?.aborted) throw new DOMException("취소됨", "AbortError")
    await sleep(2500)
    const s = (await fetch(`${started.url}?status`, { cache: "no-store", signal })
      .then((r) => r.json())
      .catch(() => ({ state: "running" }))) as { state: string; progress?: number; error?: string }
    if (s.state === "error") throw new Error(s.error || "클라우드 렌더 실패")
    if (s.state === "done") break
    onStatus("클라우드 PC에서 그리는 중", s.progress ?? 0)
  }
  onStatus("영상 받는 중", 1)
  const file = await fetch(`${started.url}?download`, { signal })
  if (!file.ok) throw new Error(`영상 받기 실패 (${file.status})`)
  return file.blob()
}
