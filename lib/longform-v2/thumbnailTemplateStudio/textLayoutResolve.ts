import { measureTextLineWidth, resolveSlotCanvasPivot } from './textCanvasAnchor'
import { applyCatalogVisualStyleToTextItem } from './catalogTextStyle'
import { measureTextOuterBox, TEXT_SELECTION_PAD } from './textGeometry'
import { getProTemplate } from './catalog'
import { resolveTemplateTextSlots } from './templateTextSlots'
import { STUDIO_CANVAS_H, STUDIO_CANVAS_W } from './types'
import type { ThumbnailStudioDocument } from './types'
import type { TextItem } from '@/app/WingsAIStudio/longform-v2/thumbnail-studio/YoutubeThumbnailManualEditor'

const GAP_PX_DEFAULT = 20
const GAP_PX_TIGHT = 10

function stackGapPx(templateId: string): number {
  if (templateId === 'historical_hook_right') return GAP_PX_TIGHT
  return GAP_PX_DEFAULT
}
const MAX_PASSES = 20
const BOTTOM_MARGIN = 20
const TOP_MARGIN = 10

function getMeasureContext(): CanvasRenderingContext2D | null {
  if (typeof OffscreenCanvas !== 'undefined') {
    const c = new OffscreenCanvas(STUDIO_CANVAS_W, STUDIO_CANVAS_H)
    return c.getContext('2d') as CanvasRenderingContext2D | null
  }
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas')
    c.width = STUDIO_CANVAS_W
    c.height = STUDIO_CANVAS_H
    return c.getContext('2d')
  }
  return null
}

type TextBox = { left: number; top: number; right: number; bottom: number }

/** 옆으로 나란히 놓인 문구는 겹친 것이 아님 */
function boxesOverlap(a: TextBox, b: TextBox, gap: number): boolean {
  return b.top < a.bottom + gap && a.left < b.right && b.left < a.right
}

function catalogFontFloor(doc: ThumbnailStudioDocument, index: number): number {
  const tpl = getProTemplate(doc.templateId)
  const catalog = tpl?.textSlots[index]?.fontSize
  return Math.max(22, Math.round((catalog ?? 48) * 0.72))
}

function applySlotGeometryToLayers(
  doc: ThumbnailStudioDocument,
  items: TextItem[],
  measureCtx: CanvasRenderingContext2D | null,
): TextItem[] {
  const slots = resolveTemplateTextSlots(doc.templateId, doc.templateStyle)
  const next = [...items]
  for (let i = 0; i < next.length; i++) {
    const slot = slots[i]
    if (!slot) continue
    const text = next[i].text
    const fontSize = next[i].fontSize > 0 ? next[i].fontSize : slot.fontSize
    const textWidthPx =
      measureCtx && text.trim()
        ? measureTextLineWidth(
            measureCtx,
            text,
            fontSize,
            slot.fontFamily ?? next[i].fontFamily,
          )
        : undefined
    const { x, y } = resolveSlotCanvasPivot({ ...slot, fontSize }, { textWidthPx })
    next[i] = applyCatalogVisualStyleToTextItem(
      {
        ...next[i],
        x,
        y,
        textAlign: slot.textAlign,
        fontSize,
        rotation: slot.rotationDeg ?? next[i].rotation ?? 0,
      },
      slot,
      fontSize,
    )
  }
  return next
}

function activeTextIndices(items: TextItem[]): number[] {
  return items.map((t, i) => (t.text.trim() ? i : -1)).filter((i) => i >= 0)
}

function sortByTop(ctx: CanvasRenderingContext2D, items: TextItem[], indices: number[]): number[] {
  return [...indices].sort(
    (a, b) => measureTextOuterBox(ctx, items[a]).top - measureTextOuterBox(ctx, items[b]).top,
  )
}

function stackVerticalBounds(
  ctx: CanvasRenderingContext2D,
  items: TextItem[],
  indices: number[],
): { minTop: number; maxBottom: number } {
  let minTop = STUDIO_CANVAS_H
  let maxBottom = 0
  for (const i of indices) {
    const box = measureTextOuterBox(ctx, items[i])
    minTop = Math.min(minTop, box.top)
    maxBottom = Math.max(maxBottom, box.bottom)
  }
  return { minTop, maxBottom }
}

function shiftActiveLayers(items: TextItem[], indices: number[], dy: number): TextItem[] {
  if (Math.abs(dy) < 0.5) return items
  const next = [...items]
  for (const i of indices) {
    next[i] = { ...next[i], y: next[i].y + dy }
  }
  return next
}

/** 겹침 해소: 아래로 밀기만 (크기는 유지) */
function pushApartOverlapping(
  ctx: CanvasRenderingContext2D,
  items: TextItem[],
  indices: number[],
  gapPx: number,
): TextItem[] {
  let next = [...items]
  let order = sortByTop(ctx, next, indices)

  for (let pass = 0; pass < MAX_PASSES; pass++) {
    let changed = false
    order = sortByTop(ctx, next, indices)

    for (let j = 1; j < order.length; j++) {
      const curI = order[j]
      for (let k = 0; k < j; k++) {
        const prevBox = measureTextOuterBox(ctx, next[order[k]])
        const curBox = measureTextOuterBox(ctx, next[curI])

        if (boxesOverlap(prevBox, curBox, gapPx)) {
          const dy = prevBox.bottom + gapPx - curBox.top
          next[curI] = { ...next[curI], y: next[curI].y + dy }
          changed = true
        }
      }
    }

    if (!changed) break
  }

  return next
}

/** 캔버스 안으로 전체 스택 이동 (크기 유지) */
function fitStackInsideCanvas(
  ctx: CanvasRenderingContext2D,
  items: TextItem[],
  indices: number[],
): TextItem[] {
  let next = [...items]
  const { maxBottom } = stackVerticalBounds(ctx, next, indices)

  if (maxBottom > STUDIO_CANVAS_H - BOTTOM_MARGIN) {
    const dy = maxBottom - (STUDIO_CANVAS_H - BOTTOM_MARGIN)
    next = shiftActiveLayers(next, indices, -dy)
  }

  const afterBottom = stackVerticalBounds(ctx, next, indices)
  if (afterBottom.minTop < TOP_MARGIN) {
    next = shiftActiveLayers(next, indices, TOP_MARGIN - afterBottom.minTop)
  }

  return next
}

/**
 * 세로 공간이 부족할 때만 모든 줄에 동일 비율로 축소 (상대 크기 유지).
 * 카탈로그 하한 아래로는 줄이지 않음.
 */
function uniformScaleToFitHeight(
  ctx: CanvasRenderingContext2D,
  doc: ThumbnailStudioDocument,
  items: TextItem[],
  indices: number[],
): TextItem[] {
  let next = [...items]
  const available = STUDIO_CANVAS_H - TOP_MARGIN - BOTTOM_MARGIN
  let { minTop, maxBottom } = stackVerticalBounds(ctx, next, indices)
  let stackH = maxBottom - minTop

  if (stackH <= available + 2) return next

  const scale = available / stackH
  if (scale >= 0.98) return next

  next = next.map((item, i) => {
    if (!indices.includes(i) || !item.text.trim()) return item
    const floor = catalogFontFloor(doc, i)
    const nextSize = Math.max(floor, Math.round(item.fontSize * scale))
    if (nextSize >= item.fontSize) return item
    const ratio = nextSize / Math.max(item.fontSize, 1)
    return {
      ...item,
      fontSize: nextSize,
      strokeWidth: Math.max(1, Math.round(item.strokeWidth * ratio)),
    }
  })

  const gapPx = stackGapPx(doc.templateId)
  next = pushApartOverlapping(ctx, next, indices, gapPx)
  next = fitStackInsideCanvas(ctx, next, indices)

  ;({ minTop, maxBottom } = stackVerticalBounds(ctx, next, indices))
  stackH = maxBottom - minTop
  if (stackH > available + 4) {
    const scale2 = available / stackH
    next = next.map((item, i) => {
      if (!indices.includes(i) || !item.text.trim()) return item
      const floor = catalogFontFloor(doc, i)
      const nextSize = Math.max(floor, Math.round(item.fontSize * scale2))
      if (nextSize >= item.fontSize) return item
      const ratio = nextSize / Math.max(item.fontSize, 1)
      return {
        ...item,
        fontSize: nextSize,
        strokeWidth: Math.max(1, Math.round(item.strokeWidth * ratio)),
      }
    })
  }

  return next
}

/** 편집 화면의 노란 안전선과 같은 여백 (가장자리 4%) */
const SAFE_X = STUDIO_CANVAS_W * 0.04
const SAFE_Y = STUDIO_CANVAS_H * 0.04
/** 유튜브가 재생시간을 덮어 그리는 오른쪽 아래 자리 */
const TIME_BADGE_LEFT = 1080
const TIME_BADGE_TOP = 610
/** 이보다 멀리 떨어진 문구는 일부러 띄운 것으로 보고 간격을 좁히지 않음 */
const SEPARATE_GROUP_GAP = 100

type TextRow = TextBox & { ids: number[]; fontSize: number; halfStroke: number }

/** 외곽선까지 실제로 보이는 글자 영역 (measureTextOuterBox 는 선택 여백을 더한 값) */
function visibleTextBox(ctx: CanvasRenderingContext2D, item: TextItem): TextBox {
  const box = measureTextOuterBox(ctx, item)
  const pad = TEXT_SELECTION_PAD + Math.ceil(item.strokeWidth * 0.45)
  return { left: box.left + pad, top: box.top + pad, right: box.right - pad, bottom: box.bottom - pad }
}

/** 옆으로 나란한 문구를 한 줄로 묶음 (위에서 아래 순서) */
function groupTextRows(items: TextItem[], boxes: Map<number, TextBox>): TextRow[] {
  const rows: TextRow[] = []
  for (const [i, box] of [...boxes].sort((a, b) => a[1].top - b[1].top)) {
    const { fontSize, strokeWidth } = items[i]
    const row = rows[rows.length - 1]
    const beside =
      row &&
      Math.min(row.bottom, box.bottom) - box.top > (box.bottom - box.top) / 2 &&
      (box.left >= row.right || box.right <= row.left)
    if (beside) {
      row.ids.push(i)
      row.left = Math.min(row.left, box.left)
      row.right = Math.max(row.right, box.right)
      row.bottom = Math.max(row.bottom, box.bottom)
      row.fontSize = Math.max(row.fontSize, fontSize)
      row.halfStroke = Math.max(row.halfStroke, strokeWidth / 2)
    } else {
      rows.push({ ...box, ids: [i], fontSize, halfStroke: strokeWidth / 2 })
    }
  }
  return rows
}

/** 배치가 끝난 문구의 줄 간격을 좁히고, 안전선 안·재생시간 자리 위로 옮김 (글자 크기는 그대로) */
export function keepTextInsideSafeArea(doc: ThumbnailStudioDocument): ThumbnailStudioDocument {
  const ctx = getMeasureContext()
  if (!ctx) return doc
  const frame = doc.exportFrame ? doc.exportFrame.width + 16 : 0
  const marginX = Math.max(SAFE_X, frame)
  const marginY = Math.max(SAFE_Y, frame)
  const maxRight = STUDIO_CANVAS_W - marginX
  const textLayers = [...doc.textLayers]

  const boxes = new Map<number, TextBox>()
  for (const i of activeTextIndices(textLayers)) {
    const box = visibleTextBox(ctx, textLayers[i])
    const dx =
      box.right - box.left > maxRight - marginX
        ? (STUDIO_CANVAS_W - box.left - box.right) / 2
        : Math.max(0, marginX - box.left) - Math.max(0, box.right - maxRight)
    textLayers[i] = { ...textLayers[i], x: textLayers[i].x + dx }
    boxes.set(i, { ...box, left: box.left + dx, right: box.right + dx })
  }

  const rows = groupTextRows(textLayers, boxes)
  if (rows.length === 0) return doc
  const tops = rows.map((r) => r.top)
  const height = (n: number) => rows[n].bottom - rows[n].top
  /** n번째 줄과 그 아랫줄 사이 간격. 원래 더 붙어 있던 줄은 그대로 */
  const gaps = rows.slice(1).map((row, n) => {
    const now = row.top - rows[n].bottom
    if (now > SEPARATE_GROUP_GAP) return now
    // 굵은 외곽선끼리는 거의 맞닿게, 외곽선이 얇으면 글자 크기에 맞춰
    const letterGap = ((rows[n].fontSize + row.fontSize) / 2) * 0.26
    return Math.min(now, Math.max(4, letterGap - rows[n].halfStroke - row.halfStroke))
  })

  for (let start = 0, end = 0; start < rows.length; start = end + 1) {
    end = start
    while (end < gaps.length && rows[end + 1].top - rows[end].bottom <= SEPARATE_GROUP_GAP) end++
    let saved = 0
    for (let n = start; n < end; n++) saved += rows[n + 1].top - rows[n].bottom - gaps[n]
    // 가까운 쪽 가장자리에 붙어 있도록 줄어든 만큼을 나눔
    const above = Math.max(0, rows[start].top)
    const below = Math.max(0, STUDIO_CANVAS_H - rows[end].bottom)
    tops[start] += saved * (above / Math.max(1, above + below))
    for (let n = start + 1; n <= end; n++) tops[n] = tops[n - 1] + height(n - 1) + gaps[n - 1]
  }

  const minGap = (n: number) => Math.min(24, gaps[n])
  for (let n = rows.length - 1; n >= 0; n--) {
    const floor = rows[n].right > TIME_BADGE_LEFT ? TIME_BADGE_TOP : STUDIO_CANVAS_H - marginY
    const limit = n < rows.length - 1 ? Math.min(floor, tops[n + 1] - minGap(n)) : floor
    tops[n] = Math.min(tops[n], limit - height(n))
  }
  for (let n = 0; n < rows.length; n++) {
    const limit = n > 0 ? tops[n - 1] + height(n - 1) + minGap(n - 1) : marginY
    tops[n] = Math.max(tops[n], limit)
  }

  rows.forEach((row, n) => {
    for (const i of row.ids) textLayers[i] = { ...textLayers[i], y: textLayers[i].y + tops[n] - row.top }
  })
  return { ...doc, textLayers }
}

/**
 * 글자 크기는 최대한 유지하고, 겹치면 아래로 밀고 캔버스 밖이면 전체 이동.
 * 정말 공간이 부족할 때만 균일 축소.
 */
export function resolveTextLayersNoOverlap(doc: ThumbnailStudioDocument): ThumbnailStudioDocument {
  const ctx = getMeasureContext()
  let items = applySlotGeometryToLayers(doc, [...doc.textLayers], ctx)

  const gapPx = stackGapPx(doc.templateId)

  if (!ctx) {
    return { ...doc, textLayers: items }
  }

  const activeIdx = activeTextIndices(items)

  if (activeIdx.length >= 2) {
    items = pushApartOverlapping(ctx, items, activeIdx, gapPx)
    items = fitStackInsideCanvas(ctx, items, activeIdx)

    let order = sortByTop(ctx, items, activeIdx)
    let stillOverlap = false
    for (let j = 1; j < order.length; j++) {
      const prevBox = measureTextOuterBox(ctx, items[order[j - 1]])
      const curBox = measureTextOuterBox(ctx, items[order[j]])
      if (boxesOverlap(prevBox, curBox, gapPx - 2)) stillOverlap = true
    }

    const { maxBottom } = stackVerticalBounds(ctx, items, activeIdx)
    const overflowsCanvas = maxBottom > STUDIO_CANVAS_H - BOTTOM_MARGIN + 2

    if (stillOverlap || overflowsCanvas) {
      items = uniformScaleToFitHeight(ctx, doc, items, activeIdx)
    }
  } else if (activeIdx.length === 1) {
    items = fitStackInsideCanvas(ctx, items, activeIdx)
  }

  return { ...doc, textLayers: items }
}
