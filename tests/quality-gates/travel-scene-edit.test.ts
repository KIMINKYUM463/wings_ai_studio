import assert from "node:assert/strict"
import test from "node:test"
import { addScene, calmScenes, moveScene, patchScene, removeScene, restoreScenes, sortPhotosByScenes, PHOTO_ONLY, isAiClip, keepClips, ownClipPatch, patchTravelPhoto } from "../../lib/travel-shorts/scene-edit.ts"
import { onlyCaptionsChanged, travelScriptKey, withSceneSecs, type TravelScriptVariant } from "../../lib/travel-shorts/types.ts"

const v = {
  angle: "proof",
  headline: ["", ""],
  scenes: ["a", "b", "c"].map((photoId) => ({ photoId, line: `${photoId} 자막`, motion: "rise" })),
} as TravelScriptVariant
const ids = (x: TravelScriptVariant) => x.scenes.map((s) => s.photoId).join("")
const audio = { blob: new Blob(), durationSec: 6, sceneTimes: [[0, 2], [2, 4], [4, 6]] as Array<[number, number]>, scriptKey: travelScriptKey(v) }

test("장면 순서·빼기·넣기는 끝을 넘지 않고, 마지막 한 장은 안 빠진다", () => {
  assert.equal(ids(moveScene(v, 0, 1)), "bac")
  assert.equal(moveScene(v, 0, -1), v)
  assert.equal(moveScene(v, 2, 1), v)
  assert.equal(ids(removeScene(v, 1)), "ac")
  assert.equal(ids(removeScene(removeScene(removeScene(v, 0), 0), 0)), "c")
  assert.equal(ids(addScene(removeScene(v, 0), "a")), "bca")
  assert.equal(addScene(v, "a"), v)
})

test("되돌려도 그 사이 고친 자막은 남는다", () => {
  const now = patchScene(moveScene(v, 0, 1), 0, { line: "고친 자막" })
  const back = restoreScenes(now, v)
  assert.equal(ids(back), "abc")
  assert.equal(back.scenes[1]!.line, "고친 자막")
})

test("안 쓰는 사진은 뒤로 간다", () => {
  const photos = ["x", "a", "b", "c"].map((id) => ({ id }))
  assert.deepEqual(sortPhotosByScenes(photos, moveScene(v, 0, 1).scenes).map((p) => p.id), ["b", "a", "c", "x"])
})

test("장면 길이를 고르면 뒤 장면이 이어서 밀린다", () => {
  assert.deepEqual(withSceneSecs(audio.sceneTimes, patchScene(v, 1, { sec: 5 }).scenes), [[0, 2], [2, 7], [7, 9]])
})

test("자막 글만 고쳤을 때만 목소리를 그대로 쓸 수 있다", () => {
  assert.equal(onlyCaptionsChanged(audio, patchScene(v, 1, { line: "새 | b: 글" })), true)
  assert.equal(onlyCaptionsChanged(audio, moveScene(v, 0, 1)), false)
  assert.equal(onlyCaptionsChanged(audio, removeScene(v, 2)), false)
  assert.equal(onlyCaptionsChanged(audio, patchScene(v, 1, { sec: 3 })), false)
  assert.equal(onlyCaptionsChanged(null, v), false)
})

test("짧은 장면 합치기: 말과 전체 길이는 그대로, 같은 문장끼리, 한 장이 2.8초 이상", () => {
  const lines = ["통창 너머로", "바다가 보여요.", "사우나에서", "몸 녹이고", "수영도 해요."]
  const secs = [1, 1.5, 0.8, 1.6, 3]
  let t = 0
  const times = secs.map((s) => [t, (t += s)] as [number, number])
  const five = { ...v, scenes: lines.map((line, i) => ({ photoId: "abcde"[i]!, line, motion: "rise" })) } as TravelScriptVariant
  const calm = calmScenes(five, { blob: new Blob(), durationSec: t, sceneTimes: times, scriptKey: travelScriptKey(five) })
  assert.deepEqual(calm.variant.scenes.map((s) => s.line), ["통창 너머로 바다가 보여요.", "사우나에서 몸 녹이고 수영도 해요."])
  assert.equal(ids(calm.variant), "ae")
  assert.ok(calm.audio.sceneTimes.every(([a, b]) => b - a >= 2.5))
  // 영상으로 만든 사진(c)은 사라지지 않고 3초 넘게 보여 줌
  const withClip = calmScenes(five, { blob: new Blob(), durationSec: t, sceneTimes: times, scriptKey: "" }, new Set(["c"]))
  const at = withClip.variant.scenes.findIndex((s) => s.photoId === "c")
  assert.ok(at > 0 && withClip.audio.sceneTimes[at]![1] - withClip.audio.sceneTimes[at]![0] >= 3)
  assert.equal(calm.audio.sceneTimes.at(-1)![1], t)
  assert.equal(calm.audio.scriptKey, travelScriptKey(calm.variant))
  const fixed = { ...five, scenes: five.scenes.map((s) => ({ ...s, sec: 1 })) }
  assert.equal(calmScenes(fixed, { blob: new Blob(), durationSec: t, sceneTimes: times, scriptKey: "" }).variant.scenes.length, 5)
})

test("AI clip survives slow work that returns older photos", () => {
  const clip = new Blob(["v"])
  const ph = (id: string, extra = {}) => ({ id, blob: new Blob([]), role: "room" as const, ...extra })
  const kept = keepClips([ph("b", { note: "new" }), ph("a")], [ph("a", { video: clip, clipVersion: 1 }), ph("b")])
  assert.deepEqual(kept.map((p) => [p.id, p.note, p.video, p.clipVersion]), [["b", "new", undefined, undefined], ["a", undefined, clip, 1]])
  assert.deepEqual(kept.map(isAiClip), [false, true])
  assert.equal(isAiClip(ph("c", { video: clip })), false)
  const p = patchTravelPhoto({ photos: [ph("a")], sparePhotos: [ph("b")] } as never, "b", { video: clip })
  assert.deepEqual([p.photos[0]!.video, p.sparePhotos![0]!.video], [undefined, clip])
})

test("내 영상으로 바꾸기: 사진은 남아 되돌릴 수 있고, 처음부터 영상이던 자리는 첫 화면도 바뀜", () => {
  const [mine, poster, still] = [new Blob(["m"]), new Blob(["p"]), new Blob(["s"])]
  const base = { id: "a", role: "room", blob: still } as const
  const own = { ...base, ...ownClipPatch({ ...base, video: new Blob(["ai"]), clipVersion: 2 }, mine, poster) }
  assert.deepEqual([own.id, own.video, own.blob, own.ownClip, isAiClip(own)], ["a", mine, still, true, false])
  const back = { ...own, ...PHOTO_ONLY }
  assert.deepEqual([back.video, back.blob, back.ownClip], [undefined, still, undefined])
  const uploaded = { ...base, ...ownClipPatch({ ...base, video: new Blob(["v"]) }, mine, poster) }
  assert.deepEqual([uploaded.video, uploaded.blob, uploaded.ownClip], [mine, poster, undefined])
  assert.equal(keepClips([base], [own])[0]!.ownClip, true)
})
