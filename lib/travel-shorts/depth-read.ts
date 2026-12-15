/** 사진의 깊이·물 자리를 사용자 컴퓨터에서 읽음 (public/travel-*-worker.js). 화면이 멈추지 않게 따로 돌림 */

import { loadPhotoBitmap } from "@/lib/travel-shorts/render"
import type { TravelDepth } from "@/lib/travel-shorts/depth-camera"

const workers = new Map<string, Worker>()
let n = 0

/** maxSide = 모델이 보는 크기 */
export async function readPhotoMap(script: string, blob: Blob, maxSide: number, extra?: object): Promise<TravelDepth> {
  const full = await loadPhotoBitmap(blob)
  const k = Math.min(1, maxSide / Math.max(full.width, full.height))
  const bitmap = await createImageBitmap(full, {
    resizeWidth: Math.round(full.width * k),
    resizeHeight: Math.round(full.height * k),
    resizeQuality: "high",
  })
  full.close()
  const w = workers.get(script) ?? new Worker(script, { type: "module" })
  workers.set(script, w)
  const id = ++n
  return new Promise((resolve, reject) => {
    const stop = (fail?: Error) => {
      w.removeEventListener("message", onMessage)
      w.removeEventListener("error", onError)
      if (fail) reject(fail)
    }
    const onMessage = ({ data }: MessageEvent<{ id: number; map?: TravelDepth; error?: string }>) => {
      if (data.id !== id) return
      stop(data.map ? undefined : new Error(data.error || "사진을 읽지 못했어요"))
      if (data.map) resolve(data.map)
    }
    const onError = () => {
      workers.delete(script)
      stop(new Error("사진 읽기 도구를 불러오지 못했어요"))
    }
    w.addEventListener("message", onMessage)
    w.addEventListener("error", onError)
    w.postMessage({ id, bitmap, ...extra }, [bitmap])
  })
}

export const readPhotoDepth = ({ blob }: { blob: Blob }) => readPhotoMap("/travel-depth-worker.js", blob, 518)
