import assert from "node:assert/strict"
import test from "node:test"
import { applyCta, currentCta } from "../../lib/travel-shorts/cta.ts"
import type { TravelProject } from "../../lib/travel-shorts/types.ts"

const project = {
  voice: { voiceId: "gemini-Kore" },
  selectedVariant: 0,
  variants: [{ scenes: [{ photoId: "a", line: "첫 문장" }, { photoId: "b", line: "저장해 둘 만한 노을이에요." }] }],
  publish: { caption: "💙 훅\n\n📌 숙소 정보가 궁금하신 분들은 아무 댓글이나\n⚠️팔로우를 하셔야", commentKeyword: "온천" },
} as unknown as TravelProject
const last = (p: TravelProject) => p.variants[0]!.scenes.at(-1)!.line

test("고른 말이 마지막 대사와 게시글에 들어가고, 바꾸면 앞의 말은 남지 않는다", () => {
  const comment = applyCta(project, { kind: "comment", spoken: true })
  assert.equal(last(comment), "저장해 둘 만한 노을이에요.\n댓글에 '온천' 남겨주시면 숙소정보 보내드릴게요")
  const profile = applyCta(comment, { kind: "profile", spoken: true })
  assert.equal(last(profile), "저장해 둘 만한 노을이에요.\n숙소 정보는 프로필 링크에서 확인하세요")
  assert.doesNotMatch(profile.publish!.caption, /댓글|팔로우/)
  assert.match(profile.publish!.caption, /프로필 링크/)
  const none = applyCta(profile, { kind: "none", spoken: true })
  assert.equal(last(none), "저장해 둘 만한 노을이에요.")
  assert.equal(none.publish!.caption, "💙 훅")
  assert.equal(none.ending, "")
})

test("키워드와 문구를 고치면 대사도 같이 바뀌고, 다시 골라도 고친 문구를 지킨다", () => {
  const cta = { kind: "comment", spoken: true } as const
  const edited = applyCta(applyCta(project, cta), cta, { ending: "'??' 댓글 주세요", keyword: "풀" })
  assert.equal(last(edited), "저장해 둘 만한 노을이에요.\n'풀' 댓글 주세요")
  assert.equal(applyCta(edited, cta).ending, "'??' 댓글 주세요")
  assert.equal(last(applyCta(edited, { ...cta, spoken: false })), "저장해 둘 만한 노을이에요.")
})

test("배경음만 영상은 짧은 자막을 쓰고, AI 가 넣은 댓글 줄을 바꿔 넣는다", () => {
  const bgm = { ...project, voice: { voiceId: "none" }, variants: [{ scenes: [{ photoId: "a", line: "노을 풀\n댓글 남기면 DM 드려요" }] }] } as unknown as TravelProject
  assert.equal(currentCta(bgm).kind, "comment")
  assert.equal(last(applyCta(bgm, { kind: "profile", spoken: true })), "노을 풀\n프로필 링크에 있어요")
})
