import type { NarrationSegment } from "@/lib/shotform-factory-narration-script"
import {
  voiceLineCueAtTime,
  voiceSubtitleAtLineCues,
  type VoiceLineCue,
} from "@/lib/shotform-factory-line-tts"
import { isMvpThumbnailIntroTime } from "@/lib/mvp-thumbnail-intro"
import {
  mvpHoldEndZoomScaleAtAudioTime,
  mvpSceneBoundaryFadeOpacity,
  resolveMvpPreviewVideoTime,
  syncMvpPreviewVideoToAudio,
  type MvpVideoAudioSyncState,
} from "@/lib/shotform-mvp-preview-sync"
import {
  hexToRgb,
  resolveSubtitleFontFamily,
  resolveSubtitleFontWeight,
} from "@/lib/mvp-subtitle-style"
import { setupMvpRenderAudioLayers } from "@/lib/mvp-preview-audio-mix"
import {
  DEFAULT_SUBTITLE_Y_PERCENT,
  normalizeSubtitleStyle,
  type MvpBgmClip,
  type MvpEffectClip,
  type MvpScriptStyleState,
  type MvpSubtitleStyle,
} from "@/lib/mvp-studio-types"
import { drawMvpVideoTextLayers } from "@/lib/mvp-video-text-layers"
import {
  createSubtitleEntranceClock,
  subtitleEntranceFrame,
  type MvpSubtitleEntranceFrame,
} from "@/lib/mvp-subtitle-entrance"
import {
  isMosaicCircleOverlay,
  isMosaicOverlay,
  mosaicOverlayBlockSize,
  mosaicOverlayDimensions,
  studioOverlayById,
  type PlacedStudioOverlay,
} from "@/lib/shotform-studio-overlay-catalog"
import { filterOverlaysAtVideoTime } from "@/lib/mvp-mosaic-overlay-utils"
import { drawVideoMosaicOnCanvas } from "@/lib/mvp-video-mosaic"
import {
  subtitleFromSchedule,
  type LineSubtitleCue,
} from "@/lib/shotform-mvp-edit-script"
import { convertWebmBlobToMp4 } from "@/lib/mvp-webm-to-mp4"
import { startRenderTicker } from "@/lib/shotform-render-ticker"
import {
  drawMvpFxFlash,
  MVP_FX_IDENTITY,
  mvpAutoFxFrame,
  withMvpFxCanvasTransform,
  type MvpAutoFxSettings,
} from "@/lib/mvp-auto-fx"
import type { EditPlanSegment } from "@/lib/shotform-auto-edit-types"
import { isEditPlanBlank } from "@/lib/mvp-edit-plan-split"
import {
  drawVideoContainWithSourceTransform,
  editPlanSegmentIndexAtOutputTime,
  getMvpEditPlanClipTransform,
  isDefaultMvpVideoSourceTransform,
  type MvpVideoSourceTransforms,
} from "@/lib/mvp-video-source-transform"

/** CapCut 미리보기 스테이지 너비(px) — `MvpCapCutEditor` max-w-[280px] */
export const MVP_PREVIEW_STAGE_WIDTH_PX = 280

export type MvpPreviewRenderInput = {
  videoUrl: string
  audioUrl: string
  voiceLineCues?: VoiceLineCue[] | null
  segments: NarrationSegment[]
  lineSchedule: LineSubtitleCue[]
  subtitleStyle: MvpSubtitleStyle
  /** 헤드카피·워터마크·[광고] */
  scriptStyle?: MvpScriptStyleState
  thumbnailUrl?: string
  thumbnailIntroOn: boolean
  placedOverlays: PlacedStudioOverlay[]
  videoDurationSec: number
  audioDurationSec: number
  bgmClips?: MvpBgmClip[]
  effectClips?: MvpEffectClip[]
  /** 컷 전환·카메라 모션 (음성 큐가 있을 때만 적용) */
  autoFx?: MvpAutoFxSettings
  editPlan?: readonly EditPlanSegment[]
  videoSourceTransforms?: MvpVideoSourceTransforms
  /**
   * 버전2 리믹스 그림. 컷마다 끝 프레임을 붙잡거나 다음 컷으로 점프하지 않고
   * 렌더된 영상을 음성 시각과 1배로 재생한다.
   */
  linearPicture?: boolean
  onProgress?: (ratio: number) => void
}

/** HTMLAudio duration 메타데이터는 TTS blob에서 실제보다 짧게 나오는 경우가 있어 max 사용 */
function resolveMvpRenderAudioDuration(
  audio: HTMLAudioElement,
  audioDurationSec: number,
  voiceLineCues?: VoiceLineCue[] | null
): number {
  let dur = 0.1
  if (Number.isFinite(audioDurationSec) && audioDurationSec > 0) {
    dur = Math.max(dur, audioDurationSec)
  }
  if (Number.isFinite(audio.duration) && audio.duration > 0) {
    dur = Math.max(dur, audio.duration)
  }
  const lastCue = voiceLineCues?.[voiceLineCues.length - 1]
  if (lastCue && Number.isFinite(lastCue.endSec) && lastCue.endSec > 0) {
    dur = Math.max(dur, lastCue.endSec)
  }
  return dur
}

/** MediaRecorder·WebAudio 버퍼 flush — onended 직후 stop하면 끝 0.3~1초가 잘릴 수 있음 */
const MVP_RENDER_AUDIO_TAIL_MS = 900

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = "anonymous"
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error("thumbnail load failed"))
    img.src = url
  })
}

function loadVideo(url: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video")
    video.crossOrigin = "anonymous"
    video.muted = true
    video.playsInline = true
    video.preload = "auto"
    video.onloadedmetadata = () => resolve(video)
    video.onerror = () => reject(new Error("video load failed"))
    video.src = url
    video.load()
  })
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

function drawVideoContain(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  cw: number,
  ch: number
) {
  const vw = video.videoWidth
  const vh = video.videoHeight
  if (!vw || !vh) return
  const va = vw / vh
  const ca = cw / ch
  let dw = cw
  let dh = ch
  let dx = 0
  let dy = 0
  if (va > ca) {
    dh = cw / va
    dy = (ch - dh) / 2
  } else {
    dw = ch * va
    dx = (cw - dw) / 2
  }
  ctx.drawImage(video, dx, dy, dw, dh)
}

/** 미리보기 `object-cover` — 맨 앞 썸네일 인트로 */
function drawThumbnailCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  cw: number,
  ch: number
) {
  const iw = img.naturalWidth
  const ih = img.naturalHeight
  if (!iw || !ih) return
  const scale = Math.max(cw / iw, ch / ih)
  const dw = iw * scale
  const dh = ih * scale
  const dx = (cw - dw) / 2
  const dy = (ch - dh) / 2
  ctx.drawImage(img, dx, dy, dw, dh)
}

function drawOverlay(
  ctx: CanvasRenderingContext2D,
  ov: PlacedStudioOverlay,
  cw: number,
  ch: number,
  previewW: number,
  video?: HTMLVideoElement,
  sourceTransform?: import("@/lib/mvp-video-source-transform").MvpVideoSourceTransform
) {
  if (isMosaicOverlay(ov.catalogId) && video && video.readyState >= 2) {
    const dims = mosaicOverlayDimensions(ov)
    drawVideoMosaicOnCanvas(ctx, video, cw, ch, {
      previewW,
      centerXPct: ov.x,
      centerYPct: ov.y,
      patchW: dims.w,
      patchH: dims.h,
      blockPx: mosaicOverlayBlockSize(ov),
      circle: isMosaicCircleOverlay(ov.catalogId),
      rotation: ov.rotation,
      sourceTransform,
    })
    return
  }

  const scale = cw / previewW
  const x = (ov.x / 100) * cw
  const y = (ov.y / 100) * ch
  const size = ov.size * scale
  const entry = studioOverlayById(ov.catalogId)

  ctx.save()
  ctx.translate(x, y)
  ctx.rotate((ov.rotation * Math.PI) / 180)

  if (entry?.kind === "ring") {
    ctx.beginPath()
    ctx.arc(0, 0, size / 2, 0, Math.PI * 2)
    ctx.strokeStyle = ov.color
    ctx.lineWidth = 2.5 * scale
    ctx.stroke()
  } else if (entry?.kind === "rounded-rect") {
    const rw = size
    const rh = size * 0.58
    roundRect(ctx, -rw / 2, -rh / 2, rw, rh, size * 0.15)
    ctx.fillStyle = ov.color
    ctx.globalAlpha = 0.85
    ctx.fill()
    ctx.globalAlpha = 1
  } else {
    ctx.beginPath()
    ctx.arc(0, 0, size / 2.4, 0, Math.PI * 2)
    ctx.strokeStyle = ov.color
    ctx.lineWidth = 2.5 * scale
    ctx.stroke()
  }

  ctx.restore()
}

function drawSubtitle(
  ctx: CanvasRenderingContext2D,
  text: string,
  style: MvpSubtitleStyle,
  cw: number,
  ch: number,
  previewW: number,
  entrance: MvpSubtitleEntranceFrame
) {
  if (!text.trim()) return

  const scale = cw / previewW
  const x = ((style.x ?? 50) / 100) * cw
  const y = ((style.y ?? DEFAULT_SUBTITLE_Y_PERCENT) / 100) * ch
  const baseFontSize = style.sizePx * scale
  const fontFamily = resolveSubtitleFontFamily(style.fontId ?? "pretendard-bold")
  const weight = resolveSubtitleFontWeight(style)
  const maxW = cw * 0.92

  // 한 줄 유지 — 가로가 넘치면 글자만 살짝 줄여 화면 안에 맞춤 (찌그러뜨리지 않음)
  let fontSize = baseFontSize
  ctx.font = `${weight} ${fontSize}px ${fontFamily}`
  let metrics = ctx.measureText(text)
  if (metrics.width > maxW && metrics.width > 0) {
    fontSize = Math.max(baseFontSize * 0.55, (baseFontSize * maxW) / metrics.width)
    ctx.font = `${weight} ${fontSize}px ${fontFamily}`
    metrics = ctx.measureText(text)
  }

  ctx.textAlign = (style.textAlign ?? "center") as CanvasTextAlign
  ctx.textBaseline = "middle"

  ctx.save()
  if (entrance.opacity < 1 || entrance.offsetEm !== 0 || entrance.scale !== 1) {
    ctx.globalAlpha *= entrance.opacity
    ctx.translate(x, y + entrance.offsetEm * fontSize)
    ctx.scale(entrance.scale, entrance.scale)
    ctx.translate(-x, -y)
  }

  if (style.bgOn) {
    const outlinePad = style.outlineOn ? (style.outlineWidthPx ?? 1) * scale * 2 : 0
    const padX = 12 * scale + outlinePad
    const padY = 6 * scale + outlinePad * 0.5
    const textW = Math.min(maxW - padX * 2, metrics.width)
    const bgW = textW + padX * 2
    const bgH = fontSize * 1.2 + padY * 2
    const { r, g, b } = hexToRgb(style.bgColor ?? "#000000")
    ctx.fillStyle = `rgba(${r},${g},${b},${(style.bgOpacity ?? 55) / 100})`
    roundRect(ctx, x - bgW / 2, y - bgH / 2, bgW, bgH, 6 * scale)
    ctx.fill()
  }

  if (style.textShadow) {
    ctx.shadowColor = "rgba(0,0,0,0.85)"
    ctx.shadowBlur = 6 * scale
    ctx.shadowOffsetX = 2 * scale
    ctx.shadowOffsetY = 2 * scale
  }

  if (style.outlineOn) {
    ctx.strokeStyle = style.outlineColor ?? "#000000"
    ctx.lineWidth = (style.outlineWidthPx ?? 1) * scale * 2
    ctx.lineJoin = "round"
    ctx.strokeText(text, x, y)
  }

  ctx.fillStyle = style.color
  ctx.fillText(text, x, y)

  ctx.restore()
}

function resolveSubtitleText(
  audioT: number,
  videoT: number,
  showThumbnail: boolean,
  cues: readonly VoiceLineCue[] | null | undefined,
  hasAudio: boolean,
  lineSchedule: readonly LineSubtitleCue[]
): string {
  if (showThumbnail) return ""
  if (cues?.length && hasAudio) {
    return voiceSubtitleAtLineCues(cues, audioT)
  }
  return subtitleFromSchedule(lineSchedule, videoT)
}

function pickRecorderMime(): { mimeType: string; ext: string } {
  if (typeof MediaRecorder === "undefined") {
    throw new Error("MediaRecorder unavailable")
  }
  const candidates = [
    "video/mp4;codecs=avc1,mp4a",
    "video/mp4;codecs=h264,aac",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ]
  for (const mimeType of candidates) {
    if (MediaRecorder.isTypeSupported(mimeType)) {
      return { mimeType, ext: mimeType.startsWith("video/mp4") ? "mp4" : "webm" }
    }
  }
  return { mimeType: "", ext: "webm" }
}

/** 미리보기와 동일 — 썸네일·영상·TTS·자막·오버레이 합성 */
export async function renderMvpPreviewToBlob(
  input: MvpPreviewRenderInput
): Promise<{ blob: Blob; ext: string }> {
  const {
    videoUrl,
    audioUrl,
    voiceLineCues,
    segments,
    lineSchedule,
    subtitleStyle: rawStyle,
    scriptStyle,
    thumbnailUrl,
    thumbnailIntroOn,
    placedOverlays,
    videoDurationSec,
    audioDurationSec,
    bgmClips = [],
    effectClips = [],
    autoFx,
    editPlan = [],
    videoSourceTransforms = {},
    linearPicture = false,
    onProgress,
  } = input
  const useAutoTransitions = Boolean(autoFx?.transitions && voiceLineCues?.length)

  const subtitleStyle = normalizeSubtitleStyle(rawStyle)
  const canvas = document.createElement("canvas")
  canvas.width = 1080
  canvas.height = 1920
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("canvas context failed")
  // 컷 전환 seek 중(readyState < 2)에는 프레임이 없어 검은 화면이 녹화됨 — 마지막 영상 프레임으로 대신 채움
  const lastVideoFrame = document.createElement("canvas")
  lastVideoFrame.width = canvas.width
  lastVideoFrame.height = canvas.height
  const lastVideoFrameCtx = lastVideoFrame.getContext("2d")
  let hasLastVideoFrame = false

  // 컷 경계 seek(0.2~0.4초 정지)를 숨기려고 대기 영상을 다음 컷 시작에 미리 맞춰 두고 경계에서 교체
  let video = await loadVideo(videoUrl)
  let standbyVideo = await loadVideo(videoUrl)
  let preparedScene: number | null = null
  const syncLinear = (audioT: number, force = false) => {
    const target = Math.min(Math.max(0, videoDur - 0.04), Math.max(0, audioT))
    if (Math.abs(video.playbackRate - 1) > 0.02) video.playbackRate = 1
    const drift = Math.abs(video.currentTime - target)
    if (force) {
      if (drift > 0.03) video.currentTime = target
      return
    }
    if (!video.seeking && drift > 0.45) video.currentTime = target
  }
  const prepareNextScene = (audioT: number) => {
    if (linearPicture || !voiceLineCues?.length) return
    const cue = voiceLineCueAtTime(voiceLineCues, audioT)
    if (!cue) return
    if (preparedScene === cue.sceneIndex) {
      ;[video, standbyVideo] = [standbyVideo, video]
      standbyVideo.pause()
      preparedScene = null
      return
    }
    if (preparedScene != null && cue.sceneIndex > preparedScene) preparedScene = null
    const next = segments[cue.sceneIndex + 1]
    if (!next || preparedScene != null) return
    standbyVideo.pause()
    standbyVideo.currentTime = next.start
    preparedScene = cue.sceneIndex + 1
  }
  const audio = new Audio(audioUrl)
  audio.crossOrigin = "anonymous"
  audio.preload = "auto"

  await new Promise<void>((resolve, reject) => {
    audio.onloadedmetadata = () => resolve()
    audio.onerror = () => reject(new Error("audio load failed"))
    audio.load()
  })

  const thumbnailImg =
    thumbnailIntroOn && thumbnailUrl ? await loadImage(thumbnailUrl).catch(() => null) : null
  const useThumbnailIntro = Boolean(thumbnailIntroOn && thumbnailUrl && thumbnailImg)

  const audioDur = resolveMvpRenderAudioDuration(audio, audioDurationSec, voiceLineCues)
  const videoDur = Math.max(0.1, video.duration || videoDurationSec || 0.1)

  const stream = canvas.captureStream(30)
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioCtx) throw new Error("AudioContext unavailable")

  const audioContext = new AudioCtx()
  if (audioContext.state === "suspended") {
    await audioContext.resume()
  }

  const source = audioContext.createMediaElementSource(audio)
  const destination = audioContext.createMediaStreamDestination()
  source.connect(destination)

  const renderLayers = await setupMvpRenderAudioLayers(audioContext, destination, {
    bgmClips,
    effectClips,
  })

  const videoTrack = stream.getVideoTracks()[0]
  const audioTrack = destination.stream.getAudioTracks()[0]
  const combined = new MediaStream([videoTrack, audioTrack])

  const { mimeType, ext } = pickRecorderMime()
  const recorder = new MediaRecorder(
    combined,
    // 화질: 1080×1920 을 6Mbps 로 녹화하면 뭉개져서 스토리 쇼핑과 같은 16Mbps 로
    mimeType ? { mimeType, videoBitsPerSecond: 16_000_000 } : { videoBitsPerSecond: 16_000_000 }
  )

  const chunks: Blob[] = []
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data)
  }

  const blobPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      const type = mimeType || chunks[0]?.type || "video/webm"
      resolve(new Blob(chunks, { type }))
    }
    recorder.onerror = () => reject(new Error("recorder failed"))
  })

  const syncState: MvpVideoAudioSyncState = { lastScene: -1, lastCueKey: "", holdingEnd: false }
  const subtitleEntranceClock = createSubtitleEntranceClock()

  video.currentTime = 0
  audio.currentTime = 0
  if (linearPicture) {
    syncLinear(0, true)
  } else {
    syncMvpPreviewVideoToAudio(
      video,
      0,
      voiceLineCues,
      segments,
      videoDur,
      audioDur,
      syncState,
      { forceSeek: true, holdOnEnd: true }
    )
  }
  await video.play().catch(() => {})
  const firstFrameDeadline = performance.now() + 3000
  while (video.readyState < 2 && performance.now() < firstFrameDeadline) {
    await new Promise((r) => setTimeout(r, 30))
  }
  ctx.fillStyle = "#000000"
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  if (useThumbnailIntro && thumbnailImg) {
    drawThumbnailCover(ctx, thumbnailImg, canvas.width, canvas.height)
  } else if (video.readyState >= 2) {
    drawVideoContain(ctx, video, canvas.width, canvas.height)
  }

  recorder.start(100)
  await audio.play()

  await new Promise<void>((resolve) => {
    let finished = false
    let stopTicker = () => {}
    let stopScheduledAt = 0
    const recordStartedAt = performance.now()

    const scheduleStop = () => {
      if (stopScheduledAt > 0) return
      stopScheduledAt = performance.now() + MVP_RENDER_AUDIO_TAIL_MS
    }

    const finish = () => {
      if (finished) return
      finished = true
      stopTicker()
      if (recorder.state !== "inactive") recorder.stop()
      video.pause()
      standbyVideo.pause()
      audio.pause()
      renderLayers.cleanup()
      try {
        source.disconnect()
      } catch {
        /* already disconnected */
      }
      void audioContext.close()
      resolve()
    }

    const renderFrame = () => {
      if (finished) return

      const audioT = audio.currentTime
      onProgress?.(Math.min(0.78, (audioT / audioDur) * 0.78))

      if (linearPicture) {
        syncLinear(audioT)
      } else {
        prepareNextScene(audioT)
        syncMvpPreviewVideoToAudio(
          video,
          audioT,
          voiceLineCues,
          segments,
          videoDur,
          audioDur,
          syncState,
          { holdOnEnd: true }
        )
      }

      const videoT = linearPicture
        ? Math.min(videoDur, Math.max(0, audioT))
        : resolveMvpPreviewVideoTime(
            video,
            audioT,
            voiceLineCues,
            segments,
            videoDur,
            audioDur,
            Boolean(audioUrl)
          )

      // 효과음은 TTS 큐가 있으면 음성 타임라인 축에 저장됨
      renderLayers.syncLayers(
        voiceLineCues?.length ? audioT : videoT,
        !audio.paused && !audio.ended
      )

      ctx.fillStyle = "#000000"
      ctx.fillRect(0, 0, canvas.width, canvas.height)

      const atThumbnailIntro = useThumbnailIntro && isMvpThumbnailIntroTime(audioT)

      if (atThumbnailIntro && thumbnailImg) {
        drawThumbnailCover(ctx, thumbnailImg, canvas.width, canvas.height)
      } else {
        if (video.readyState >= 2) {
          const clipIndex = editPlan.length ? editPlanSegmentIndexAtOutputTime(editPlan, videoT) : 0
          const sourceTransform = getMvpEditPlanClipTransform(videoSourceTransforms, clipIndex)
          const holdZoom = mvpHoldEndZoomScaleAtAudioTime(audioT, voiceLineCues, segments)
          const sceneFade = useAutoTransitions ? 1 : mvpSceneBoundaryFadeOpacity(audioT, voiceLineCues)
          const fx = autoFx ? mvpAutoFxFrame(audioT, voiceLineCues, autoFx) : MVP_FX_IDENTITY
          const drawTransform = {
            ...sourceTransform,
            scale: sourceTransform.scale * holdZoom,
          }
          ctx.save()
          ctx.globalAlpha = sceneFade
          if (isEditPlanBlank(editPlan[clipIndex])) {
            ctx.fillStyle = "#000000"
            ctx.fillRect(0, 0, canvas.width, canvas.height)
          } else {
            withMvpFxCanvasTransform(ctx, fx, canvas.width, canvas.height, () => {
              if (Math.abs(holdZoom - 1) < 0.001 && isDefaultMvpVideoSourceTransform(sourceTransform)) {
                drawVideoContain(ctx, video, canvas.width, canvas.height)
              } else {
                drawVideoContainWithSourceTransform(ctx, video, canvas.width, canvas.height, drawTransform)
              }
            })
          }
          ctx.restore()
          drawMvpFxFlash(ctx, fx, canvas.width, canvas.height)
          if (lastVideoFrameCtx && sceneFade >= 1 && fx.flashAlpha <= 0) {
            lastVideoFrameCtx.drawImage(canvas, 0, 0)
            hasLastVideoFrame = true
          }
        } else if (hasLastVideoFrame) {
          ctx.drawImage(lastVideoFrame, 0, 0)
        }

        const overlayTimeSec = videoT
        const mosaicTransform =
          video.readyState >= 2
            ? (() => {
                const clipIndex = editPlan.length
                  ? editPlanSegmentIndexAtOutputTime(editPlan, videoT)
                  : 0
                const sourceTransform = getMvpEditPlanClipTransform(
                  videoSourceTransforms,
                  clipIndex
                )
                const holdZoom = mvpHoldEndZoomScaleAtAudioTime(audioT, voiceLineCues, segments)
                return {
                  ...sourceTransform,
                  scale: sourceTransform.scale * holdZoom,
                }
              })()
            : undefined

        for (const ov of filterOverlaysAtVideoTime(placedOverlays, overlayTimeSec, videoDur)) {
          drawOverlay(
            ctx,
            ov,
            canvas.width,
            canvas.height,
            MVP_PREVIEW_STAGE_WIDTH_PX,
            video,
            mosaicTransform
          )
        }

        const subText = resolveSubtitleText(
          audioT,
          videoT,
          false,
          voiceLineCues,
          true,
          lineSchedule
        )
        drawSubtitle(
          ctx,
          subText,
          subtitleStyle,
          canvas.width,
          canvas.height,
          MVP_PREVIEW_STAGE_WIDTH_PX,
          subtitleEntranceFrame(subtitleStyle.entrance, subtitleEntranceClock(subText, audioT))
        )
        if (scriptStyle) {
          drawMvpVideoTextLayers(ctx, scriptStyle, canvas.width, canvas.height, MVP_PREVIEW_STAGE_WIDTH_PX)
        }
      }

      if (stopScheduledAt > 0 && performance.now() >= stopScheduledAt) {
        finish()
        return
      }

      if (audio.ended) {
        // HTMLAudio duration 메타가 짧아 조기 ended → 말꼬리 잘림 방지
        if (audioT < audioDur - 0.2) {
          try {
            audio.currentTime = Math.min(audioDur - 0.05, Math.max(0, audioT))
            void audio.play().catch(() => scheduleStop())
          } catch {
            scheduleStop()
          }
        } else {
          scheduleStop()
        }
      } else if (
        stopScheduledAt === 0 &&
        (performance.now() - recordStartedAt > (audioDur + 3) * 1000 ||
          (audio.paused && audioT >= audioDur - 0.02))
      ) {
        scheduleStop()
      }
    }

    audio.onended = () => {
      const t = Number.isFinite(audio.currentTime) ? audio.currentTime : 0
      if (t < audioDur - 0.2) {
        try {
          audio.currentTime = Math.min(audioDur - 0.05, Math.max(0, t))
          void audio.play().catch(() => scheduleStop())
          return
        } catch {
          /* fall through */
        }
      }
      scheduleStop()
    }
    renderFrame()
    if (!finished) stopTicker = startRenderTicker(renderFrame, 60)
  })

  const recorded = await blobPromise

  let mp4Blob: Blob
  if (ext === "mp4" || recorded.type.includes("mp4")) {
    mp4Blob = recorded
    onProgress?.(0.8)
  } else {
    onProgress?.(0.78)
    mp4Blob = await convertWebmBlobToMp4(recorded, (ratio) => {
      onProgress?.(0.78 + ratio * 0.12)
    })
    onProgress?.(0.9)
  }

  onProgress?.(1)
  return { blob: mp4Blob, ext: "mp4" }
}
