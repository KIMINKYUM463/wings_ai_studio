import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import test from "node:test"
import { TRAVEL_BGM, travelBgmSrc } from "../../lib/travel-shorts/bgm.ts"
import { WINGS_SSUL_BGM } from "../../lib/wings-ssul-bgm.ts"
import { DEFAULT_TRAVEL_VOICE } from "../../lib/travel-shorts/types.ts"

test("배경음악: 파일이 모두 있고, 예전 프로젝트의 곡 번호는 예전 곡 그대로", () => {
  for (const t of TRAVEL_BGM) assert.ok(existsSync(`public${t.src}`), t.src)
  assert.equal(new Set(TRAVEL_BGM.map((t) => t.src)).size, WINGS_SSUL_BGM.length)
  assert.ok(TRAVEL_BGM.some((t) => t.id === DEFAULT_TRAVEL_VOICE.bgmId))
  assert.equal(travelBgmSrc("1"), "/shotform-factory-bgm/bgm1.mp3")
  assert.equal(travelBgmSrc("ssul-1"), "/wings-ssul-bgm/wings-bgm-1.mp3")
  assert.equal(travelBgmSrc(""), null)
})
