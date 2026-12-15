/** 사진 속 물이 일렁이게: 물 자리만 물결만큼 어긋나게 읽음. 새로 그리는 것이 없어 없던 것이 생기지 않음 */

/** 물 자리 지도 (0 = 물 아님, 255 = 물). 물이 없는 사진은 w·h 가 0 */
export type TravelWater = { w: number; h: number; data: Uint8Array }

/** 사진에서 물이 보일 만한지 (물 자리를 찾아볼 사진만 고름) */
export const mayHaveWater = (p: { role: string; note?: string }) => p.role === "water" || /바다|오션|해변|호수|강변|계곡|수영|풀장|풀\b|온천|노천|스파|자쿠지|욕조|분수|워터/.test(p.note ?? "")

const spans = new WeakMap<Uint8Array, [number, number]>()
/** 물이 시작하고 끝나는 높이 0~1 (멀고 가까움을 나누는 기준) */
export function waterSpan({ w, h, data }: TravelWater): [number, number] {
  let span = spans.get(data)
  if (!span) {
    const first = data.findIndex((v) => v > 0)
    const last = data.findLastIndex((v) => v > 0)
    span = first < 0 ? [0, 1] : [Math.floor(first / w) / h, (Math.floor(last / w) + 1) / h]
    spans.set(data, span)
  }
  return span
}

/** AI 가 준 물 자리(0~255)를 안쪽으로만 흐리게: 물 밖(나무 테두리·난간)은 조금도 흔들리지 않게 */
export function softenInside(hard: ArrayLike<number>, w: number, h: number, r = 2): Uint8Array {
  const out = new Uint8Array(w * h)
  for (let y = 0; y < h; y += 1)
    for (let x = 0; x < w; x += 1) {
      if (hard[y * w + x]! < 128) continue
      let sum = 0
      for (let j = y - r; j <= y + r; j += 1)
        // 사진 끝은 물이 이어진 것으로 봄
        for (let i = x - r; i <= x + r; i += 1) sum += hard[Math.min(h - 1, Math.max(0, j)) * w + Math.min(w - 1, Math.max(0, i))]! >= 128 ? 1 : 0
      out[y * w + x] = Math.round(255 * Math.min(1, Math.max(0, (sum / (2 * r + 1) ** 2 - 0.6) / 0.4)))
    }
  return out
}

/**
 * 물결 [가로 어긋남, 세로 어긋남, 밝기]. 멀리 있는 물(위)은 잘고 약하게, 가까운 물(아래)은 크고 느리게.
 * 아래 WATER_GLSL 과 같은 식이어야 미리보기와 저장한 영상이 같음
 */
export function ripple(u: number, v: number, t: number, aspect: number, top: number, bottom: number, out: Float64Array) {
  const near = 0.2 + 0.8 * Math.min(1, Math.max(0, (v - top) / Math.max(0.01, bottom - top)))
  const d = Math.log(near) * 22
  const x = ((u - 0.5) * aspect) / near
  const a = Math.sin(d + x * 5 - t * 1.9 + 1.3 * Math.sin(x * 2.3 + t * 0.7))
  const b = Math.sin(d * 1.7 - x * 8 - t * 2.6)
  const c = Math.sin(d * 0.6 + x * 13 + t * 1.5)
  const slope = (a + 0.7 * b + 0.5 * c) / 2.2
  out[0] = ((b - c) * 0.0022 * near) / aspect
  out[1] = slope * 0.0062 * near
  out[2] = 1 + slope * 0.11
}

export const WATER_GLSL = `vec3 ripple(vec2 p,float t,float aspect,float top,float bottom){
float near=.2+.8*clamp((p.y-top)/max(.01,bottom-top),0.,1.);
float d=log(near)*22.;float x=(p.x-.5)*aspect/near;
float a=sin(d+x*5.-t*1.9+1.3*sin(x*2.3+t*.7));
float b=sin(d*1.7-x*8.-t*2.6);
float c=sin(d*.6+x*13.+t*1.5);
float s=(a+.7*b+.5*c)/2.2;
return vec3((b-c)*.0022*near/aspect,s*.0062*near,1.+s*.11);}`
