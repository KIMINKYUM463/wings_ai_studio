// 여행 숏폼 입체 카메라: 사진의 깊이(가까움·멂)를 사용자 컴퓨터에서 읽음. 서버 비용 없음.
// 모델: Depth Anything Small (Apache-2.0). 처음 한 번만 받아 브라우저에 저장됨.
import { env, pipeline, RawImage } from "/travel-lib/transformers-2.17.2.min.js"

env.allowLocalModels = false
const OUT = 384
let model

/** 앞 물건의 가장자리가 휘지 않게 가까운 쪽을 조금 넓힌 뒤, 계단이 지지 않게 다듬음 */
function tidy(src, w, h) {
  const pass = (from, r, pick) => {
    const out = new Float32Array(w * h)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let max = 0
        let sum = 0
        let n = 0
        for (let j = Math.max(0, y - r); j <= Math.min(h - 1, y + r); j++)
          for (let i = Math.max(0, x - r); i <= Math.min(w - 1, x + r); i++) {
            const v = from[j * w + i]
            if (v > max) max = v
            sum += v
            n++
          }
        out[y * w + x] = pick === "max" ? max : sum / n
      }
    return out
  }
  return Uint8Array.from(pass(pass(pass(src, 2, "max"), 1, "mean"), 1, "mean"), Math.round)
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
