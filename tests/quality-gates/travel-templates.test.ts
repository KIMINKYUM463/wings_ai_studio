import assert from "node:assert/strict"
import test from "node:test"
import { TRAVEL_TEMPLATES, applyTemplate, currentTemplate, templateOf } from "../../lib/travel-shorts/templates.ts"
import { DEFAULT_TRAVEL_STYLE, readCaptionStyle } from "../../lib/travel-shorts/types.ts"

test("템플릿: 씌우면 그 템플릿으로 보이고, 채널 이름·썸네일은 지켜짐", () => {
  const mine = { ...DEFAULT_TRAVEL_STYLE, handle: "@me", cover: "hot" as const, captionScale: 1.3, band: "white" as const }
  for (const t of TRAVEL_TEMPLATES) {
    const s = applyTemplate(mine, t)
    assert.equal(currentTemplate(s)?.id, t.id)
    assert.equal(templateOf({ ...s, font: "konkon", accent: "#123456", captionScale: 1.2 })?.id, t.id)
    assert.equal(s.handle, "@me")
    assert.equal(s.cover, "hot")
  }
  assert.equal(currentTemplate(mine), undefined)
})

test("템플릿 화면 틀은 서버 렌더 검증을 통과하고, 모르는 틀은 버려짐", () => {
  for (const t of TRAVEL_TEMPLATES) assert.equal(readCaptionStyle(applyTemplate(DEFAULT_TRAVEL_STYLE, t)).frame, t.style.frame)
  assert.equal(readCaptionStyle({ frame: "toString" }).frame, undefined)
  assert.equal(new Set(TRAVEL_TEMPLATES.map((t) => t.id)).size, TRAVEL_TEMPLATES.length)
})
