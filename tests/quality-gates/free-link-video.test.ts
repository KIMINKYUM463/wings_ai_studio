import test from "node:test"
import assert from "node:assert/strict"
import { freeLinkVideo, readDouyinPage, readXhsPage } from "../../lib/free-link-video.ts"

const page = (name: string, state: string) => `<html><script>window.${name} = ${state}</script></html>`
const stream = (n: string) => `{"masterUrl":"http:\\u002F\\u002Fsns-v11.rednotecdn.com\\u002F${n}.mp4","backupUrls":["http://sns-bak.rednotecdn.com/${n}.mp4"]}`
const xhs = (h264: string) => page("__INITIAL_STATE__", `{"a":undefined,"noteData":{"data":{"noteData":{"title":"제목","user":{"nickName":"가게"},"imageList":[{"url":"http://img.rednotecdn.com/c.jpg"}],"video":{"media":{"stream":{"h265":[${stream("h265")}],"h264":[${h264}]}}}}}}}`)
const douyin = (extra = "") => page("_ROUTER_DATA", `{"loaderData":{"layout":null,"video_(id)/page":{"videoInfoRes":{"item_list":[{"desc":"설명","author":{"nickname":"나"},${extra}"video":{"cover":{"url_list":["https://p.douyinpic.com/c.jpg"]},"play_addr":{"url_list":["https://aweme.snssdk.com/aweme/v1/playwm/?video_id=1"]}}}]}}}}`)

test("샤오홍슈 공개 페이지: 제목·표지와 H.264 주소만 https 로 꺼낸다", () => {
  assert.deepEqual(readXhsPage(xhs(stream("h264"))), {
    title: "제목", author: "가게", cover: "https://img.rednotecdn.com/c.jpg",
    urls: ["https://sns-v11.rednotecdn.com/h264.mp4", "https://sns-bak.rednotecdn.com/h264.mp4"],
    referer: "https://www.xiaohongshu.com/",
  })
  assert.equal(readXhsPage(xhs("")), null)
  assert.equal(readXhsPage("<html>login</html>"), null)
})

test("더우인 공개 페이지: 워터마크 없는 주소, 사진 게시물은 뺀다", () => {
  assert.deepEqual(readDouyinPage(douyin())?.urls, ["https://aweme.snssdk.com/aweme/v1/play/?video_id=1"])
  assert.equal(readDouyinPage(douyin())?.title, "설명")
  assert.equal(readDouyinPage(douyin('"images":[{}],')), null)
  assert.equal(readDouyinPage("<html></html>"), null)
})

test("무료로 읽기: 같은 링크는 한 번만 열고, 영상이 안 열리면 null", async () => {
  const real = globalThis.fetch
  const asked: string[] = []
  let status = 206
  let slow = 0
  globalThis.fetch = (async (url: string) => {
    asked.push(new URL(String(url)).hostname)
    return String(url).includes("iesdouyin") ? new Response(douyin()) : new Response("ab", { status: slow-- > 0 ? 504 : status, headers: { "content-type": "video/mp4" } })
  }) as unknown as typeof fetch
  try {
    assert.equal((await freeLinkVideo("https://www.douyin.com/video/7300000000000000001"))?.title, "설명")
    await freeLinkVideo("https://www.iesdouyin.com/share/video/7300000000000000001/?x=1")
    assert.deepEqual(asked, ["www.iesdouyin.com", "aweme.snssdk.com"])
    slow = 1
    assert.ok(await freeLinkVideo("https://www.douyin.com/video/7300000000000000004")) // 한 번 늦어도 다시 연다
    status = 403
    assert.equal(await freeLinkVideo("https://www.douyin.com/video/7300000000000000002"), null)
    asked.length = 0
    assert.equal(await freeLinkVideo("https://www.tiktok.com/@a/video/7300000000000000003"), null)
    assert.equal(await freeLinkVideo("http://127.0.0.1/video/7300000000000000003"), null)
    assert.deepEqual(asked, [])
  } finally {
    globalThis.fetch = real
  }
})
