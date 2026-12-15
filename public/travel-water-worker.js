// 여행 숏폼 물결: AI 가 찍어 준 점에서 시작해 물 표면의 테두리를 사용자 컴퓨터에서 땀. 서버 비용 없음.
// 모델: SlimSAM (Apache-2.0). 처음 한 번만 받아 브라우저에 저장됨.
import { env, AutoProcessor, RawImage, SamModel } from "/travel-lib/transformers-2.17.2.min.js"

env.allowLocalModels = false
const ID = "Xenova/slimsam-77-uniform"
const OUT = 256
let loaded

self.onmessage = async ({ data: { id, bitmap, points } }) => {
  try {
    loaded ??= Promise.all([SamModel.from_pretrained(ID, { quantized: true }), AutoProcessor.from_pretrained(ID)])
    const [model, processor] = await loaded.catch((e) => {
      loaded = undefined
      throw e
    })
    const { width, height } = bitmap
    const ctx = new OffscreenCanvas(width, height).getContext("2d")
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    const image = new RawImage(ctx.getImageData(0, 0, width, height).data, width, height, 4).rgb()
    const k = Math.min(1, OUT / Math.max(width, height))
    const w = Math.round(width * k)
    const h = Math.round(height * k)
    const data = new Uint8Array(w * h)
    let seen
    for (const [x, y] of points) {
      const input = await processor(image, [[[x * width, y * height]]], [[1]])
      seen ??= await model.get_image_embeddings(input)
      const out = await model({ ...seen, input_points: input.input_points, input_labels: input.input_labels })
      const [masks] = await processor.post_process_masks(out.pred_masks, input.original_sizes, input.reshaped_input_sizes)
      const scores = Array.from(out.iou_scores.data)
      const top = Math.max(...scores)
      const size = width * height
      // 비슷하게 확실하면 가장 작은 것: 욕조 전체가 아니라 그 안의 물만
      const best = scores
        .map((score, i) => ({ score, part: masks.data.subarray(i * size, (i + 1) * size) }))
        .filter(({ score }) => score >= top - 0.06)
        .map(({ part }) => ({ part, area: part.reduce((a, v) => a + v, 0) }))
        .sort((a, b) => a.area - b.area)[0].part
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++)
          if (best[Math.min(height - 1, Math.floor((j + 0.5) / k)) * width + Math.min(width - 1, Math.floor((i + 0.5) / k))]) data[j * w + i] = 255
    }
    self.postMessage({ id, map: { w, h, data } }, [data.buffer])
  } catch (e) {
    self.postMessage({ id, error: String(e?.message || e) })
  }
}
