/** 사진의 깊이를 사용자 컴퓨터에서 읽음 (public/travel-depth-worker.js). 화면이 멈추지 않게 따로 돌림 */

import { loadPhotoBitmap } from "@/lib/travel-shorts/render"
import type { TravelDepth } from "@/lib/travel-shorts/depth-camera"

/** 모델이 보는 크기 */
const IN = 518

let worker: Worker | null = null
let n = 0

export async function readPhotoDepth(blob: Blob): Promise<TravelDepth> {
  const full = await loadPhotoBitmap(blob)
  const k = Math.min(1, IN / Math.max(full.width, full.height))
  const bitmap = await createImageBitmap(full, {
    resizeWidth: Math.round(full.width * k),
    resizeHeight: Math.round(full.height * k),
    resizeQuality: "high",
  })
  full.close()
  const w = (worker ??= new Worker("/travel-depth-worker.js", { type: "module" }))
  const id = ++n
  return new Promise((resolve, reject) => {
    const stop = (fail?: Error) => {
      w.removeEventListener("message", onMessage)
      w.removeEventListener("error", onError)
      if (fail) reject(fail)
    }
    const onMessage = ({ data }: MessageEvent<{ id: number; depth?: TravelDepth; error?: string }>) => {
      if (data.id !== id) return
      stop(data.depth ? undefined : new Error(data.error || "깊이를 읽지 못했어요"))
      if (data.depth) resolve(data.depth)
    }
    const onError = () => {
      worker = null
      stop(new Error("깊이 읽기 도구를 불러오지 못했어요"))
    }
    w.addEventListener("message", onMessage)
    w.addEventListener("error", onError)
    w.postMessage({ id, bitmap }, [bitmap])
  })
}
