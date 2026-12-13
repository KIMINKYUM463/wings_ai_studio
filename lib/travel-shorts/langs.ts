/** 외국어 버전 — 한국에 여행 올 외국인 대상. 화면 고정 문구는 번역에 맡기지 않고 여기 값을 씀 (광고 표시·제휴 고지가 흐려지지 않게) */

export type TravelLangId = "en" | "ja" | "zh-TW" | "es" | "vi" | "id"

export type TravelLang = {
  id: TravelLangId
  name: string
  /** 번역 지시에 쓰는 이름 */
  english: string
  audience: string
  /** 캔버스 글꼴. 없으면 프리텐다드 (라틴 문자·베트남어까지 들어 있음) */
  font?: string
  ad: string
  perNight: (won: string) => string
  cta: (keyword: string) => [string, string]
  pinned: (keyword: string) => string
  dm: string
  disclosure: string
}

// 태국어는 렌더 서버에 글꼴이 없어 글자가 깨지므로 뺌
export const TRAVEL_LANGS: TravelLang[] = [
  {
    id: "en", name: "영어", english: "English (US)", audience: "미국·영국·싱가포르 등 한국 여행 준비하는 사람",
    ad: "AD", perNight: (w) => `From ₩${w}/night`,
    cta: (k) => [`Comment "${k}"`, "We'll send you the booking link"],
    pinned: (k) => `📌 Comment "${k}" and we'll DM you the booking link! (Ad, affiliate link)`,
    dm: "Hi! Here is the stay from the video 👇",
    disclosure: "This post contains affiliate links. We may earn a commission when you book.",
  },
  {
    id: "ja", name: "일본어", english: "Japanese", audience: "한국 여행을 좋아하는 일본 사람",
    font: "'Noto Sans JP', 'Noto Sans CJK JP', 'Yu Gothic', 'Hiragino Sans', 'Pretendard', sans-serif",
    ad: "広告", perNight: (w) => `1泊 ₩${w}〜`,
    cta: (k) => [`「${k}」とコメントしてね`, "予約リンクをお送りします"],
    pinned: (k) => `📌 「${k}」とコメントすると、予約リンクをDMでお送りします！(広告・アフィリエイトリンクを含みます)`,
    dm: "こんにちは！動画の宿はこちらです 👇",
    disclosure: "この投稿にはアフィリエイトリンクが含まれ、予約時に手数料を受け取る場合があります。",
  },
  {
    id: "zh-TW", name: "중국어(번체)", english: "Traditional Chinese (Taiwan)", audience: "대만·홍콩에서 한국 자유여행 오는 사람",
    font: "'Noto Sans TC', 'Noto Sans CJK TC', 'Microsoft JhengHei', 'PingFang TC', 'Pretendard', sans-serif",
    ad: "廣告", perNight: (w) => `每晚 ₩${w} 起`,
    cta: (k) => [`留言「${k}」`, "馬上傳訂房連結給你"],
    pinned: (k) => `📌 留言「${k}」，我們會私訊訂房連結給你！(廣告，含聯盟連結)`,
    dm: "你好！影片中的住宿在這裡 👇",
    disclosure: "本貼文含聯盟行銷連結，透過連結訂房我們可能獲得佣金。",
  },
  {
    id: "es", name: "스페인어", english: "Spanish (Latin America)", audience: "멕시코·남미·스페인에서 한국 여행 꿈꾸는 사람",
    ad: "Publicidad", perNight: (w) => `Desde ₩${w}/noche`,
    cta: (k) => [`Comenta "${k}"`, "Te enviamos el enlace de reserva"],
    pinned: (k) => `📌 Comenta "${k}" y te enviamos el enlace de reserva por DM. (Publicidad, enlace de afiliado)`,
    dm: "¡Hola! Este es el alojamiento del video 👇",
    disclosure: "Esta publicación contiene enlaces de afiliado. Podemos recibir una comisión por tu reserva.",
  },
  {
    id: "vi", name: "베트남어", english: "Vietnamese", audience: "한국 여행을 준비하는 베트남 사람",
    ad: "Quảng cáo", perNight: (w) => `Từ ₩${w}/đêm`,
    cta: (k) => [`Bình luận "${k}"`, "Mình gửi link đặt phòng ngay"],
    pinned: (k) => `📌 Bình luận "${k}", mình sẽ gửi link đặt phòng qua DM! (Quảng cáo, link tiếp thị liên kết)`,
    dm: "Chào bạn! Đây là chỗ ở trong video 👇",
    disclosure: "Bài viết có link tiếp thị liên kết. Chúng tôi có thể nhận hoa hồng khi bạn đặt phòng.",
  },
  {
    id: "id", name: "인도네시아어", english: "Indonesian", audience: "한국 여행을 준비하는 인도네시아 사람",
    ad: "Iklan", perNight: (w) => `Mulai ₩${w}/malam`,
    cta: (k) => [`Komen "${k}"`, "Kami kirim link booking-nya"],
    pinned: (k) => `📌 Komen "${k}", nanti kami kirim link booking lewat DM! (Iklan, link afiliasi)`,
    dm: "Halo! Ini penginapan di video tadi 👇",
    disclosure: "Postingan ini berisi link afiliasi. Kami bisa menerima komisi dari pemesanan kamu.",
  },
]

export const getTravelLang = (id: unknown): TravelLang | undefined => TRAVEL_LANGS.find((l) => l.id === id)

/** "1박 134,000원~" → 그 나라 말. 금액을 못 찾으면 빈 값(가격표를 안 그림) — 틀린 가격을 보여 주지 않게 */
export function localPrice(priceText: string, lang: TravelLang): string {
  const won = priceText.match(/(\d{1,3}(?:,\d{3})+|\d{4,})\s*원/)?.[1]
  return won ? lang.perNight(Number(won.replace(/,/g, "")).toLocaleString("en-US")) : ""
}

/** 띄어쓰기가 없는 말은 문장을 이을 때 빈칸을 넣지 않음 */
export const lineJoiner = (text: string) => (/[぀-ヿ一-鿿]/.test(text) && !/[가-힣]/.test(text) ? "" : " ")

export type TravelLocalized = {
  headline: [string, string]
  lines: string[]
  region: string
  titles: string[]
  caption: string
  hashtags: string[]
  keyword: string
}

export const LOCALIZE_PROMPT = (lang: TravelLang, src: unknown, count: number) => `You localize a Korean hotel reel into ${lang.english}. Viewers: foreigners planning a trip to South Korea.
Rewrite it the way a native travel creator would say it out loud. Not a literal translation.

Rules:
- "lines" has ${count} items. Return exactly ${count} items in the same order. Line i is spoken while photo i is on screen, so keep its meaning on that line. Sentences may run across lines: read all lines in a row and they must sound natural in ${lang.english}.
- Every line must have words. Keep each line short: about the same speaking time as the Korean.
- End every finished sentence with punctuation.
- Write with the full native spelling, including every accent and tone mark (Vietnamese: "Khách sạn mới", never "Khach san moi").
- Comparisons like "looks like Southeast Asia but it is Korea" must work for a foreign viewer ("This isn't Bali, it's Korea").
- Keep only facts in the source. Never invent facilities, prices, rankings or a personal visit. Do not mention the price in "lines".
- "headline": two very short on-screen lines (max 22 Latin letters or 9 Japanese/Chinese characters each).
- "region": the place name a foreign traveller would recognise, written in ${lang.english} (in English it would be "Namhae, Korea").
- "titles": 3 post titles. "caption": post text, 3 to 6 short lines, no links. "hashtags": exactly 5 tags people in that market search, without #.
- "keyword": one short word people can comment, like LINK (max 10 characters).
- No emoji in "lines" and "headline" (they are read aloud or drawn on video).

Korean source:
${JSON.stringify(src)}

JSON only: {"headline":["",""],"lines":[""],"region":"","titles":[""],"caption":"","hashtags":[""],"keyword":""}`

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "")
const list = (v: unknown, max: number, each: number) => (Array.isArray(v) ? v : []).map((x) => text(x, each)).filter(Boolean).slice(0, max)

/** 번역 답 검사. 줄 수가 다르거나 한글이 남거나 베트남어 성조 부호가 빠지면 null (다시 시키게) */
export function parseLocalized(raw: unknown, count: number, lang?: TravelLangId): TravelLocalized | null {
  const o = (raw ?? {}) as Record<string, unknown>
  const lines = (Array.isArray(o.lines) ? o.lines : []).map((x) => text(x, 120).replace(/\s*\n\s*/g, " "))
  if (lines.length !== count || lines.some((l) => !l || /[가-힣]/.test(l))) return null
  if (lang === "vi" && lines.filter((l) => /[^\x00-\x7f]/.test(l)).length < count / 2) return null
  const head = Array.isArray(o.headline) ? o.headline : []
  return {
    headline: [text(head[0], 40), text(head[1], 40)],
    lines,
    region: text(o.region, 40),
    titles: list(o.titles, 3, 100),
    caption: text(o.caption, 1500),
    hashtags: list(o.hashtags, 5, 40).map((h) => h.replace(/^#|\s/g, "")),
    keyword: text(o.keyword, 12) || "LINK",
  }
}
