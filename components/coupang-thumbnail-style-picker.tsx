"use client"

import { useEffect, useState } from "react"
import {
  COUPANG_THUMBNAIL_STYLES,
  drawCoupangThumbnail,
  ensureCoupangThumbnailFonts,
  loadCoupangThumbnailImage,
  type CoupangThumbnailStyleId,
  type CoupangThumbnailText,
} from "@/lib/coupang-thumbnail"

type Props = {
  imageUrl: string
  text: CoupangThumbnailText
  value: CoupangThumbnailStyleId
  onChange: (style: CoupangThumbnailStyleId) => void
}

/** 만든 배경과 문구를 디자인별로 작게 보여 주고 고르게 한다 */
export function CoupangThumbnailStylePicker({ imageUrl, text, value, onChange }: Props) {
  const [previews, setPreviews] = useState<Partial<Record<CoupangThumbnailStyleId, string>>>({})

  useEffect(() => {
    let cancelled = false
    void Promise.all([loadCoupangThumbnailImage(imageUrl), ensureCoupangThumbnailFonts()])
      .then(([img]) => {
        if (cancelled) return
        const full = document.createElement("canvas")
        const small = document.createElement("canvas")
        small.width = 180
        small.height = 320
        const next: Partial<Record<CoupangThumbnailStyleId, string>> = {}
        for (const { id } of COUPANG_THUMBNAIL_STYLES) {
          drawCoupangThumbnail(full, img, text, id)
          small.getContext("2d")?.drawImage(full, 0, 0, small.width, small.height)
          next[id] = small.toDataURL("image/jpeg", 0.85)
        }
        setPreviews(next)
      })
      .catch((error) => console.warn("[쿠팡 썸네일] 디자인 미리보기 실패:", error))
    return () => {
      cancelled = true
    }
  }, [imageUrl, text])

  return (
    <div style={{ width: "300px" }}>
      <p className="mb-2 text-xs text-gray-600">디자인을 누르면 바로 바뀝니다. 배경은 다시 만들지 않습니다.</p>
      <div className="grid grid-cols-3 gap-2">
        {COUPANG_THUMBNAIL_STYLES.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={value === id}
            onClick={() => onChange(id)}
            className={`overflow-hidden rounded-md border-2 bg-white text-xs ${
              value === id ? "border-purple-500 font-semibold text-purple-700" : "border-gray-200 text-gray-600 hover:border-gray-400"
            }`}
          >
            <span className="block bg-gray-100" style={{ aspectRatio: "9/16" }}>
              {previews[id] && <img src={previews[id]} alt="" className="block h-full w-full" />}
            </span>
            <span className="block py-1">{label}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
