import assert from "node:assert/strict"
import test from "node:test"
import { getTravelLang, lineJoiner, localPrice, parseLocalized } from "../../lib/travel-shorts/langs.ts"
import { splitCaption } from "../../lib/travel-shorts/types.ts"
import { voiceGroups } from "../../lib/travel-shorts/voice-groups.ts"

test("자막: 긴 줄은 한 줄 10자 안팎으로 잘려 글자가 작아지지 않음", () => {
  for (const line of ["따뜻하게 몸 녹이기 딱 좋거든요.", "무제한으로 즐기는 야외 온천이 있어요.", "초겨울 바다 보며 푹 쉬러 가보세요.", "안내는 친절하고 사우나까지 있어 편안하고"]) {
    const rows = splitCaption(line).flatMap((c) => c.split("\n"))
    assert.ok(rows.length >= 2 && rows.every((r) => r.replace(/\s/g, "").length <= 12), JSON.stringify(rows))
  }
})

test("외국어 자막: 단어 중간은 안 끊고 글자는 그대로", () => {
  const en = "It looks like a tropical resort, but this is actually Korea."
  const parts = splitCaption(en).flatMap((c) => c.split("\n"))
  assert.equal(parts.join(" "), en)
  assert.ok(parts.every((p) => p.length <= 22), JSON.stringify(parts))
  const ja = "東南アジアの高級リゾートみたいだけど、ここは韓国なんです。"
  const jp = splitCaption(ja).flatMap((c) => c.split("\n"))
  assert.equal(jp.join(""), ja)
  assert.ok(jp.every((p) => p.length <= 14 && !/^[、。]/.test(p)), JSON.stringify(jp))
  assert.deepEqual([lineJoiner(ja), lineJoiner(en), lineJoiner("바다 앞")], ["", " ", " "])
  assert.equal(voiceGroups([{ line: "ここは韓国です。" }, { line: "海が見えます" }]).length, 2)
})

test("외국어 버전: 가격은 금액 그대로, 줄 수가 다르거나 한글이 남으면 거절", () => {
  const ja = getTravelLang("ja")!
  assert.equal(localPrice("1박 134,000원~", ja), "1泊 ₩134,000〜")
  assert.equal(localPrice("특가 문의", ja), "")
  const ok = { headline: ["A", "B"], lines: ["One.", "Two."], region: "Korea", titles: ["t"], caption: "c", hashtags: ["#k orea"], keyword: "" }
  assert.equal(parseLocalized({ ...ok, hashtags: ["a", "b", "c", "d", "e", "f", "g"] }, 2)?.hashtags.length, 5)
  assert.deepEqual([parseLocalized(ok, 2)?.hashtags, parseLocalized(ok, 2)?.keyword], [["korea"], "LINK"])
  assert.equal(parseLocalized(ok, 3), null)
  assert.equal(parseLocalized({ ...ok, lines: ["One.", "바다"] }, 2), null)
})

test("베트남어 답에 성조 부호가 빠지면 다시 시킴", () => {
  const plain = { lines: ["Khach san moi.", "Bien xanh bao la."] }
  const marked = { lines: ["Khách sạn mới.", "Biển xanh bao la."] }
  assert.equal(parseLocalized(plain, 2, "vi"), null)
  assert.ok(parseLocalized(marked, 2, "vi"))
  assert.ok(parseLocalized(plain, 2, "id"))
})
