// 작은 사진을 사용자 컴퓨터에서 4배로 선명하게 함. 서버 비용 없음. 새로 그리는 것이 아니라 흐린 경계와 깨진 자국만 정리함.
// 모델: Real-ESRGAN realesr-general-x4v3 (BSD-3-Clause, Copyright (c) 2021 Xintao Wang). 처음 한 번만 받아 브라우저에 저장됨.
import * as ort from "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort.webgpu.min.mjs"

ort.env.wasm.wasmPaths = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/"
ort.env.wasm.numThreads = 1
ort.env.logLevel = "error"
const MODEL = "https://huggingface.co/jonathanst29/tinier-upscale-models/resolve/899dc1e4b22bbf1955c2f1739c085edc080cb366/realesr-general-x4v3.onnx"
/** 받은 파일이 시험한 것과 한 글자라도 다르면 쓰지 않음 */
const INTEGRITY = "sha256-kk661lMndzA1gtTOeBGEm4iGkjGjrnCT4PISACSd+NU="
const SCALE = 4
/** 한 번에 처리하는 조각의 최대 크기와 겹치는 폭 (조각 사이에 줄이 생기지 않게) */
const TILE = 512
const PAD = 12
/** 결과 높이: 1080×1920 화면에서 카메라가 20% 다가가도 늘어나지 않는 크기 */
const TALL = 2304
/** 그래픽 장치를 못 쓰면 1만 화소에 1초 넘게 걸림 → 이보다 큰 사진은 그대로 둠 (직접 누른 것은 기다리고 함) */
const SLOW_LIMIT = 300_000

let session
async function load() {
  const box = await caches.open("travel-sharpen").catch(() => null)
  let res = await box?.match(MODEL)
  if (!res) {
    res = await fetch(MODEL, { integrity: INTEGRITY })
    if (!res.ok) throw new Error(`도구를 받지 못했어요 (${res.status})`)
    await box?.put(MODEL, res.clone()).catch(() => {})
  }
  const file = new Uint8Array(await res.arrayBuffer())
  const gpu = await self.navigator.gpu?.requestAdapter().catch(() => null)
  if (gpu) {
    try {
      return { gpu: true, run: await ort.InferenceSession.create(file, { executionProviders: ["webgpu"] }) }
    } catch {
      // 오래된 그래픽 장치 → 아래 느린 방식
    }
  }
  return { gpu: false, run: await ort.InferenceSession.create(file, { executionProviders: ["wasm"] }) }
}

/** 전체를 TILE 이하로 똑같이 나눈 칸 [시작, 끝] */
const spans = (size) => {
  const n = Math.ceil(size / TILE)
  return Array.from({ length: n }, (_, i) => [Math.round((size * i) / n), Math.round((size * (i + 1)) / n)])
}

async function sharpen(bitmap, patient) {
  session ??= load()
  const { gpu, run } = await session.catch((e) => {
    session = undefined
    throw e
  })
  const { width, height } = bitmap
  if (!gpu && !patient && width * height > SLOW_LIMIT) return new Blob()
  const src = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true })
  src.drawImage(bitmap, 0, 0)
  const k = Math.min(SCALE, TALL / Math.min(height, (width * 16) / 9))
  const out = new OffscreenCanvas(Math.round(width * k), Math.round(height * k))
  const ctx = out.getContext("2d")
  ctx.imageSmoothingQuality = "high"
  for (const [y0, y1] of spans(height))
    for (const [x0, x1] of spans(width)) {
      const [x, y] = [Math.max(0, x0 - PAD), Math.max(0, y0 - PAD)]
      const [w, h] = [Math.min(width, x1 + PAD) - x, Math.min(height, y1 + PAD) - y]
      const rgba = src.getImageData(x, y, w, h).data
      const n = w * h
      const input = new Float32Array(n * 3)
      for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) input[c * n + i] = rgba[i * 4 + c] / 255
      const result = (await run.run({ [run.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, h, w]) }))[run.outputNames[0]]
      const rgb = await result.getData()
      const [W, H] = [w * SCALE, h * SCALE]
      const N = W * H
      const image = new ImageData(W, H)
      for (let i = 0; i < N; i++) {
        for (let c = 0; c < 3; c++) image.data[i * 4 + c] = rgb[c * N + i] * 255 + 0.5
        image.data[i * 4 + 3] = 255
      }
      result.dispose()
      const tile = new OffscreenCanvas(W, H)
      tile.getContext("2d").putImageData(image, 0, 0)
      // 겹치는 폭의 절반까지만 그려 조각 가장자리의 덜 정확한 부분은 버림
      const [l, t] = [x0 && PAD / 2, y0 && PAD / 2]
      const [r, b] = [x1 < width ? PAD / 2 : 0, y1 < height ? PAD / 2 : 0]
      const box = [x0 - l, y0 - t, x1 - x0 + l + r, y1 - y0 + t + b]
      ctx.drawImage(tile, (box[0] - x) * SCALE, (box[1] - y) * SCALE, box[2] * SCALE, box[3] * SCALE, box[0] * k, box[1] * k, box[2] * k, box[3] * k)
    }
  if (patient) {
    // 새로 그린 그림은 나뭇잎·벽의 결까지 뭉개지므로 원래 그림을 반 섞음 (윤곽은 또렷하게 남음. 12-31 비교)
    ctx.globalAlpha = 0.5
    ctx.drawImage(bitmap, 0, 0, out.width, out.height)
  }
  return out.convertToBlob({ type: "image/jpeg", quality: 0.93 })
}

// 한 장씩 차례로 (같은 모델을 동시에 돌리면 오류가 남)
let line = Promise.resolve()
self.onmessage = ({ data: { id, bitmap, patient } }) => {
  line = line.then(async () => {
    try {
      self.postMessage({ id, map: await sharpen(bitmap, patient) })
    } catch (e) {
      self.postMessage({ id, error: String(e?.message || e) })
    } finally {
      bitmap.close()
    }
  })
}
