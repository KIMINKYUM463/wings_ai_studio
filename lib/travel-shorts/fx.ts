/** 자동 화면 효과: 장면 전환, 분위기 입자, 움직이는 아이콘. 미리보기와 서버 렌더가 함께 쓰는 그리기 함수 */

export type TravelFxMode = "lively" | "cinema" | "soft" | "off"
export const TRAVEL_FX_MODES: Array<{ id: TravelFxMode; label: string; description: string }> = [
  { id: "lively", label: "신나게", description: "장면마다 다른 전환, 말에 맞춰 튀어나오는 아이콘, 김과 별빛 같은 움직임" },
  { id: "cinema", label: "고급스럽게", description: "영상처럼 깊게 다가가는 카메라, 일렁이는 물결, 사진 속으로 들어가면 다음 장면이 나오는 전환" },
  { id: "soft", label: "잔잔하게", description: "앞뒤 사진이 천천히 겹치며 바뀌고, 은은한 움직임만" },
  { id: "off", label: "없음", description: "고른 템플릿의 기본 전환만" },
]

type Ctx = CanvasRenderingContext2D
const clamp = (x: number) => Math.min(1, Math.max(0, x))
const easeOut = (x: number) => 1 - Math.pow(1 - clamp(x), 3)
const easeInOut = (x: number) => (clamp(x) < 0.5 ? 4 * clamp(x) ** 3 : 1 - Math.pow(-2 * clamp(x) + 2, 3) / 2)
/** 끝을 살짝 넘었다 돌아오는 움직임 */
const back = (x: number) => 1 + 2.7 * Math.pow(clamp(x) - 1, 3) + 1.7 * Math.pow(clamp(x) - 1, 2)
/** 같은 번호면 항상 같은 값 — 미리보기와 저장한 영상이 똑같아야 함 */
const rand = (n: number) => {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453
  return x - Math.floor(x)
}

const SWITCHES = {
  lively: ["whip", "zoom", "push", "iris", "flash", "strips", "whipBack", "bar"],
  cinema: ["dive", "glide", "dive", "dive", "rise"],
  soft: ["fade"],
} as const
export type SceneSwitch = (typeof SWITCHES)[keyof typeof SWITCHES][number]

/** i번째 장면으로 넘어갈 때의 전환. turn 을 바꾸면 다른 조합 */
export function sceneSwitch(mode: TravelFxMode, i: number, turn = 0): SceneSwitch | null {
  if (mode === "off" || i < 1) return null
  const list = SWITCHES[mode]
  return list[(i - 1 + turn * 3) % list.length]!
}

/** 전환 속도 슬라이더 범위(초) — 화면과 서버 검증이 같이 씀 */
export const TRAVEL_SWITCH_SEC = { min: 0.2, max: 1.5 }
/** 사용자가 고르지 않았을 때 효과마다의 전환 시간. off 는 템플릿 기본 전환 */
export const DEFAULT_SWITCH_SEC: Record<TravelFxMode, number> = { lively: 0.42, cinema: 0.55, soft: 0.8, off: 0.35 }
/** 전환이 걸리는 시간. 고른 값이 길어도 짧은 장면에서는 장면의 절반까지만 */
export const switchSec = (mode: TravelFxMode, sceneSec: number, chosen?: number) => Math.min(chosen ?? DEFAULT_SWITCH_SEC[mode], sceneSec / 2)

/** 전환 한 순간 (k 0→1). prev·cur 는 사진 자리 왼쪽 위를 원점으로 그리는 함수 */
export function drawSceneSwitch(
  ctx: Ctx,
  kind: SceneSwitch,
  k: number,
  W: number,
  H: number,
  accent: string,
  prev: (alpha: number) => void,
  cur: (alpha: number) => void,
  /** 앞 사진에서 빨려 들어갈 자리 (사진 자리 안 픽셀) */
  into: [number, number] = [W / 2, H / 2]
) {
  const at = (x: number, y: number, draw: () => void) => {
    ctx.save()
    ctx.translate(x, y)
    draw()
    ctx.restore()
  }
  const zoomed = (s: number, draw: () => void, [x, y] = [W / 2, H / 2]) => {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(s, s)
    ctx.translate(-x, -y)
    draw()
    ctx.restore()
  }
  const white = (alpha: number) => {
    ctx.save()
    ctx.globalAlpha = clamp(alpha)
    ctx.fillStyle = "#ffffff"
    ctx.fillRect(0, 0, W, H)
    ctx.restore()
  }
  if (kind === "whip" || kind === "whipBack") {
    const dir = kind === "whip" ? -1 : 1
    const x = easeInOut(k) * W * dir
    const pair = (dx: number, alpha: number) => {
      at(x + dx, 0, () => prev(alpha))
      at(x + dx - W * dir, 0, () => cur(alpha))
    }
    pair(0, 1)
    // 가장 빠를 때만 잔상을 겹쳐 휙 지나가는 느낌
    const speed = Math.sin(Math.PI * clamp(k))
    if (speed > 0.3) for (const n of [1, 2]) pair(-dir * n * 0.045 * W * speed, 0.34)
  } else if (kind === "zoom") {
    if (k < 0.45) zoomed(1 + 1.1 * (k / 0.45) ** 2, () => prev(1))
    else zoomed(1 + 0.35 * (1 - easeOut((k - 0.45) / 0.55)), () => cur(1))
    white(0.5 * (1 - Math.abs(k - 0.45) / 0.3))
  } else if (kind === "dive") {
    // 앞 사진이 점점 빠르게 다가오다가 가장 빠를 때 다음 사진으로 바뀜
    const near = 1 + 1.9 * clamp(k / 0.75) ** 2.6
    zoomed(near, () => prev(1), into)
    for (const n of [1, 2]) zoomed(near * (1 + 0.05 * n * (near - 1)), () => prev(0.3), into)
    const show = clamp((k - 0.3) / 0.35)
    if (show > 0) zoomed(1 + 0.1 * (1 - easeOut((k - 0.3) / 0.7)), () => cur(show * show * (3 - 2 * show)))
  } else if (kind === "glide" || kind === "rise") {
    // 앞 사진은 천천히, 다음 사진은 빠르게 덮어 와서 깊이가 느껴짐
    const e = easeInOut(k)
    const [dx, dy] = kind === "glide" ? [W, 0] : [0, H]
    at(-dx * 0.3 * e, -dy * 0.3 * e, () => prev(1))
    ctx.save()
    ctx.globalAlpha = 0.35 * e
    ctx.fillStyle = "#000000"
    ctx.fillRect(0, 0, W, H)
    ctx.restore()
    at(dx * (1 - e), dy * (1 - e), () => {
      ctx.beginPath()
      ctx.rect(0, 0, W, H)
      ctx.clip()
      cur(1)
    })
  } else if (kind === "push") {
    const y = -easeInOut(k) * H
    at(0, y, () => prev(1))
    at(0, y + H, () => cur(1))
  } else if (kind === "flash") {
    zoomed(1 + 0.14 * (1 - easeOut(k)), () => cur(1))
    white(0.9 * (1 - k) ** 2)
  } else if (kind === "iris") {
    prev(1)
    const r = Math.max(0.1, easeInOut(k) * Math.hypot(W, H) * 0.52)
    ctx.save()
    ctx.beginPath()
    ctx.arc(W / 2, H / 2, r, 0, Math.PI * 2)
    ctx.clip()
    cur(1)
    ctx.restore()
    ctx.strokeStyle = accent
    ctx.lineWidth = W * 0.02 * (1 - k) + 0.1
    ctx.beginPath()
    ctx.arc(W / 2, H / 2, r, 0, Math.PI * 2)
    ctx.stroke()
  } else if (kind === "strips") {
    prev(1)
    const n = 4
    for (let s = 0; s < n; s += 1) {
      const y = (s % 2 ? 1 : -1) * (1 - easeOut((k - s * 0.1) / 0.7)) * H
      ctx.save()
      ctx.beginPath()
      ctx.rect((W / n) * s - 0.5, 0, W / n + 1, H)
      ctx.clip()
      at(0, y, () => cur(1))
      ctx.restore()
    }
  } else if (kind === "bar") {
    prev(1)
    const slant = W * 0.28
    const w = W * 0.07
    const x = easeInOut(k) * (W + slant * 2 + w) - slant - w
    const edge = (dx: number, from: number) => {
      ctx.beginPath()
      ctx.moveTo(from + slant, 0)
      ctx.lineTo(x + dx + slant, 0)
      ctx.lineTo(x + dx - slant, H)
      ctx.lineTo(from - slant, H)
      ctx.closePath()
    }
    ctx.save()
    edge(w / 2, -W)
    ctx.clip()
    cur(1)
    ctx.restore()
    ctx.fillStyle = accent
    edge(w, x)
    ctx.fill()
  } else {
    prev(1)
    zoomed(1 + 0.06 * (1 - easeOut(k)), () => cur(clamp(k)))
  }
}

type IconId = "flame" | "snow" | "steam" | "wave" | "sun" | "star" | "meal" | "cup" | "bed" | "tree" | "won" | "heart"
type Motif = { icon: IconId; air?: "steam" | "bubble" | "ember" | "snow" | "star"; words: RegExp }
/** 앞에 있는 것부터 맞춰 봄 */
const MOTIFS: Motif[] = [
  { icon: "flame", air: "ember", words: /불멍|모닥불|캠프파이어|벽난로|바[비베]큐|화로|캠핑/ },
  { icon: "snow", air: "snow", words: /눈썰매|스키|눈꽃|설경|첫눈|함박눈/ },
  { icon: "steam", air: "steam", words: /온천|노천탕|사우나|찜질|스파(?!게티)|자쿠지|반신욕/ },
  { icon: "wave", air: "bubble", words: /수영|온수풀|키즈풀|인피니티풀|풀빌라|물놀이|워터파크|워터슬라이드/ },
  { icon: "wave", words: /바다|오션|호수|호숫가|해변|계곡/ },
  { icon: "sun", words: /노을|일몰|일출|햇살/ },
  { icon: "star", air: "star", words: /별빛|별이|별을|밤하늘|야경/ },
  { icon: "meal", words: /조식|뷔페|맛집|먹거리|레스토랑|브런치/ },
  { icon: "cup", words: /카페|커피|와인|라운지/ },
  { icon: "bed", words: /침대|객실|침구|숙면|복층|독채/ },
  { icon: "tree", words: /숲|산책|정원|산속/ },
  { icon: "won", words: /\d+\s*만\s*원|\d,\d{3}\s*원|가성비|할인|특가/ },
  { icon: "heart", words: /아이들?(?=[\s랑과도은이가를]|$)|가족|연인|커플|부모님|반려/ },
]
export const motifOf = (text: string): Motif | undefined => MOTIFS.find((m) => m.words.test(text))

/** 사진 위 은은한 움직임 (김, 물방울, 불티, 눈, 별빛). 사진 자리 왼쪽 위가 원점 */
export function drawAir(ctx: Ctx, air: NonNullable<Motif["air"]>, t: number, since: number, W: number, H: number, mode: TravelFxMode) {
  const show = clamp(since / 0.6) * (mode === "soft" ? 0.6 : 1)
  if (show <= 0) return
  const u = W / 1080
  const count = { steam: 7, bubble: 16, ember: 24, snow: 34, star: 18 }[air]
  const pace = { steam: 0.13, bubble: 0.2, ember: 0.26, snow: 0.16, star: 0.35 }[air]
  ctx.save()
  for (let n = 0; n < count; n += 1) {
    const life = (t * pace * (0.7 + rand(n) * 0.6) + rand(n + 50)) % 1
    const fade = Math.sin(Math.PI * life)
    const sway = air === "star" ? 0 : Math.sin(t * (0.8 + rand(n + 9)) + n) * 26 * u
    const x = rand(n + 100) * W + sway
    if (air === "steam") {
      const r = (150 + 190 * life) * u
      const y = H * (1.02 - life * 0.62)
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, `rgba(255,255,255,${(0.24 * fade * show).toFixed(3)})`)
      g.addColorStop(1, "rgba(255,255,255,0)")
      ctx.fillStyle = g
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
      continue
    }
    const y = air === "snow" ? life * H : air === "star" ? rand(n + 200) * H * 0.5 : H * (1 - life * (air === "ember" ? 0.75 : 0.6))
    const size = { bubble: 9, ember: 5, snow: 8, star: 13 }[air] * (0.6 + rand(n + 300)) * u
    ctx.globalAlpha = show * fade * (air === "bubble" ? 0.55 : 0.85)
    if (air === "bubble") {
      ctx.strokeStyle = "#ffffff"
      ctx.lineWidth = 2.5 * u
      ctx.beginPath()
      ctx.arc(x, y, size, 0, Math.PI * 2)
      ctx.stroke()
    } else if (air === "star") {
      // 네 갈래 반짝임
      ctx.fillStyle = "#fff6d8"
      ctx.beginPath()
      ctx.moveTo(x, y - size)
      ctx.quadraticCurveTo(x, y, x + size, y)
      ctx.quadraticCurveTo(x, y, x, y + size)
      ctx.quadraticCurveTo(x, y, x - size, y)
      ctx.quadraticCurveTo(x, y, x, y - size)
      ctx.fill()
    } else {
      ctx.fillStyle = air === "ember" ? (n % 3 ? "#ffb454" : "#ff7a3d") : "#ffffff"
      ctx.beginPath()
      ctx.arc(x, y, size, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.restore()
}

/** 24칸 격자에 그린 선 아이콘 (서버 캔버스에는 전역 Path2D 가 없어 직접 그림). 물결·김·해는 시간에 따라 움직임 */
const ICONS: Record<IconId, (c: Ctx, t: number) => void> = {
  flame: (c, t) => {
    const s = Math.sin(t * 9) * 0.7
    c.moveTo(12 + s, 2.5)
    c.bezierCurveTo(13, 7, 18.5, 9, 18.5, 14.5)
    c.bezierCurveTo(18.5, 18.5, 15.5, 21, 12, 21)
    c.bezierCurveTo(8.5, 21, 5.5, 18.5, 5.5, 14.5)
    c.bezierCurveTo(5.5, 12, 7, 10.5, 8, 9)
    c.bezierCurveTo(9, 11, 10, 11, 10.5, 11)
    c.bezierCurveTo(10, 8, 10.5, 5, 12 + s, 2.5)
  },
  snow: (c) => {
    for (let n = 0; n < 3; n += 1) {
      const a = (n * Math.PI) / 3 + Math.PI / 2
      const [x, y] = [Math.cos(a) * 9, Math.sin(a) * 9]
      c.moveTo(12 - x, 12 - y)
      c.lineTo(12 + x, 12 + y)
      for (const d of [-1, 1])
        for (const e of [-1, 1]) {
          c.moveTo(12 + d * x * 0.5, 12 + d * y * 0.5)
          c.lineTo(12 + d * x * 0.78 - e * y * 0.25, 12 + d * y * 0.78 + e * x * 0.25)
        }
    }
  },
  steam: (c, t) => {
    for (const x of [7, 12, 17]) {
      const s = Math.sin(t * 4 + x) * 1.4
      c.moveTo(x, 14)
      c.bezierCurveTo(x - 3 + s, 10.5, x + 3 + s, 7.5, x, 3.5)
    }
    c.moveTo(3.5, 17)
    c.bezierCurveTo(5, 22, 19, 22, 20.5, 17)
  },
  wave: (c, t) => {
    const s = Math.sin(t * 4) * 1.2
    for (const y of [8, 13, 18]) {
      c.moveTo(3, y)
      c.bezierCurveTo(6, y - 4 - s, 9, y + 4 + s, 12, y)
      c.bezierCurveTo(15, y - 4 - s, 18, y + 4 + s, 21, y)
    }
  },
  sun: (c, t) => {
    c.moveTo(16.2, 12)
    c.arc(12, 12, 4.2, 0, Math.PI * 2)
    for (let n = 0; n < 8; n += 1) {
      const a = (n * Math.PI) / 4 + t * 0.8
      c.moveTo(12 + Math.cos(a) * 7, 12 + Math.sin(a) * 7)
      c.lineTo(12 + Math.cos(a) * 9.6, 12 + Math.sin(a) * 9.6)
    }
  },
  star: (c) => {
    for (let n = 0; n < 10; n += 1) {
      const a = (n * Math.PI) / 5 - Math.PI / 2
      const r = n % 2 ? 4.3 : 9.6
      c[n ? "lineTo" : "moveTo"](12 + Math.cos(a) * r, 12.6 + Math.sin(a) * r)
    }
    c.closePath()
  },
  meal: (c) => {
    c.moveTo(5, 3)
    c.lineTo(5, 8)
    c.quadraticCurveTo(5, 10.5, 7.5, 10.5)
    c.quadraticCurveTo(10, 10.5, 10, 8)
    c.lineTo(10, 3)
    c.moveTo(7.5, 3)
    c.lineTo(7.5, 21)
    c.moveTo(17, 21)
    c.lineTo(17, 3)
    c.quadraticCurveTo(13, 6, 13.5, 13.5)
    c.lineTo(17, 13.5)
  },
  cup: (c, t) => {
    c.moveTo(4.5, 10)
    c.lineTo(16.5, 10)
    c.lineTo(16.5, 15)
    c.quadraticCurveTo(16.5, 20, 12, 20)
    c.lineTo(9, 20)
    c.quadraticCurveTo(4.5, 20, 4.5, 15)
    c.closePath()
    c.moveTo(16.5, 11.5)
    c.quadraticCurveTo(21, 11.5, 20.5, 14.5)
    c.quadraticCurveTo(20, 17, 16, 17)
    for (const x of [8, 13]) {
      c.moveTo(x, 7.5)
      c.quadraticCurveTo(x + Math.sin(t * 4 + x) * 1.6, 5.5, x, 3.5)
    }
  },
  bed: (c) => {
    c.moveTo(3, 5)
    c.lineTo(3, 19)
    c.moveTo(3, 16)
    c.lineTo(21, 16)
    c.lineTo(21, 19)
    c.moveTo(21, 16)
    c.lineTo(21, 12)
    c.quadraticCurveTo(21, 9.5, 18.5, 9.5)
    c.lineTo(11, 9.5)
    c.lineTo(11, 16)
    c.moveTo(9, 12)
    c.arc(7, 12, 2, 0, Math.PI * 2)
  },
  tree: (c) => {
    c.moveTo(12, 2.5)
    c.lineTo(17.5, 10)
    c.lineTo(14.8, 10)
    c.lineTo(19.5, 17)
    c.lineTo(4.5, 17)
    c.lineTo(9.2, 10)
    c.lineTo(6.5, 10)
    c.closePath()
    c.moveTo(12, 17)
    c.lineTo(12, 21.5)
  },
  won: (c) => {
    c.moveTo(4, 5.5)
    c.lineTo(8, 18.5)
    c.lineTo(12, 6.5)
    c.lineTo(16, 18.5)
    c.lineTo(20, 5.5)
    c.moveTo(3, 11)
    c.lineTo(21, 11)
  },
  heart: (c, t) => {
    const s = Math.max(0, Math.sin(t * 7)) * 0.8
    c.moveTo(12, 20.5)
    c.bezierCurveTo(2 - s, 13.5, 2.5 - s, 4.5 - s, 8, 4.5 - s)
    c.bezierCurveTo(10.3, 4.5 - s, 11.5, 6, 12, 7.2)
    c.bezierCurveTo(12.5, 6, 13.7, 4.5 - s, 16, 4.5 - s)
    c.bezierCurveTo(21.5 + s, 4.5 - s, 22 + s, 13.5, 12, 20.5)
  },
}

/** 말에 맞춰 튀어나오는 동그란 아이콘. since = 그 자막이 뜬 뒤, left = 그 자막이 사라질 때까지 */
export function drawMotif(ctx: Ctx, icon: IconId, x: number, y: number, u: number, since: number, left: number, fill: string, ink: string) {
  const s = back(since / 0.38) * clamp(left / 0.14)
  if (s <= 0.02) return
  const R = 62 * u
  ctx.save()
  ctx.translate(x, y + Math.sin(since * 3.2) * 5 * u)
  // 튀어나올 때 사방으로 퍼지는 선
  const burst = clamp(since / 0.45)
  if (burst < 1) {
    const from = R * (0.9 + easeOut(burst) * 0.75)
    ctx.strokeStyle = "#ffffff"
    ctx.lineCap = "round"
    ctx.lineWidth = 6 * u * (1 - burst)
    ctx.beginPath()
    for (let n = 0; n < 10; n += 1) {
      const a = (n * Math.PI) / 5
      ctx.moveTo(Math.cos(a) * from, Math.sin(a) * from)
      ctx.lineTo(Math.cos(a) * (from + R * 0.32), Math.sin(a) * (from + R * 0.32))
    }
    ctx.stroke()
  }
  ctx.rotate((1 - easeOut(since / 0.4)) * -0.5)
  ctx.scale(s, s)
  ctx.save()
  ctx.shadowColor = "rgba(0,0,0,0.35)"
  ctx.shadowBlur = 18 * u
  ctx.shadowOffsetY = 6 * u
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.arc(0, 0, R, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  const g = (R * 1.12) / 24
  ctx.scale(g, g)
  ctx.translate(-12, -12)
  ctx.strokeStyle = ink
  ctx.lineWidth = 2.1
  ctx.lineCap = "round"
  ctx.lineJoin = "round"
  ctx.beginPath()
  ICONS[icon](ctx, since)
  ctx.stroke()
  ctx.restore()
}
