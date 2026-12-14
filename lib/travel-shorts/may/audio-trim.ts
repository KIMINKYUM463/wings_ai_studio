// maystudio 8cb9f02 src/lib/server/audio-trim.ts (+ tts.ts 의 무음 줄이기 수치) 에서 가져옴
// 원본은 서버 ffmpeg(silencedetect → atrim, 이음매 12ms volume 램프). 우리는 TTS 가 브라우저 AudioBuffer 라서
// silencedetect 와 같은 판정을 Float32Array 위의 순수 함수로 옮김 — 테스트는 이 순수 함수만 부른다.

/** Silence kept at each edge so words don't start or stop abruptly. */
export const KEEP_SEC = 0.05
/** Below this level counts as silence (TTS breaths and room tone sit around -50dB). */
export const NOISE_DB = -40
/** silencedetect d= — 이보다 짧은 조용함은 무음으로 안 봄 */
export const MIN_SILENCE_SEC = 0.08
/** tts.ts 무음 삭제: 문장 안 쉼이 이보다 길면 KEEP_PAUSE_SEC 로 줄임 (메이 12/10) */
export const MAX_PAUSE_SEC = 0.16
export const KEEP_PAUSE_SEC = 0.12
/** joinRanges: 이음매마다 12ms 로 소리를 올리고 내려 딸깍 소리 방지 */
export const JOIN_RAMP_SEC = 0.012

export type Silence = { start: number; end: number }

/** Parses ffmpeg silencedetect output; a silence still open at the end runs to `duration`. (원본 그대로 — VM ffmpeg 용) */
export function parseSilences(log: string, duration: number): Silence[] {
  const silences: Silence[] = []
  let open: number | null = null
  for (const match of log.matchAll(/silence_(start|end): (-?[\d.]+)/g)) {
    const t = Number(match[2])
    if (match[1] === "start") open = Math.max(0, t)
    else if (open !== null) {
      silences.push({ start: open, end: t })
      open = null
    }
  }
  if (open !== null) silences.push({ start: open, end: duration })
  return silences
}

/** The part worth keeping: drop leading and trailing silence, keep pauses inside the sentence. (원본 그대로) */
export function speechWindow(silences: Silence[], duration: number): { start: number; end: number } | null {
  const lead = silences.find((s) => s.start <= 0.01)
  const tail = silences.find((s) => s.end >= duration - 0.01 && s.start > 0.01)
  const start = lead ? Math.max(0, lead.end - KEEP_SEC) : 0
  const end = tail ? Math.min(duration, tail.start + KEEP_SEC) : duration
  // Nothing to trim, or the clip is (almost) all silence: leave it alone.
  if (end - start < 0.3 || (start < 0.02 && end > duration - 0.02)) return null
  return { start, end }
}

/**
 * ffmpeg silencedetect 와 같은 판정: 표본 절댓값이 noiseDb 아래로 minSec 이상 이어지면 무음.
 * samples 는 모노(여러 채널이면 채널별 절댓값 최대를 넣음).
 */
export function detectSilences(samples: Float32Array, sampleRate: number, noiseDb = NOISE_DB, minSec = MIN_SILENCE_SEC): Silence[] {
  const limit = Math.pow(10, noiseDb / 20)
  const minLen = Math.round(minSec * sampleRate)
  const out: Silence[] = []
  let runStart = -1
  for (let i = 0; i <= samples.length; i += 1) {
    const quiet = i < samples.length && Math.abs(samples[i]!) < limit
    if (quiet) {
      if (runStart < 0) runStart = i
    } else if (runStart >= 0) {
      if (i - runStart >= minLen) out.push({ start: runStart / sampleRate, end: i / sampleRate })
      runStart = -1
    }
  }
  return out
}

/**
 * 남길 구간들: 앞뒤 무음 자르기(speechWindow) + 문장 안 MAX_PAUSE_SEC 넘는 쉼을 KEEP_PAUSE_SEC 로 줄이기.
 * 원본 tts.ts 는 ElevenLabs 글자 시간으로 쉼을 찾았지만 우리 TTS 는 시간 정보가 없어 무음 판정으로 찾음.
 * 자를 게 없으면 null.
 */
export function keepRanges(silences: Silence[], duration: number, shortenPauses = true): Silence[] | null {
  const window = speechWindow(silences, duration)
  const ranges: Silence[] = []
  let from = window?.start ?? 0
  const to = window?.end ?? duration
  if (shortenPauses) {
    for (const s of silences) {
      if (s.start <= from || s.end >= to || s.end - s.start <= MAX_PAUSE_SEC) continue
      ranges.push({ start: from, end: s.start + KEEP_PAUSE_SEC / 2 })
      from = s.end - KEEP_PAUSE_SEC / 2
    }
  }
  if (!window && !ranges.length) return null
  ranges.push({ start: from, end: to })
  return ranges
}

/** 구간들을 이어 붙임. 구간마다 앞뒤 12ms 램프(원본 joinRanges 의 volume 식과 같은 모양) */
export function joinRanges(samples: Float32Array, sampleRate: number, ranges: Silence[]): Float32Array<ArrayBuffer> {
  const parts = ranges.map((r) => samples.subarray(Math.max(0, Math.round(r.start * sampleRate)), Math.min(samples.length, Math.round(r.end * sampleRate))))
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0))
  const ramp = Math.max(1, Math.round(JOIN_RAMP_SEC * sampleRate))
  let o = 0
  for (const p of parts) {
    for (let i = 0; i < p.length; i += 1) out[o + i] = p[i]! * Math.min(1, i / ramp, (p.length - i) / ramp)
    o += p.length
  }
  return out
}

/**
 * 브라우저: TTS 한 줄의 AudioBuffer → 앞뒤 무음 자르고 긴 쉼 줄인 새 AudioBuffer. 자를 게 없으면 그대로.
 * 판정은 채널별 절댓값 최대(한 채널이라도 소리가 있으면 소리).
 */
export const trimAudioBuffer = (buf: AudioBuffer, shortenPauses = true): AudioBuffer => cutAudioBuffer(buf, trimRanges(buf, shortenPauses))

export function trimRanges(buf: AudioBuffer, shortenPauses = true): Silence[] | null {
  const peak = new Float32Array(buf.length)
  for (let c = 0; c < buf.numberOfChannels; c += 1) {
    const d = buf.getChannelData(c)
    for (let i = 0; i < d.length; i += 1) peak[i] = Math.max(peak[i]!, Math.abs(d[i]!))
  }
  // 우리 수정: 제미나이는 문장 중간에 숨소리(-32dB쯤)를 넣어 -40dB 로는 쉼이 안 잡힘 → 그 목소리 크기보다 30dB 작으면 쉼
  const loudest = peak.reduce((a, b) => Math.max(a, b), 1e-4)
  const noiseDb = Math.max(NOISE_DB, 20 * Math.log10(loudest) - 30)
  return keepRanges(detectSilences(peak, buf.sampleRate, noiseDb), buf.duration, shortenPauses)
}

/** 자르기 전 시각 → 자른 뒤 시각 */
export function timeAfterTrim(ranges: Silence[] | null, t: number): number {
  if (!ranges) return t
  let out = 0
  for (const r of ranges) {
    if (t <= r.start) break
    out += Math.min(t, r.end) - r.start
  }
  return out
}

export function cutAudioBuffer(buf: AudioBuffer, ranges: Silence[] | null): AudioBuffer {
  if (!ranges) return buf
  const chans = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c))
  const joined = chans.map((d) => joinRanges(d, buf.sampleRate, ranges))
  const out = new AudioBuffer({ numberOfChannels: chans.length, length: Math.max(1, joined[0]!.length), sampleRate: buf.sampleRate })
  joined.forEach((d, c) => out.copyToChannel(d, c))
  return out
}
