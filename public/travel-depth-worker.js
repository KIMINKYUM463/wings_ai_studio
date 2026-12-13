// 여행 숏폼 입체 카메라: 사진의 깊이(가까움·멂)를 사용자 컴퓨터에서 읽음. 서버 비용 없음.
// 모델: Depth Anything Small (Apache-2.0). 처음 한 번만 받아 브라우저에 저장됨.
import { env, pipeline, RawImage } from "/travel-lib/transformers-2.17.2.min.js"

env.allowLocalModels = false
const OUT = 192
let model

/**
 * 사진 전체의 큰 기울기(평면)에 물건별 차이를 조금만 더함.
 * 읽은 깊이를 그대로 쓰면 얇은 창틀과 그 너머 바다의 깊이가 갈려 창틀이 구불구불해짐. 평면은 직선을 곧게 둠
 */
const OBJECTS = 0.2
const BLUR = 3
function tidy(src, w, h) {
  const blur = (from) => {
    const out = new Float32Array(w * h)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let sum = 0
        let n = 0
        for (let j = Math.max(0, y - BLUR); j <= Math.min(h - 1, y + BLUR); j++)
          for (let i = Math.max(0, x - BLUR); i <= Math.min(w - 1, x + BLUR); i++) {
            sum += from[j * w + i]
            n++
          }
        out[y * w + x] = sum / n
      }
    return out
  }
  const soft = blur(blur(blur(src)))
  let mean = 0
  let sx = 0
  let sy = 0
  let xx = 0
  let yy = 0
  soft.forEach((v, i) => {
    const x = (i % w) - (w - 1) / 2
    const y = Math.floor(i / w) - (h - 1) / 2
    mean += v / (w * h)
    sx += v * x
    sy += v * y
    xx += x * x
    yy += y * y
  })
  return Uint8Array.from(soft, (v, i) => {
    const plane = mean + (sx / xx) * ((i % w) - (w - 1) / 2) + (sy / yy) * (Math.floor(i / w) - (h - 1) / 2)
    return Math.round(Math.min(255, Math.max(0, plane + OBJECTS * (v - plane))))
  })
}

self.onmessage = async ({ data: { id, bitmap } }) => {
  try {
    model ??= pipeline("depth-estimation", "Xenova/depth-anything-small-hf", { quantized: true })
    const run = await model.catch((e) => {
      model = undefined
      throw e
    })
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = canvas.getContext("2d")
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    const { width, height } = canvas
    const { depth } = await run(new RawImage(ctx.getImageData(0, 0, width, height).data, width, height, 4).rgb())
    const k = Math.min(1, OUT / Math.max(width, height))
    const w = Math.round(width * k)
    const h = Math.round(height * k)
    const small = new Float32Array(w * h)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) small[y * w + x] = depth.data[Math.min(height - 1, Math.floor((y + 0.5) / k)) * width + Math.min(width - 1, Math.floor((x + 0.5) / k))]
    const data = tidy(small, w, h)
    self.postMessage({ id, depth: { w, h, data } }, [data.buffer])
  } catch (e) {
    self.postMessage({ id, error: String(e?.message || e) })
  }
}
