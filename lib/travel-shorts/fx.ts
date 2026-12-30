/** 자동 화면 효과: 장면 전환, 분위기 입자, 움직이는 아이콘. 미리보기와 서버 렌더가 함께 쓰는 그리기 함수 */

export type TravelFxMode = "one" | "random" | "lively" | "cinema" | "soft" | "off"
export const TRAVEL_FX_MODES: Array<{ id: TravelFxMode; label: string; description: string }> = [
  { id: "soft", label: "효과 없이", description: "사진이 바로바로 바뀌어요. 인스타 숙소 릴스가 대부분 이 방식이에요" },
  { id: "one", label: "한 가지만", description: "고른 효과 하나만 모든 장면에 써요" },
  { id: "random", label: "랜덤", description: "여러 효과를 섞어요. 같은 효과가 연달아 나오지 않아요" },
  { id: "lively", label: "신나게", description: "장면마다 다른 전환, 말에 맞춰 튀어나오는 아이콘, 김과 별빛 같은 움직임" },
  { id: "cinema", label: "고급스럽게", description: "영상처럼 깊게 다가가는 카메라, 일렁이는 물결, 새 사진이 미끄러지듯 덮으며 넘어가는 전환" },
  { id: "off", label: "템플릿 그대로", description: "고른 템플릿에 들어 있는 전환을 써요" },
]

/** '한 가지만'에서 고르고 '랜덤'에서 섞는 효과. 확대하는 전환은 넣지 않음 (12-30 사용자 검토) */
export const TRAVEL_FX_KINDS = [
  { id: "door", label: "문 열기" },
  { id: "swipe", label: "옆으로 휙" },
  { id: "push", label: "위로 밀기" },
  { id: "glide", label: "옆에서 덮기" },
  { id: "iris", label: "동그랗게 열기" },
] as const
export type TravelFxKind = (typeof TRAVEL_FX_KINDS)[number]["id"]

/** 고르지 않은 프로젝트는 차분하게 */
export const DEFAULT_TRAVEL_FX: TravelFxMode = "soft"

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
  cinema: ["glide"],
  soft: ["cut"],
} as const
type SceneSwitch = (typeof SWITCHES)[keyof typeof SWITCHES][number] | TravelFxKind

/** 다섯 가지를 한 번씩 다 쓴 뒤 다시 섞음. 묶음이 바뀌는 자리에서도 같은 효과가 이어지지 않음 */
function randomKind(i: number, turn: number): TravelFxKind {
  const n = TRAVEL_FX_KINDS.length
  const deal = (round: number) => TRAVEL_FX_KINDS.map((k, j) => ({ id: k.id, at: rand(turn * 977 + round * 31 + j) })).sort((a, b) => a.at - b.at).map((k) => k.id)
  const round = Math.floor((i - 1) / n)
  const now = deal(round)
  if (round > 0 && now[0] === deal(round - 1)[n - 1]) [now[0], now[1]] = [now[1]!, now[0]!]
  return now[(i - 1) % n]!
}

/** i번째 장면으로 넘어갈 때의 전환. turn 을 바꾸면 다른 조합 */
export function sceneSwitch(mode: TravelFxMode, i: number, turn = 0, kind: TravelFxKind = "door"): SceneSwitch | null {
  if (mode === "off" || i < 1) return null
  if (mode === "one") return kind
  if (mode === "random") return randomKind(i, turn)
  // 모르는 값이 저장돼 있어도 멈추지 않고 바로 바뀌게
  const list = SWITCHES[mode] ?? SWITCHES.soft
  return list[(i - 1 + turn * 3) % list.length]!
}

/** 전환이 걸리는 시간. 짧은 장면에서는 장면의 1/3 까지만 */
export const switchSec = (mode: TravelFxMode, sceneSec: number) => Math.min(mode === "cinema" ? 0.5 : mode === "one" || mode === "random" ? 0.45 : 0.42, sceneSec / 3)

/** 전환 한 순간 (k 0→1). prev·cur 는 사진 자리 왼쪽 위를 원점으로 그리는 함수 */
export function drawSceneSwitch(
  ctx: Ctx,
  kind: SceneSwitch,
  k: number,
  W: number,
  H: number,
  accent: string,
  prev: (alpha: number) => void,
  cur: (alpha: number) => void
) {
  const at = (x: number, y: number, draw: () => void) => {
    ctx.save()
    ctx.translate(x, y)
    draw()
    ctx.restore()
  }
  const zoomed = (s: number, draw: () => void) => {
    ctx.save()
    ctx.translate(W / 2, H / 2)
    ctx.scale(s, s)
    ctx.translate(-W / 2, -H / 2)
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
  const clipped = (x: number, w: number, draw: () => void) => {
    if (w <= 0) return
    ctx.save()
    ctx.beginPath()
    ctx.rect(x, 0, w, H)
    ctx.clip()
    draw()
    ctx.restore()
  }
  if (kind === "door") {
    // 앞 사진이 가운데에서 양쪽으로 열리고 뒤에 있던 새 사진이 보임
    const gap = (easeInOut(k) * W) / 2
    cur(1)
    ctx.fillStyle = `rgba(0,0,0,${(0.45 * (1 - k)).toFixed(3)})`
    ctx.fillRect(0, 0, W, H)
    clipped(0, W / 2 - gap, () => at(-gap, 0, () => prev(1)))
    clipped(W / 2 + gap, W / 2 - gap, () => at(gap, 0, () => prev(1)))
  } else if (kind === "swipe") {
    // 카메라를 옆으로 휙 돌린 듯
    const x = -easeInOut(k) * W
    at(x, 0, () => prev(1))
    at(x + W, 0, () => cur(1))
    // 그린 화면을 반씩 밀어 네 번 섞으면 열여섯 겹 잔상이 됨 (사진을 열여섯 번 그리면 저장이 열 배 느림)
    let shift = 0.065 * W * Math.sin(Math.PI * clamp(k))
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalAlpha = 0.5
    for (let n = 0; n < 4 && Math.abs(shift) > 0.3; n += 1) {
      ctx.drawImage(ctx.canvas, shift, 0)
      shift /= -2
    }
    ctx.restore()
  } else if (kind === "whip" || kind === "whipBack") {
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
  } else if (kind === "glide") {
    // 새 사진이 앞 사진을 덮으며 들어옴. 앞 사진은 조금만 밀리고 어두워져 두 장이 겹쳐 비치지 않음
    const go = easeInOut(k)
    const x = (1 - go) * W
    at(-go * W * 0.3, 0, () => prev(1))
    ctx.save()
    ctx.fillStyle = `rgba(0,0,0,${(0.35 * go).toFixed(3)})`
    ctx.fillRect(0, 0, x, H)
    const edge = W * 0.09
    const shade = ctx.createLinearGradient(x - edge, 0, x, 0)
    shade.addColorStop(0, "rgba(0,0,0,0)")
    shade.addColorStop(1, `rgba(0,0,0,${(0.3 * Math.sin(Math.PI * clamp(k))).toFixed(3)})`)
    ctx.fillStyle = shade
    ctx.fillRect(x - edge, 0, edge, H)
    ctx.beginPath()
    ctx.rect(x, 0, W - x, H)
    ctx.clip()
    at(x * 0.6, 0, () => cur(1))
    ctx.restore()
  } else {
    // 바로 바뀜
    cur(1)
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
