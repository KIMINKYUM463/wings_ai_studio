// maystudio 8cb9f02 tests/reels.test.ts 를 node:test 로 옮김 (+ 단계·TikHub 변환·숙소 집계)
import test from "node:test"
import assert from "node:assert/strict"
import {
  computeHot,
  emptyReelStore,
  hotTier,
  mediaFromTikhub,
  mergeMedia,
  parseAccounts,
  pruneReels,
  reelCode,
  stayMatcher,
  staysFromMapRows,
  tikhubItems,
} from "../../lib/travel-shorts/reels.ts"

const H = 3_600_000
const T0 = Date.parse("2026-11-19T00:00:00Z")
const media = (id: string, postedAt: number, views: number, comments = 0, extra = {}) => ({
  id,
  permalink: `https://www.instagram.com/reel/${id}code/`,
  timestamp: new Date(postedAt).toISOString(),
  media_product_type: "REELS",
  view_count: views,
  like_count: 10,
  comments_count: comments,
  caption: "캡션",
  ...extra,
})

test("릴스 코드와 계정 이름을 어떤 모양이든 읽는다", () => {
  assert.equal(reelCode("https://www.instagram.com/reel/DfMc-B9T5t2/"), "DfMc-B9T5t2")
  assert.equal(reelCode("https://www.instagram.com/someone/reel/ABC_1/"), "ABC_1")
  assert.deepEqual(parseAccounts("@Trip.A\nhttps://www.instagram.com/trip_b/?hl=ko, trip_b  bad!name"), ["trip.a", "trip_b"])
})

test("조회수 있는 릴스만 남기고 기록은 60개까지, 14일 지나면 지운다", () => {
  const store = emptyReelStore()
  const added = mergeMedia(
    store,
    "a",
    [media("r1", T0, 100), { ...media("p1", T0, 5), media_product_type: "FEED" }, { ...media("r2", T0, 0), view_count: undefined }],
    T0 + H,
  )
  assert.equal(added, 1)
  for (let i = 0; i < 80; i++) mergeMedia(store, "a", [media("r1", T0, 100 + i)], T0 + (i + 2) * H)
  assert.equal(store.reels.r1.snaps.length, 60)
  pruneReels(store, T0 + 15 * 24 * H)
  assert.equal(store.reels.r1, undefined)
})

test("24시간 안에 조회 10만 또는 댓글 1,000이면 떡상, 계정 평소(중앙값) 대비 배수도 낸다", () => {
  const store = emptyReelStore()
  const now = T0 + 30 * H
  mergeMedia(store, "a", [media("old", T0, 50_000)], T0 + 6 * H)
  mergeMedia(store, "a", [media("old", T0, 180_000)], now)
  mergeMedia(store, "a", [media("young", now - 5 * H, 20_000, 900)], now)
  mergeMedia(store, "a", [media("stale", now - 100 * H, 1_000_000)], now)
  store.lastRun = now
  store.runs = 2
  const feed = computeHot(store, now, (cap) => (cap.includes("캡션") ? "숙소A" : ""))
  assert.deepEqual(feed.items.map((i) => i.c), ["oldcode", "youngcode"])
  const old = feed.items.find((i) => i.c === "oldcode")!
  assert.equal(old.d24, 130_000)
  assert.equal(old.boom, 1)
  assert.equal(old.dp, 130_000)
  assert.equal(old.h, "숙소A")
  const young = feed.items.find((i) => i.c === "youngcode")!
  assert.equal(young.d24, 20_000)
  assert.equal(young.boom, 0)
  assert.equal(young.ph, 4_000)
  assert.equal(old.x, 1)
  assert.match(feed.at, /^2026-11-20 15:00$/)
  assert.equal(feed.snaps, 2)
  assert.equal(hotTier(old), "boom")
  assert.equal(hotTier(young), "pop") // 댓글 900 ≥ 500
  assert.equal(hotTier({ boom: 0, v: 30_000, cm: 0 }), "wait")
  assert.equal(hotTier({ boom: 0, v: 29_999, cm: 299 }), "")
})

test("캡션에 지도 숙소 이름이 있으면 그 숙소로 잇는다", () => {
  const stayOf = stayMatcher(["서해금빛열차 온돌 기차여행", "이제"])
  assert.equal(stayOf("요즘 서해금빛열차 온돌기차여행 진짜 좋아요"), "서해금빛열차 온돌 기차여행")
  assert.equal(stayOf("이제 겨울이에요"), "") // 4자 미만 이름은 잇지 않는다
})

test("TikHub 인스타 릴스 응답을 같은 모양으로 바꾼다", () => {
  const res = { code: 200, data: { items: [{ media: { pk: "1", code: "AbC", taken_at: T0 / 1000, play_count: 1234, like_count: 5, comment_count: 6, caption: { text: "숙소 " } } }, { media: {} }] } }
  const items = tikhubItems(res).map(mediaFromTikhub).filter(Boolean)
  assert.equal(items.length, 1)
  const store = emptyReelStore()
  assert.equal(mergeMedia(store, "a", items as never, T0 + H), 1)
  assert.deepEqual(store.reels["1"].snaps[0], [T0 + H, 1234, 5, 6])
  assert.equal(store.reels["1"].code, "AbC")
})

test("지도 줄을 extract-stay-map.py 처럼 숙소 랭킹으로 묶는다", () => {
  const stays = staysFromMapRows([
    { n: "A", r: "강원 양양군", p: "강원", t: "호텔·리조트", ch: 3, v: [{ u: "u1", d: "2026-12-01", vw: 10, cm: 1, l: "x" }, { u: "u2", d: "2026-12-05", vw: 30, cm: 2, l: "y" }, { d: "2026-12-09", vw: 999 }] },
    { n: "B", v: [{ u: "u3", d: "2026-11-01", vw: 100, cm: null }] },
    { n: "C", v: [] },
  ])
  assert.deepEqual(stays.map((s) => s.name), ["B", "A"])
  const a = stays[1]
  assert.equal(a.reels, 2)
  assert.equal(a.views, 40)
  assert.equal(a.comments, 3)
  assert.equal(a.latest, "2026-12-05")
  assert.deepEqual(a.topReel, { url: "u2", views: 30, label: "y" })
})
