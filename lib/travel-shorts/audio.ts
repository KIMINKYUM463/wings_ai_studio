/** 장면별 TTS → 하나의 WAV + 장면 시간표 (브라우저 전용) */

import { mergeAudioUrlsToWavBlobUrl, mixTtsWithBgmWavBlobUrl } from "@/lib/shotform-factory-line-tts"
import { voicePreviewBgmSrc } from "@/lib/shotform-factory-voice-preview-bgm"
import { synthesizeTtsLine } from "@/lib/shotform-tts-providers"
import { lineJoiner } from "@/lib/travel-shorts/langs"
import { trimAudioBuffer } from "@/lib/travel-shorts/may/audio-trim"
import { TRAVEL_MIN_SCENE_SEC } from "@/lib/travel-shorts/render"
import { splitByChars, voiceGroups } from "@/lib/travel-shorts/voice-groups"
import {
  TRAVEL_NO_VOICE,
  equalSceneTimes,
  travelScriptKey,
  withSceneSecs,
  type TravelAudio,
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
  const blob = await bgmTrack(voicePreviewBgmSrc(voice.bgmId), durationSec)
  return { blob, sceneTimes, durationSec, scriptKey: travelScriptKey(variant) }
}

/** 뒤에 무음을 붙여 minSec 이상으로 */
function padBuffer(buf: AudioBuffer, minSec: number): AudioBuffer {
  if (buf.duration >= minSec) return buf
  const out = new AudioBuffer({ length: Math.ceil(minSec * buf.sampleRate), numberOfChannels: buf.numberOfChannels, sampleRate: buf.sampleRate })
  for (let c = 0; c < buf.numberOfChannels; c += 1) out.copyToChannel(buf.getChannelData(c), c)
  return out
}

/** maystudio audio-trim: 줄마다 앞뒤 무음을 자르고 문장 안 0.25초 넘는 쉼은 0.12초로 (실패하면 원본) */
async function trimLineUrl(url: string, minSec = 0): Promise<string> {
  try {
    const buf = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await (await fetch(url)).arrayBuffer())
    const out = padBuffer(trimAudioBuffer(buf), minSec)
    if (out === buf) return url
    if (url.startsWith("blob:")) URL.revokeObjectURL(url)
    return URL.createObjectURL(encodeWav(out))
  } catch {
    return url
  }
}

export async function buildTravelAudio(
  variant: TravelScriptVariant,
  voice: TravelVoiceSettings,
  onStatus?: (label: string) => void
): Promise<TravelAudio> {
  if (voice.voiceId === TRAVEL_NO_VOICE) return buildBgmOnlyAudio(variant, voice, onStatus)
  const lineUrls: string[] = []
  try {
    const { scenes } = variant
    const groups = voiceGroups(scenes)
    for (const [g, ids] of groups.entries()) {
      onStatus?.(`문장 ${g + 1}/${groups.length} 음성 만드는 중`)
      const lines = ids.map((i) => scenes[i]!.line.replace(/\s*\n\s*/g, " ").trim())
      const text = lines.join(lineJoiner(lines.join("")))
      const url = await synthesizeTtsLine({ fullVoiceId: voice.voiceId, style: voice.style, text, speed: voice.speed })
      lineUrls.push(await trimLineUrl(url, scenes[ids[0]!]!.sec))
    }
    onStatus?.("하나로 합치는 중")
    // 앞뒤 무음·문장 안 긴 쉼은 trimLineUrl 에서 이미 잘랐으니 다시 자르지 않음. 문장 사이도 바로 이어 붙임
    const merged = await mergeAudioUrlsToWavBlobUrl(lineUrls, {
      trimSilence: false,
      interClipPadSec: 0,
    })
    let blob = merged.wavBlob
    const bgmSrc = voicePreviewBgmSrc(voice.bgmId)
    if (bgmSrc) {
      onStatus?.("배경음 섞는 중")
      const mixed = await mixTtsWithBgmWavBlobUrl(merged.blobUrl, bgmSrc, voice.bgmVolume)
      blob = mixed.wavBlob
      revokeIfBlob(mixed.blobUrl)
    }
    revokeIfBlob(merged.blobUrl)

    let t = 0
    const sceneTimes = merged.lineDurationsSec
      .flatMap((d, g) => splitByChars(groups[g]!.map((i) => scenes[i]!.line), d))
      .map((d) => {
      const span: [number, number] = [t, t + d]
      t += d
      return span
    })
    return { blob, sceneTimes, durationSec: t, scriptKey: travelScriptKey(variant) }
  } finally {
    lineUrls.forEach(revokeIfBlob)
  }
}
