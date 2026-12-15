/**
 * 입체 카메라: 사진의 깊이(가까움·멂)를 읽어, 가까운 것은 크게 먼 것은 작게 움직인다.
 * 사진을 새로 그리지 않으므로 없던 것이 생기지 않고 비용도 없다.
 * 어디를 옮길지는 여기서 한 번만 계산하고(warpGrid), 브라우저는 WebGL 로, 서버는 픽셀 계산으로 그린다.
 */

import { WATER_GLSL, ripple, waterSpan, type TravelWater } from "./water.ts"

/** 일렁일 물 자리와 시각(초) */
export type WarpWater = { mask: TravelWater; t: number }

/** 사진의 깊이 지도. 0 = 가장 멂, 255 = 가장 가까움 */
export type TravelDepth = { w: number; h: number; data: Uint8Array }

/** 화면을 나눈 칸 수 (칸마다 사진의 어디를 보여 줄지 정하고 그 사이는 이어 그림) */
export const GRID_W = 46
export const GRID_H = 80

export type DepthView = {
  /** 화면에 꽉 찼을 때 사진에서 보이는 크기와 왼쪽 위 (사진 크기를 1 로 본 값) */
  w: number
  h: number
  x: number
  y: number
  /** 카메라: 확대 배율과 가로·세로 이동 (화면 크기를 1 로 본 값) */
  zoom: number
  dx: number
  dy: number
}

/** 가장 먼 것은 카메라 움직임의 0.25배, 가장 가까운 것은 1.75배 */
const FAR = 0.25
const NEAR = 1.75
const STEPS = 10

function depthAt(d: TravelDepth, u: number, v: number): number {
  const x = Math.min(d.w - 1.001, Math.max(0, u * d.w - 0.5))
  const y = Math.min(d.h - 1.001, Math.max(0, v * d.h - 0.5))
  const i = Math.floor(y) * d.w + Math.floor(x)
  const fx = x % 1
  const fy = y % 1
  const top = d.data[i]! * (1 - fx) + d.data[i + 1]! * fx
  const bottom = d.data[i + d.w]! * (1 - fx) + d.data[i + d.w + 1]! * fx
  return (top * (1 - fy) + bottom * fy) / 255
}

/** 화면 칸의 꼭짓점마다 사진의 어느 자리(0~1)를 보여 줄지. 길이 = (GRID_W+1)*(GRID_H+1)*2 */
export function warpGrid(depth: TravelDepth, view: DepthView, out = new Float32Array((GRID_W + 1) * (GRID_H + 1) * 2)): Float32Array {
  // 깊이 단계마다 화면 자리 → 사진 자리 식이 정해져 있어 미리 계산해 둠 (u = u0 + uk * 화면 가로)
  const n = STEPS + 1
  const u0 = new Float64Array(n)
  const uk = new Float64Array(n)
  const v0 = new Float64Array(n)
  const vk = new Float64Array(n)
  for (let s = 0; s < n; s += 1) {
    const k = FAR + (NEAR - FAR) * (1 - s / STEPS)
    const zoom = 1 + (view.zoom - 1) * k
    uk[s] = view.w / zoom
    u0[s] = view.x + view.w * (0.5 - (0.5 + view.dx * k) / zoom)
    vk[s] = view.h / zoom
    v0[s] = view.y + view.h * (0.5 - (0.5 + view.dy * k) / zoom)
  }
  let o = 0
  for (let gy = 0; gy <= GRID_H; gy += 1) {
    const sy = gy / GRID_H
    for (let gx = 0; gx <= GRID_W; gx += 1) {
      const sx = gx / GRID_W
      // 가까운 쪽부터 훑어 처음 부딪히는 것이 화면에 보이는 것 (앞의 물건이 뒤를 가림)
      let u = 0
      let v = 0
      let prevGap = 0
      for (let s = 0; s < n; s += 1) {
        u = u0[s]! + uk[s]! * sx
        v = v0[s]! + vk[s]! * sy
        const gap = 1 - s / STEPS - depthAt(depth, u, v)
        if (gap <= 0) {
          if (s > 0) {
            // 앞 단계와 이 단계 사이의 정확한 자리
            const back = -gap / (prevGap - gap)
            u += (u0[s - 1]! + uk[s - 1]! * sx - u) * back
            v += (v0[s - 1]! + vk[s - 1]! * sy - v) * back
          }
          break
        }
        prevGap = gap
      }
      out[o] = Math.min(1, Math.max(0, u))
      out[o + 1] = Math.min(1, Math.max(0, v))
      o += 2
    }
  }
  return out
}

/** 서버용: 칸 사이를 이어 가며 픽셀마다 사진 색을 읽어 그림 (src·dst 는 RGBA) */
export function warpPixels(src: Uint8ClampedArray, sw: number, sh: number, grid: Float32Array, dst: Uint8ClampedArray, W: number, H: number, water?: WarpWater) {
  const wave = new Float64Array(3)
  const aspect = sw / sh
  const [top, bottom] = water ? waterSpan(water.mask) : [0, 1]
  const row = (GRID_W + 1) * 2
  for (let y = 0; y < H; y += 1) {
    const gy = ((y + 0.5) / H) * GRID_H
    const iy = Math.min(GRID_H - 1, Math.floor(gy))
    const fy = gy - iy
    for (let x = 0; x < W; x += 1) {
      const gx = ((x + 0.5) / W) * GRID_W
      const ix = gx | 0
      const fx = gx - ix
      const a = iy * row + ix * 2
      const b = a + row
      const w00 = (1 - fx) * (1 - fy)
      const w10 = fx * (1 - fy)
      const w01 = (1 - fx) * fy
      const w11 = fx * fy
      let u = grid[a]! * w00 + grid[a + 2]! * w10 + grid[b]! * w01 + grid[b + 2]! * w11
      let v = grid[a + 1]! * w00 + grid[a + 3]! * w10 + grid[b + 1]! * w01 + grid[b + 3]! * w11
      let light = 1
      if (water) {
        const { mask, t } = water
        const m = depthAt(mask, u, v)
        if (m > 0) {
          ripple(u, v, t, aspect, top, bottom, wave)
          u += wave[0]! * m
          v += wave[1]! * m
          light += (wave[2]! - 1) * m
        }
      }
      const px = Math.min(sw - 1.001, Math.max(0, u * sw - 0.5))
      const py = Math.min(sh - 1.001, Math.max(0, v * sh - 0.5))
      const x0 = px | 0
      const y0 = py | 0
      const tx = px - x0
      const ty = py - y0
      const p = (y0 * sw + x0) * 4
      const q = p + sw * 4
      const c00 = (1 - tx) * (1 - ty)
      const c10 = tx * (1 - ty)
      const c01 = (1 - tx) * ty
      const c11 = tx * ty
      const o = (y * W + x) * 4
      dst[o] = (src[p]! * c00 + src[p + 4]! * c10 + src[q]! * c01 + src[q + 4]! * c11) * light
      dst[o + 1] = (src[p + 1]! * c00 + src[p + 5]! * c10 + src[q + 1]! * c01 + src[q + 5]! * c11) * light
      dst[o + 2] = (src[p + 2]! * c00 + src[p + 6]! * c10 + src[q + 2]! * c01 + src[q + 6]! * c11) * light
      dst[o + 3] = 255
    }
  }
}

type Gl = { canvas: HTMLCanvasElement; gl: WebGL2RenderingContext; uv: WebGLBuffer; sea: WebGLUniformLocation | null; maskOf?: TravelWater; textures: Map<ImageBitmap, WebGLTexture> }
/** 그래픽 메모리에 올려 둘 사진 수 (3000px 사진 한 장이 약 32MB) */
const MAX_TEXTURES = 6
let shared: Gl | null | undefined

function compile(gl: WebGL2RenderingContext, type: number, code: string): WebGLShader {
  const s = gl.createShader(type)!
  gl.shaderSource(s, code)
  gl.compileShader(s)
  return s
}

function setupGl(): Gl | null {
  const canvas = document.createElement("canvas")
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, preserveDrawingBuffer: true })
  if (!gl) return null
  // 그래픽 장치가 초기화되면 다음 그리기 때 새로 만듦
  canvas.addEventListener("webglcontextlost", () => (shared = undefined))
  const program = gl.createProgram()!
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, "#version 300 es\nin vec2 pos;in vec2 uv;out vec2 t;void main(){t=uv;gl_Position=vec4(pos.x*2.-1.,1.-pos.y*2.,0.,1.);}"))
  // -0.5: 줄여 그릴 때 흐려지지 않게 한 단계 또렷한 쪽을 씀
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, `#version 300 es
precision highp float;uniform sampler2D img;uniform sampler2D mask;uniform vec4 sea;in vec2 t;out vec4 c;
${WATER_GLSL}
void main(){vec2 p=t;float light=1.;
if(sea.y>0.){float m=texture(mask,t).r;if(m>0.){vec3 r=ripple(t,sea.x,sea.y,sea.z,sea.w);p+=r.xy*m;light+=(r.z-1.)*m;}}
c=texture(img,p,-0.5);c.rgb*=light;}`))
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
  gl.useProgram(program)

  const pos = new Float32Array((GRID_W + 1) * (GRID_H + 1) * 2)
  const index = new Uint32Array(GRID_W * GRID_H * 6)
  let n = 0
  for (let y = 0; y <= GRID_H; y += 1) for (let x = 0; x <= GRID_W; x += 1) ((pos[n++] = x / GRID_W), (pos[n++] = y / GRID_H))
  n = 0
  for (let y = 0; y < GRID_H; y += 1)
    for (let x = 0; x < GRID_W; x += 1) {
      const a = y * (GRID_W + 1) + x
      const b = a + GRID_W + 1
      index.set([a, a + 1, b, a + 1, b + 1, b], n)
      n += 6
    }
  const attribute = (name: string, buffer: WebGLBuffer) => {
    const at = gl.getAttribLocation(program, name)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.enableVertexAttribArray(at)
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0)
  }
  const posBuffer = gl.createBuffer()!
  attribute("pos", posBuffer)
  gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW)
  const uv = gl.createBuffer()!
  attribute("uv", uv)
  // 1번 자리 = 물 자리 지도
  gl.uniform1i(gl.getUniformLocation(program, "mask"), 1)
  gl.activeTexture(gl.TEXTURE1)
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v)
  gl.activeTexture(gl.TEXTURE0)
  return { canvas, gl, uv, sea: gl.getUniformLocation(program, "sea"), textures: new Map() }
}

/** 브라우저용: 칸 지도대로 사진을 그린 그림판을 돌려줌 (바로 다음에 옮겨 그려야 함). WebGL 이 없으면 null */
export function warpWithGl(img: ImageBitmap, grid: Float32Array, W: number, H: number, water?: WarpWater): HTMLCanvasElement | null {
  if (shared === undefined) shared = setupGl()
  if (!shared) return null
  const { canvas, gl, uv, textures } = shared
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W
    canvas.height = H
  }
  gl.viewport(0, 0, W, H)
  let texture = textures.get(img)
  if (texture) gl.bindTexture(gl.TEXTURE_2D, texture)
  else {
    texture = gl.createTexture()!
    if (textures.size >= MAX_TEXTURES) {
      const [oldest, old] = textures.entries().next().value!
      gl.deleteTexture(old)
      textures.delete(oldest)
    }
    textures.set(img, texture)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  }
  if (water && shared.maskOf !== water.mask) {
    shared.maskOf = water.mask
    gl.activeTexture(gl.TEXTURE1)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, water.mask.w, water.mask.h, 0, gl.RED, gl.UNSIGNED_BYTE, water.mask.data)
    gl.activeTexture(gl.TEXTURE0)
  }
  // y = 사진의 가로세로 비 (0 이면 물 없음)
  if (water) gl.uniform4f(shared.sea, water.t, img.width / img.height, ...waterSpan(water.mask))
  else gl.uniform4f(shared.sea, 0, 0, 0, 0)
  gl.bindBuffer(gl.ARRAY_BUFFER, uv)
  gl.bufferData(gl.ARRAY_BUFFER, grid, gl.DYNAMIC_DRAW)
  gl.drawElements(gl.TRIANGLES, GRID_W * GRID_H * 6, gl.UNSIGNED_INT, 0)
  return canvas
}
