/** 쿠팡 상세페이지의 세로로 긴 안내 그림에서 사진만 찾아 자를 자리를 냄 (글자·표·빈 여백은 버림) */

export type CutBox = { x: number; y: number; w: number; h: number }

/** 찾기용으로 줄인 그림의 가로 */
export const CUT_SCAN_WIDTH = 270

/**
 * 바탕색만 있는 가로줄로 그림을 토막 내고, 바탕색이 거의 안 보이는 네모 토막만 사진으로 봄.
 * shortcut: 바탕에 무늬가 깔린 그림은 토막이 나지 않아 건너뜀. 그런 상품이 많아지면 AI 로 자리를 찾게 바꾼다
 */
export function findPhotoBoxes(rgba: ArrayLike<number>, width: number, height: number): CutBox[] {
  const near = (i: number, c: number[]) =>
    Math.abs(rgba[i]! - c[0]!) < 14 && Math.abs(rgba[i + 1]! - c[1]!) < 14 && Math.abs(rgba[i + 2]! - c[2]!) < 14
  // 카드 테두리 바깥은 빼고 가운데 80% 만 봄
  const from = Math.round(width * 0.1)
  const to = Math.round(width * 0.9)
  const flatColor = (y: number): number[] | null => {
    const mid = (y * width + Math.round(width / 2)) * 4
    const c = [rgba[mid]!, rgba[mid + 1]!, rgba[mid + 2]!]
    let hit = 0
    for (let x = from; x < to; x++) if (near((y * width + x) * 4, c)) hit++
    return hit >= (to - from) * 0.985 ? c : null
  }

  const boxes: CutBox[] = []
  const close = (top: number, bottom: number, bg: number[]) => {
    const h = bottom - top
    if (h > width * 1.5) return
    // 바탕이 아닌 세로줄이 이어지는 가장 넓은 구간 = 사진의 좌우
    let best = { x: 0, w: 0 }
    let start = -1
    for (let x = 0; x <= width; x++) {
      let same = 0
      if (x < width) for (let y = top; y < bottom; y++) if (near((y * width + x) * 4, bg)) same++
      const inside = x < width && same < h * 0.6
      if (inside && start < 0) start = x
      if (!inside && start >= 0) {
        if (x - start > best.w) best = { x: start, w: x - start }
        start = -1
      }
    }
    // 가로로 긴 띠는 제목 배너이고, 세로 영상으로 잘라도 흐림
    if (best.w < width * 0.55 || h < best.w * 0.48) return
    let bgCount = 0
    const colors = new Set<number>()
    for (let y = top; y < bottom; y++)
      for (let x = best.x; x < best.x + best.w; x++) {
        const i = (y * width + x) * 4
        if (near(i, bg)) bgCount++
        colors.add(((rgba[i]! >> 4) << 8) | ((rgba[i + 1]! >> 4) << 4) | (rgba[i + 2]! >> 4))
      }
    // 글자·표는 바탕이 많이 보이고, 단색 그림은 색이 몇 가지 안 됨
    if (bgCount > best.w * h * 0.25 || colors.size < 90) return
    // 둥근 모서리와 테두리를 피해 조금 안쪽으로
    const inset = Math.round(width * 0.012)
    boxes.push({ x: best.x + inset, y: top + inset, w: best.w - inset * 2, h: h - inset * 2 })
  }

  let bg = [255, 255, 255]
  let top = -1
  for (let y = 0; y <= height; y++) {
    const flat = y < height ? flatColor(y) : bg
    if (!flat) {
      if (top < 0) top = y
      continue
    }
    if (top >= 0) close(top, y, bg)
    top = -1
    bg = flat
  }
  return boxes
}
