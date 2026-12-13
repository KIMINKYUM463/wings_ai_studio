import test from "node:test"
import assert from "node:assert/strict"
import { applyPicks, applyTravelPicks, parseLineFixes, parseShotPicks, shotMatchInputs, SHOT_MATCH_PROMPT } from "../../lib/travel-shorts/may/shot-match.ts"
import { detectSilences, joinRanges, keepRanges, parseSilences, speechWindow } from "../../lib/travel-shorts/may/audio-trim.ts"
import { buildSeasonPrompt, isIndoorLabel, resolveSeason } from "../../lib/travel-shorts/may/season-prompts.ts"
import { detectPromptType, travelVideoPrompt } from "../../lib/travel-shorts/may/video-prompts.ts"
import { parsePhotoPrompts, photoPromptLines, reelPhotos } from "../../lib/travel-shorts/may/photo-prompts.ts"
import type { TravelScene } from "../../lib/travel-shorts/types.ts"

// --- maystudio tests/shot-match.test.ts 그대로 ---
const scene = (id: string, assetId: string, extra: string[]) => ({ id, assetId, extraAssetIds: extra })

test("shot-match(원본): AI 사진을 쓰고 컷 수 유지, 잘못된 번호는 버림", () => {
  const ids = ["bath", "room", "outside", "night"]
  const scenes = [scene("hook", "room", []), scene("proof", "room", ["outside"]), scene("closing", "night", ["room"])]
  const out = applyPicks(scenes, { hook: [0, 1], proof: [2, 2, 9], closing: [] }, ids)
  assert.deepEqual([out[0]!.assetId, out[0]!.extraAssetIds], ["room", []])
  assert.deepEqual([out[1]!.assetId, out[1]!.extraAssetIds], ["outside", ["room"]])
  assert.deepEqual([out[2]!.assetId, out[2]!.extraAssetIds], ["night", ["room"]])
})

// --- 우리 장면(1장면 1사진) 적용 ---
const ts = (photoId: string, line = "줄"): TravelScene => ({ photoId, line, motion: "push-in" })

test("shot-match(우리): 첫 사진(커버) 고정, 사진 중복·연속 없이, 답 없으면 원래 사진", () => {
  const ids = ["bath", "room", "outside", "night"]
  const scenes = [ts("room"), ts("bath"), ts("outside"), ts("night")]
  // 2번 장면은 커버와 같은 사진(1)을 골랐고, 3번은 없는 번호, 4번은 답 없음
  const out = applyTravelPicks(scenes, { "1": [0], "2": [1], "3": [9], "4": [] }, ids).map((s) => s.photoId)
  assert.deepEqual(out, ["room", "bath", "outside", "night"])
  assert.equal(new Set(out).size, 4)
})

test("shot-match(우리): freeCover 면 AI가 첫 사진도 고르고, 밀려난 사진은 빈 자리로", () => {
  const ids = ["bath", "room", "outside"]
  const out = applyTravelPicks([ts("bath"), ts("room"), ts("outside")], { "1": [1], "2": [0], "3": [0] }, ids, true)
  assert.deepEqual(out.map((s) => s.photoId), ["room", "bath", "outside"])
  assert.equal(out[0]!.motion, "push-in", "motion 은 건드리지 않음")
})

test("shot-match: 프롬프트·답 파싱", () => {
  const { lines, names, photoIds } = shotMatchInputs([ts("a", "노천탕\n김 모락"), ts("b")], [
    { id: "a", note: "노천탕", role: "water" },
    { id: "b", role: "room" },
  ])
  assert.equal(lines, '- id "1" (cuts 1): 노천탕 김 모락\n- id "2" (cuts 1): 줄')
  assert.equal(names, "0=노천탕, 1=room")
  assert.deepEqual(photoIds, ["a", "b"])
  assert.match(SHOT_MATCH_PROMPT(lines, names, 0), /The first line's first photo is fixed: photo 0/)
  assert.match(SHOT_MATCH_PROMPT(lines, names, -1), /pick the photo that best SHOWS/)
  assert.deepEqual(parseShotPicks({ scenes: { "1": [0, -1, 1.5, "2"], "2": "x" } }), { "1": [0] })
  assert.deepEqual(parseShotPicks(null), {})
})

test("shot-match(우리): 사진과 안 맞는 문장만 고치고, 빈 글·없는 장면·너무 긴 글은 버림", () => {
  const lines = ["수영장에서", "피트니스까지 챙기면", "쉬기 좋아요"]
  const fixes = { "2": " 넓은  로비부터\n시원해서 ", "1": "", "9": "없는 장면", "3": "가".repeat(40) }
  assert.deepEqual(parseLineFixes({ fixes }, lines), { "2": "넓은 로비부터 시원해서" })
  assert.deepEqual(parseLineFixes({ scenes: {} }, lines), {})
})

// --- maystudio tests/season-and-trim.test.ts 의 무음 자르기 그대로 ---
const log = "[silencedetect] silence_start: 0\n[silencedetect] silence_end: 0.443197 | silence_duration: 0.44\n[silencedetect] silence_start: 2.646825\n"

test("trim(원본): 끝에 열린 무음은 길이까지", () => {
  assert.deepEqual(parseSilences(log, 2.772721), [
    { start: 0, end: 0.443197 },
    { start: 2.646825, end: 2.772721 },
  ])
})

test("trim(원본): 말 앞뒤 여유 0.05초, 안쪽 쉼은 남김", () => {
  const silences = [...parseSilences(log, 2.772721), { start: 1.2, end: 1.5 }]
  const w = speechWindow(silences, 2.772721)!
  assert.ok(Math.abs(w.start - 0.393) < 5e-4)
  assert.ok(Math.abs(w.end - 2.697) < 5e-4)
})

test("trim(원본): 앞뒤 무음 없거나 전부 무음이면 그대로", () => {
  assert.equal(speechWindow([], 2), null)
  assert.equal(speechWindow([{ start: 0, end: 2 }], 2), null)
})

// --- 브라우저용 Float32Array 판정 ---
const RATE = 1000
/** 구간별 [초, 소리?] 로 합성한 신호 (소리 = 0.5 진폭 사각파) */
function signal(parts: Array<[number, boolean]>): Float32Array {
  const out: number[] = []
  for (const [sec, loud] of parts) for (let i = 0; i < Math.round(sec * RATE); i += 1) out.push(loud ? (i % 2 ? 0.5 : -0.5) : 0.001)
  return Float32Array.from(out)
}

test("trim(브라우저): 앞 0.44초·뒤 0.13초 무음을 잘라 여유 0.05초만, 짧은 쉼은 남김", () => {
  const s = signal([[0.44, false], [1, true], [0.05, false], [1, true], [0.13, false]])
  const silences = detectSilences(s, RATE)
  assert.equal(silences.length, 2, "0.05초 쉼은 무음으로 안 봄 (d=0.08)")
  const ranges = keepRanges(silences, s.length / RATE)!
  assert.equal(ranges.length, 1)
  assert.ok(Math.abs(ranges[0]!.start - 0.39) < 1e-9)
  assert.ok(Math.abs(ranges[0]!.end - 2.54) < 1e-9)
  assert.equal(joinRanges(s, RATE, ranges).length, 2150)
})

test("trim(브라우저): 문장 안 0.6초 쉼은 0.12초로 줄이고 이음매는 0에서 시작", () => {
  const s = signal([[0.3, false], [1, true], [0.6, false], [1, true], [0.3, false]])
  const ranges = keepRanges(detectSilences(s, RATE), s.length / RATE)!
  assert.equal(ranges.length, 2)
  const out = joinRanges(s, RATE, ranges)
  const kept = ranges.reduce((n, r) => n + r.end - r.start, 0)
  assert.ok(Math.abs(out.length / RATE - kept) < 0.003)
  assert.ok(Math.abs(kept - (2 + 0.12 + 0.1)) < 1e-9, "말 2초 + 쉼 0.12 + 앞뒤 여유 0.05×2")
  assert.equal(out[0], 0)
  assert.equal(keepRanges(detectSilences(s, RATE), s.length / RATE, false)!.length, 1, "쉼 줄이기 끄면 앞뒤만")
})

test("trim(브라우저): 무음 없는 클립·전부 무음 클립은 그대로", () => {
  assert.equal(keepRanges(detectSilences(signal([[1, true]]), RATE), 1), null)
  assert.equal(keepRanges(detectSilences(signal([[1, false]]), RATE), 1), null)
})

// --- 계절 프롬프트 (원본 테스트 일부) ---
test("season(원본): auto 는 한국 월, 실내엔 눈 안 내림", () => {
  assert.equal(resolveSeason("auto", new Date(2026, 10, 21)), "autumn")
  assert.equal(resolveSeason("auto", new Date(2026, 0, 5)), "winter")
  assert.equal(resolveSeason("winter", new Date(2026, 6, 1)), "winter")
  const p = buildSeasonPrompt("autumn", "뜨끈한 온돌방에 누워서 가는 기차")
  assert.ok(p.includes("9:16") && p.includes("Keep the place exactly the same") && p.includes("Do not write any words"))
  assert.ok(!p.includes("뜨끈한 온돌방"))
  const room = buildSeasonPrompt("winter", "", { label: "객실 침실" })
  assert.ok(room.includes("INDOORS") && !room.includes("falling snowflakes are fine"))
  for (const l of ["객실", "욕실", "로비", "실내수영장", "디럭스 트윈"]) assert.equal(isIndoorLabel(l), true)
  for (const l of ["노천탕", "외관", "테라스 객실", "야외수영장", "전경", ""]) assert.equal(isIndoorLabel(l), false)
})

// --- 영상 프롬프트 ---
test("video: note 가 역할보다 먼저, AI 움직임 줄이 있으면 가드 붙임", () => {
  assert.equal(detectPromptType("히노끼 욕조", "room"), "hotspring")
  assert.equal(detectPromptType("", "water"), "pool")
  assert.equal(detectPromptType("", "unique"), "still")
  const fixed = travelVideoPrompt({ role: "room", note: "침실" })
  assert.ok(fixed.startsWith("Almost static camera") && fixed.includes("No people appear.") && fixed.includes("Rigid structures never bend"))
  const ai = travelVideoPrompt({ role: "water", motionPrompt: " Slow pan  across the pool. " }, true, "Slower.")
  assert.ok(ai.startsWith("Slow pan across the pool. One continuous shot"))
  assert.ok(ai.includes("never a foreigner") && ai.endsWith("Fix from review: Slower."))
})

test("photo-prompts: 줄 목록과 답 파싱", () => {
  const used = [{ photo: { id: "a", note: "노천탕", role: "water" as const }, line: "김 모락" }, { photo: { id: "b", role: "room" as const }, line: "침대" }]
  assert.deepEqual(reelPhotos([ts("a", "김\n모락"), ts("a"), ts("x")], [{ id: "a" }]), [{ photo: { id: "a" }, line: "김 모락" }])
  assert.equal(photoPromptLines(used), "- index 0 (노천탕): 김 모락\n- index 1 (room): 침대")
  const m = parsePhotoPrompts({ prompts: [{ index: 0, prompt: "Locked-off, steam rises." }, { index: 1, prompt: "x" }, { index: 5, prompt: "too far away" }] }, used)
  assert.deepEqual([...m], [["a", "Locked-off, steam rises."]])
})
