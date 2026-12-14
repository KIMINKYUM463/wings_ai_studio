import test from "node:test"
import assert from "node:assert/strict"
import { claimsVisit } from "../../lib/travel-shorts/may/script.ts"
import {
  SCRIPT_FRAMES,
  SCRIPT_FRAME_GUIDES,
  SCRIPT_FRAME_INFO,
  buildMayUserPrompt,
  cleanCoverText,
  defaultFrames,
  distributeScript,
  fillScenes,
  opensLikeFrame,
  pickKeyword,
  scriptChars,
  scriptRange,
  subtitleChunks,
} from "../../lib/travel-shorts/may/script.ts"
import { splitCaption } from "../../lib/travel-shorts/types.ts"

const SCRIPT =
  "일본 료칸 같은데 여기 우리나라예요. 방마다 노천탕이 있어서 남 눈치 안 보고 쉴 수 있거든요. 다다미방에 앉아서 창밖 산을 보면 멀리 온 것 같아요. 비행기 안 타고 이 기분 낼 수 있으니까 이번 기념일엔 여기 어때요?"

test("maystudio 대본: 훅은 첫 장면, 마무리는 마지막 장면", () => {
  const { lines } = distributeScript(SCRIPT, ["a", "b", "c", "d"])
  assert.match(lines.a!, /^일본 료칸/)
  assert.match(lines.d!, /기념일엔 여기 어때요\?$/)
})

test("사진이 많을수록 대본이 길어지고, 영상으로 만든 사진은 한 문장을 통째로", () => {
  assert.deepEqual(scriptRange(4), { min: 110, max: 125 })
  assert.deepEqual(scriptRange(10), { min: 215, max: 230 })
  const stay = { region: "", priceText: "", highlights: "온천", photoNotes: Array.from({ length: 10 }, (_, i) => `사진${i}`) }
  assert.match(buildMayUserPrompt({ ...stay, clipNotes: ["온천과 안개"] }), /215~230자[\s\S]*\[움직이는 장면\] 온천과 안개/)
  assert.doesNotMatch(buildMayUserPrompt(stay), /움직이는 장면/)
})

test("문장이 모자라면 자막 끊는 자리에서 나눠 장면을 모두 채움", () => {
  const { lines } = distributeScript(SCRIPT, ["0", "1", "2", "3", "4", "5", "6"])
  const filled = fillScenes(["0", "1", "2", "3", "4", "5", "6"].map((id) => lines[id] ?? ""), 7)
  assert.equal(filled.length, 7)
  assert.ok(filled.every(Boolean), JSON.stringify(filled))
  assert.equal(scriptChars(filled.join("")), scriptChars(SCRIPT))
  assert.match(filled[0]!, /^일본 료칸/)
  assert.match(filled[6]!, /어때요\?$/)
})

test("자막 끊기: '먹을 / 수', '딱 / 좋은' 은 안 끊음", () => {
  const chunks = subtitleChunks("바비큐까지 먹을 수 있어서 쉬기 딱 좋은 곳이에요", 9)
  assert.ok(!chunks.some((c) => /먹을$/.test(c)), JSON.stringify(chunks))
  assert.ok(!chunks.some((c) => /딱$/.test(c)), JSON.stringify(chunks))
  // 우리 자막 조각도 같은 규칙 (긴 줄만)
  assert.ok(!splitCaption("노천탕에서 몸 녹이고 바비큐까지 먹을 수 있어서 쉬기 딱 좋은 곳이에요").some((c) => /(먹을|딱)$/.test(c)))
})

test("댓글 키워드는 대본 핵심 소구점에서 2자", () => {
  assert.equal(pickKeyword(SCRIPT), "료칸")
  assert.equal(pickKeyword("조용한 방이에요."), "")
})

test("레퍼런스 대본이 있으면 규칙과 함께 들어가고, 없으면 빠짐", () => {
  const base = { region: "강원 평창", priceText: "", highlights: "노천탕\n조식 (유료)", photoNotes: ["노천탕", "객실"] }
  const withRef = buildMayUserPrompt({ ...base, refScript: "방 두 개 잡지 마세요" }, "auto", new Date(2026, 11, 13))
  assert.match(withRef, /\[레퍼런스 대본\]/)
  assert.match(withRef, /오늘 계절: 초겨울\(12월\)/)
  assert.match(withRef, /직접 다녀온 숙소: 아니오/)
  assert.doesNotMatch(buildMayUserPrompt(base, "E"), /레퍼런스 대본\]/)
})

test("가격은 가격을 말하는 유형을 고른 때만 대본에 알려 줌", () => {
  const stay = { region: "경북 청송", priceText: "1박 134,000원~", highlights: "노천탕", photoNotes: [] }
  for (const frame of ["auto", "E", "O"] as const) assert.match(buildMayUserPrompt(stay, frame), /판매가: \n/)
  assert.match(buildMayUserPrompt({ ...stay, refScript: "8만 원대 온천 숙소" }, "auto"), /판매가: \n/)
  assert.match(buildMayUserPrompt(stay, "A"), /판매가: 1박 13만 원대/)
})

test("썸네일 문구는 두 줄·짧게·흐린 말 없이", () => {
  assert.equal(cleanCoverText("침대 앞이\n바로 낚시터?!"), "침대 앞이\n바로 낚시터")
  assert.equal(cleanCoverText("완벽한 힐링\n숙소"), null)
})

test("「담그고 있으면」 같은 보조 용언 앞에서는 장면을 나누지 않음", () => {
  const { lines } = distributeScript("일본 온천 안 가도 돼요. 바다 보면서 히노끼탕에 몸 담그고 있으면 피로가 풀리거든요. 올겨울에 꼭 가 보세요.", ["a", "b", "c", "d"])
  assert.ok(!Object.values(lines).some((l) => /담그고$/.test(l)), JSON.stringify(lines))
})

test("장면을 더 나눌 때 구절 한가운데(몸 / 녹이기)보다 말이 이어지는 자리에서 자름", () => {
  const out = fillScenes(["정원 옆 온천에서 김 쐬며 몸 녹이기 딱 좋거든요.", "정원까지 딸려 있어 피로 풀기 딱 좋아요."], 4)
  assert.ok(!out.some((l) => /(몸|피로)$/.test(l)), JSON.stringify(out))
})

test("다녀온 척하는 말만 잡고, 권유하는 말은 놔둠", () => {
  for (const t of ["지난주에 다녀왔는데 좋아요", "직접 가 봤는데", "하루 묵었어요", "해외에 온 기분이더라고요", "저희는 여기서 온종일 놀았어요", "여기서 푹 쉬었거든요"])
    assert.ok(claimsVisit(t), t)
  for (const t of ["꼭 한번 가 보세요", "물놀이하기 딱 좋아요", "바다가 바로 앞이거든요", "저녁에는 조명이 켜져요", "여기서 하루 묵으면 어떨까요", "아이랑 쉬다 가기 좋아요"])
    assert.ok(!claimsVisit(t), t)
})

test("대본 유형: 유형마다 규칙이 대본 요청에 들어가고, 예시가 우리 규칙을 지킴", () => {
  const stay = { region: "", priceText: "1박 134,000원~", highlights: "노천탕", photoNotes: [] }
  for (const id of SCRIPT_FRAMES) {
    assert.ok(buildMayUserPrompt(stay, id).includes(SCRIPT_FRAME_INFO[id].rule), id)
    assert.equal(SCRIPT_FRAME_GUIDES[id].beats.length, 4, id)
  }
  // 12-14 에 더한 유형: 가격은 안 알려 주고, 예시 대본은 25초 안쪽·다녀온 척 없음
  for (const id of ["N", "M", "P", "T", "R", "H"] as const) {
    assert.match(buildMayUserPrompt(stay, id), /판매가: \n/)
    const sample = SCRIPT_FRAME_GUIDES[id].beats.map((b) => b.line).join(" ")
    assert.ok(scriptChars(sample) <= 125, `${id} ${scriptChars(sample)}자`)
    assert.ok(!claimsVisit(sample), id)
    assert.ok(opensLikeFrame(id, sample), id)
    assert.ok(opensLikeFrame(id, SCRIPT_FRAME_INFO[id].example), id)
    if (id !== "H") assert.ok(!opensLikeFrame(id, "서울에서 2시간이면 숲속 노천탕이 있어요. 나만 알고 싶은 곳이에요."), id)
  }
  for (const ref of [true, false]) assert.equal(new Set(defaultFrames(ref)).size, 3)
})
