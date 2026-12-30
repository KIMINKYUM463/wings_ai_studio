/** 장면별 TTS → 하나의 WAV + 장면 시간표 (브라우저 전용) */

import { mergeAudioUrlsToWavBlobUrl, mixTtsWithBgmWavBlobUrl } from "@/lib/shotform-factory-line-tts"
import { GeminiVoiceError, retryMinuteLimit } from "@/lib/gemini-voice-error"
import { synthesizeTtsLine } from "@/lib/shotform-tts-providers"
import { travelBgmSrc, travelBgmVolume } from "@/lib/travel-shorts/bgm"
import { captionStarts, speechText } from "@/lib/travel-shorts/caption-sync"
import { KEEP_SEC, cutAudioBuffer, timeAfterTrim, trimAudioBuffer, trimRanges } from "@/lib/travel-shorts/may/audio-trim"
import { TRAVEL_MIN_SCENE_SEC } from "@/lib/travel-shorts/render"
import {
  TRAVEL_NO_VOICE,
  equalSceneTimes,
  splitCaption,
  travelScriptKey,
  voicedLines,
  withSceneSecs,
  type CaptionCue,
  type TravelAudio,
  type TravelScene,
  type TravelScriptVariant,
  type TravelVoiceSettings,
} from "@/lib/travel-shorts/types"

export const revokeIfBlob = (url: string) => {
  if (url.startsWith("blob:")) URL.revokeObjectURL(url)
}

/** AudioBuffer → 16bit WAV */
function encodeWav(buf: AudioBuffer): Blob {
  const ch = buf.numberOfChannels
  const n = buf.length
  const rate = buf.sampleRate
  const v = new DataView(new ArrayBuffer(44 + n * ch * 2))
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  str(0, "RIFF"); v.setUint32(4, 36 + n * ch * 2, true); str(8, "WAVE")
  str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true)
  v.setUint32(24, rate, true); v.setUint32(28, rate * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true)
  str(36, "data"); v.setUint32(40, n * ch * 2, true)
  const data = Array.from({ length: ch }, (_, c) => buf.getChannelData(c))
  let o = 44
  for (let i = 0; i < n; i += 1) {
    for (let c = 0; c < ch; c += 1) {
      const x = Math.max(-1, Math.min(1, data[c]![i]!))
      v.setInt16(o, x < 0 ? x * 0x8000 : x * 0x7fff, true)
      o += 2
    }
  }
  return new Blob([v.buffer], { type: "audio/wav" })
}

/** 배경음을 정한 길이로 (짧으면 반복, 끝 1초 줄임). 배경음이 없으면 무음 */
async function bgmTrack(bgmSrc: string | null, sec: number): Promise<Blob> {
  const rate = 44100
  const offline = new OfflineAudioContext(2, Math.max(1, Math.round(sec * rate)), rate)
  if (bgmSrc) {
    const res = await fetch(bgmSrc)
    if (!res.ok) throw new Error("배경음을 불러오지 못했어요.")
    const src = offline.createBufferSource()
    src.buffer = await offline.decodeAudioData(await res.arrayBuffer())
    src.loop = true
    const gain = offline.createGain()
    gain.gain.setValueAtTime(0.85, 0)
    gain.gain.setValueAtTime(0.85, Math.max(0, sec - 1))
    gain.gain.linearRampToValueAtTime(0, sec)
    src.connect(gain).connect(offline.destination)
    src.start(0)
  }
  return encodeWav(await offline.startRendering())
}

async function buildBgmOnlyAudio(variant: TravelScriptVariant, voice: TravelVoiceSettings, onStatus?: (label: string) => void): Promise<TravelAudio> {
  const sceneTimes = withSceneSecs(equalSceneTimes(variant.scenes.length, voice.lengthSec ?? 20, TRAVEL_MIN_SCENE_SEC), variant.scenes)
  const durationSec = sceneTimes[sceneTimes.length - 1]?.[1] ?? 0
  onStatus?.("배경음 맞추는 중")
  const blob = await bgmTrack(travelBgmSrc(voice.bgmId), durationSec)
  return { blob, sceneTimes, durationSec, scriptKey: travelScriptKey(variant) }
}

/** 목소리는 그대로 두고 배경음악만 새로 섞음 */
export async function remixTravelBgm(audio: Pick<TravelAudio, "voiceBlob" | "durationSec">, voice: TravelVoiceSettings): Promise<Blob> {
  const src = travelBgmSrc(voice.bgmId)
  if (voice.voiceId === TRAVEL_NO_VOICE) return bgmTrack(src, audio.durationSec)
  if (!audio.voiceBlob) throw new Error("목소리를 한 번 다시 만든 뒤 바꿀 수 있어요.")
  if (!src) return audio.voiceBlob
  const url = URL.createObjectURL(audio.voiceBlob)
  try {
    const mixed = await mixTtsWithBgmWavBlobUrl(url, src, travelBgmVolume(voice.bgmId, voice.bgmVolume))
    revokeIfBlob(mixed.blobUrl)
    return mixed.wavBlob
  } finally {
    revokeIfBlob(url)
  }
}

/** 뒤에 무음을 붙여 minSec 이상으로 */
function padBuffer(buf: AudioBuffer, minSec: number): AudioBuffer {
  if (buf.duration >= minSec) return buf
  const out = new AudioBuffer({ length: Math.ceil(minSec * buf.sampleRate), numberOfChannels: buf.numberOfChannels, sampleRate: buf.sampleRate })
  for (let c = 0; c < buf.numberOfChannels; c += 1) out.copyToChannel(buf.getChannelData(c), c)
  return out
}

const decode = async (data: ArrayBuffer) => new OfflineAudioContext(1, 1, 44100).decodeAudioData(data)

/** 한 번에 만드는 장면 수 — 많으면 음성 서비스의 분당 한도에 걸림 */
const VOICE_PARALLEL = 3
const RETRY_WAIT_MS = 15_000
/** 자막이 말보다 아주 조금 먼저 떠야 같이 나오는 것으로 느껴짐 */
const CAPTION_LEAD_SEC = 0.04

/** 제미나이 말고 다른 음성 서비스의 한도 오류. 제미나이는 retryMinuteLimit 이 맡음 */
const worthWaiting = (e: unknown) =>
  !(e instanceof GeminiVoiceError) && e instanceof Error && /429|RESOURCE_EXHAUSTED/.test(e.message)

type OnWait = (leftSec: number) => boolean | void

/** 글 한 덩이를 읽힘. 분당 한도(429)에 걸리면 기다렸다 다시 */
async function speak(text: string, voice: TravelVoiceSettings, onWait?: OnWait): Promise<AudioBuffer> {
  let url = ""
  for (let tries = 0; !url; tries += 1) {
    try {
      url = await retryMinuteLimit(() => synthesizeTtsLine({ fullVoiceId: voice.voiceId, style: voice.style, text, speed: voice.speed }), onWait)
    } catch (e) {
      if (tries === 2 || !worthWaiting(e)) throw e
      await new Promise((r) => setTimeout(r, RETRY_WAIT_MS))
    }
  }
  try {
    return await decode(await (await fetch(url)).arrayBuffer())
  } finally {
    revokeIfBlob(url)
  }
}

/** 장면 하나를 읽고, 자막 조각마다 말이 시작되는 시각을 잼. 앞뒤 무음과 긴 쉼은 자름 */
async function sceneVoice(scene: TravelScene, voice: TravelVoiceSettings, onWait?: OnWait): Promise<{ url: string; cues: CaptionCue[] }> {
  const chunks = splitCaption(scene.line)
  const raw = await speak(speechText(chunks), voice, onWait)
  const starts = captionStarts(raw.getChannelData(0), raw.sampleRate, chunks)
  let buf: AudioBuffer
  let at: number[]
  if (starts) {
    const ranges = trimRanges(raw)
    buf = cutAudioBuffer(raw, ranges)
    at = starts.map((t) => timeAfterTrim(ranges, t))
  } else {
    // 쉼표에서 안 쉬는 목소리: 조각마다 따로 읽혀 이어 붙이면 시각을 확실히 알 수 있음
    const parts: AudioBuffer[] = []
    for (const c of chunks) parts.push(trimAudioBuffer(await speak(c, voice, onWait)))
    buf = new AudioBuffer({ length: parts.reduce((n, p) => n + p.length, 0), numberOfChannels: 1, sampleRate: raw.sampleRate })
    at = []
    let n = 0
    for (const p of parts) {
      buf.copyToChannel(p.getChannelData(0), 0, n)
      if (n) at.push(n / buf.sampleRate + KEEP_SEC)
      n += p.length
    }
  }
  return {
    url: URL.createObjectURL(encodeWav(padBuffer(buf, scene.sec ?? 0))),
    cues: chunks.map((text, i) => ({ text, at: i ? Math.max(0, at[i - 1]! - CAPTION_LEAD_SEC) : 0 })),
  }
}

export type VoiceProgress = { reading: number[]; done: number[] }

/** 장면마다 목소리를 따로 만들어 이어 붙임 → 장면이 바뀌는 때와 목소리가 정확히 맞음 */
export async function buildTravelAudio(
  variant: TravelScriptVariant,
  voice: TravelVoiceSettings,
  onStatus?: (label: string, progress?: VoiceProgress) => void
): Promise<TravelAudio> {
  if (voice.voiceId === TRAVEL_NO_VOICE) return buildBgmOnlyAudio(variant, voice, onStatus)
  const { scenes } = variant
  const urls: string[] = []
  const cues: CaptionCue[][] = []
  const reading = new Set<number>()
  const done = new Set<number>()
  const report = (wait = "") =>
    onStatus?.(`장면 ${done.size}/${scenes.length} 완성${wait}`, { reading: [...reading].sort((a, b) => a - b), done: [...done] })
  let next = 0
  let failed = false
  // 다른 장면이 이미 실패했으면 끝까지 기다리지 않고 바로 그만둠
  const onWait = (sec: number) => {
    if (!failed) report(` · 1분 한도 때문에 ${sec}초 기다리는 중`)
    return !failed
  }
  const worker = async () => {
    while (next < scenes.length && !failed) {
      const i = next++
      reading.add(i)
      report()
      try {
        const made = await sceneVoice(scenes[i]!, voice, onWait)
        urls[i] = made.url
        cues[i] = made.cues
      } catch (e) {
        failed = true
        throw e
      }
      reading.delete(i)
      done.add(i)
      report()
    }
  }
  try {
    const results = await Promise.allSettled(Array.from({ length: Math.min(VOICE_PARALLEL, scenes.length) }, worker))
    const bad = results.find((r) => r.status === "rejected")
    if (bad) throw bad.reason
    onStatus?.("하나로 합치는 중")
    // 앞뒤 무음·문장 안 긴 쉼은 sceneVoice 에서 이미 잘랐으니 다시 자르지 않음. 장면 사이도 바로 이어 붙임
    const merged = await mergeAudioUrlsToWavBlobUrl(urls, { trimSilence: false, interClipPadSec: 0 })
    revokeIfBlob(merged.blobUrl)
    let t = 0
    const sceneTimes = merged.lineDurationsSec.map((d): [number, number] => [t, (t += d)])
    const voiceBlob = merged.wavBlob
    onStatus?.("배경음악 섞는 중")
    const blob = await remixTravelBgm({ voiceBlob, durationSec: t }, voice)
    return { blob, voiceBlob, sceneTimes, cues, durationSec: t, scriptKey: travelScriptKey(variant) }
  } finally {
    urls.forEach(revokeIfBlob)
  }
}

/** 장면 하나만 다시 읽어 끼워 넣음. 다른 장면의 목소리는 그대로, 뒤 장면 시각만 밀림 */
export async function remakeSceneVoice(audio: TravelAudio, variant: TravelScriptVariant, voice: TravelVoiceSettings, index: number): Promise<TravelAudio> {
  const lines = voicedLines(audio, variant)
  if (!audio.voiceBlob || !lines) throw new Error("장면이 바뀌어서 전체 음성을 다시 만들어야 해요.")
  const { url, cues } = await sceneVoice(variant.scenes[index]!, voice)
  try {
    const rate = 44100
    const [old, clip] = await Promise.all([audio.voiceBlob.arrayBuffer().then(decode), fetch(url).then((r) => r.arrayBuffer()).then(decode)])
    const [from, to] = audio.sceneTimes[index]!
    const a = Math.round(from * rate)
    const b = Math.min(old.length, Math.round(to * rate))
    const out = new AudioBuffer({ length: old.length - (b - a) + clip.length, numberOfChannels: old.numberOfChannels, sampleRate: rate })
    for (let c = 0; c < old.numberOfChannels; c += 1) {
      const src = old.getChannelData(c)
      const dst = out.getChannelData(c)
      dst.set(src.subarray(0, a))
      dst.set(clip.getChannelData(Math.min(c, clip.numberOfChannels - 1)), a)
      dst.set(src.subarray(b), a + clip.length)
    }
    const shift = clip.duration - (to - from)
    const sceneTimes = audio.sceneTimes.map(([s, e], i): [number, number] => (i < index ? [s, e] : i === index ? [s, e + shift] : [s + shift, e + shift]))
    const durationSec = audio.durationSec + shift
    const voiceBlob = encodeWav(out)
    // 아직 안 고친 다른 장면은 옛 글로 남겨서 「대본이 바뀌었어요」가 계속 보이게
    const scriptKey = travelScriptKey({ ...variant, scenes: variant.scenes.map((s, i) => (i === index ? s : { ...s, line: lines[i]! })) })
    return { blob: await remixTravelBgm({ voiceBlob, durationSec }, voice), voiceBlob, sceneTimes, ...(audio.cues ? { cues: audio.cues.map((c, i) => (i === index ? cues : c)) } : {}), durationSec, scriptKey }
  } finally {
    revokeIfBlob(url)
  }
}
