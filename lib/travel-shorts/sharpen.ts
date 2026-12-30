/** 작은 사진을 사용자 컴퓨터에서 선명하게 (public/travel-sharpen-worker.js). 원본 모양은 그대로 두고 요금도 없음 */

import { readPhotoMap } from "@/lib/travel-shorts/depth-read"
import { needsRedraw } from "@/lib/travel-shorts/redraw"
import { loadPhotoBitmap } from "@/lib/travel-shorts/render"
import type { TravelPhoto } from "@/lib/travel-shorts/types"

const made = new WeakMap<Blob, Promise<Blob>>()

/** 이미 충분히 큰 사진이면 빈 Blob */
export function sharpenPhoto({ blob, sharp }: Pick<TravelPhoto, "blob" | "sharp">): Promise<Blob> {
  if (sharp) return Promise.resolve(sharp)
  const before = made.get(blob)
  if (before) return before
  const now = (async () => {
    const bmp = await loadPhotoBitmap(blob)
    const small = needsRedraw(bmp.width, bmp.height)
    bmp.close()
    return small ? readPhotoMap<Blob>("/travel-sharpen-worker.js", blob, Infinity) : new Blob()
  })()
  made.set(blob, now)
  now.catch(() => made.delete(blob))
  return now
}
