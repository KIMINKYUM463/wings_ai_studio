"use client"
import "@/lib/wings-shopping-v2/browser-keys"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Check, CheckSquare, ClipboardPaste, ExternalLink, Languages, Loader2, RefreshCw, Search, Square, Zap } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { readCopiedLinks } from "@/lib/copied-links"
import {
  fetchCnKeywordTranslation,
  parseKoKeywordInputs,
  type KoZhKeywordPair,
} from "@/lib/shotform-cn-keyword-translate-client"
import {
  MVP_KEYWORD_PLATFORMS,
  MVP_XHS_PLATFORM_RETRY_MAX,
  mvpPlatformResult,
  sortRemixSourceVideos,
  withMvpPlatformResult,
  type MvpKeywordPlatform,
  type MvpKeywordSourceResult,
  type MvpKeywordVideo,
  type MvpPlatformSourceResult,
} from "@/lib/shotform-mvp-keyword-source"
import {
  MAX_AUTO_EDIT_VIDEOS,
  isPaidRemixMosaicMode,
  isV2RemixPicture,
  type AutoEditJobResult,
  type AutoEditPick,
  videoPickKey,
} from "@/lib/shotform-auto-edit-types"
import { isLikelyPresenterTitle, remixSourceWarning } from "@/lib/shotform-auto-edit-product-filter"
import { StudioPageCard, StudioPageHeader, studio } from "../components/ShotFormStudioUI"
import { ShotFormEditorDialogShell } from "../components/ShotFormEditorDialogShell"
import { updateMvpTestProject } from "./project-actions"
import type { MvpSourceMode, MvpTestProject, MvpTestProjectData } from "./project-types"
import { MvpDirectUrlPickPanel } from "./MvpDirectUrlPickPanel"
import { MvpSourceCollectLoading } from "./MvpSourceCollectLoading"
import { MvpReprocessUrlPanel } from "./MvpReprocessUrlPanel"
import type { MvpResolvedUrlItem } from "@/lib/shotform-mvp-direct-urls"
import type { MvpReprocessResolvedItem } from "@/lib/shotform-mvp-reprocess-url-shared"
import type { MvpStudioPersistData } from "@/lib/mvp-studio-types"
import { normalizeStudioPhase } from "@/lib/mvp-studio-types"
import { prepareMvpProjectDataForSave } from "@/lib/mvp-project-persist"
import { safeJsonKey, slimStudioPersistForSave, cacheMvpThumbnailGalleryForSave } from "@/lib/mvp-thumbnail-persist"
import { MvpV2RemixWorkspace } from "./MvpV2RemixWorkspace"
import { MvpEditPicksBar } from "./MvpEditPicksBar"
import { MvpPostEditStudio } from "./MvpPostEditStudio"
import { MvpProjectToolbar } from "./MvpProjectToolbar"
import { normalizeMvpPickUrls, refreshExpiredMvpEditPicks, refreshMvpPickVideoUrl } from "@/lib/shotform-mvp-pick-video-download"
import { MvpCopyVideoUrlButton } from "./MvpCopyVideoUrlButton"
import { MvpVideoSaveButton } from "./MvpVideoSaveButton"
import { MvpVideoUrlKeywordPanel } from "./MvpVideoUrlKeywordPanel"
import { MvpXhsInlineVideoPreview } from "./MvpXhsMediaPreview"
import { formatMediaDurationLabel } from "@/lib/serpapi-product-search"
import { formatSearchRetryNotice, formatVideoPickLabel, MVP_LABELS as L, MVP_REPROCESS_SOURCE_ENABLED } from "./mvp-test-view-labels"
import { shotformTikhubKey, shotformYoutubeKey } from "@/lib/shotform-tikhub-key-client"
import { XHS_LOGIN_STEPS, xhsSearchUrl } from "@/lib/wings-shopping-v2/search/links"

function shotformOpenAIKey(): string | null {
  if (typeof window === "undefined") return null
  return (localStorage.getItem("shotform_openai_api_key") || "").trim() || null
}

function formatCount(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "?"
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}K`
  return n.toLocaleString("ko-KR")
}

/** 플랫폼별 라벨·색 (Tailwind 클래스는 빌드 시 추출되도록 문자열 그대로 둔다) */
const PLATFORM_UI: Record<
  MvpKeywordPlatform,
  { badge: string; title: string; border: string; badgeClass: string; accent: string; spinner: string }
> = {
  douyin: {
    badge: L.videoCard.douyin,
    title: L.platform.douyinTitle,
    border: "border-amber-500/15",
    badgeClass: "bg-amber-950/80 text-amber-200",
    accent: "text-amber-300/80",
    spinner: "text-amber-400",
  },
  xiaohongshu: {
    badge: L.videoCard.xhs,
    title: L.platform.xhsTitle,
    border: "border-rose-500/15",
    badgeClass: "bg-rose-950/80 text-rose-200",
    accent: "text-rose-300/80",
    spinner: "text-rose-400",
  },
  tiktok: {
    badge: L.videoCard.tiktok,
    title: L.platform.tiktokTitle,
    border: "border-cyan-500/15",
    badgeClass: "bg-cyan-950/80 text-cyan-200",
    accent: "text-cyan-300/80",
    spinner: "text-cyan-400",
  },
  youtube: {
    badge: L.videoCard.youtube,
    title: L.platform.youtubeTitle,
    border: "border-red-500/15",
    badgeClass: "bg-red-950/80 text-red-200",
    accent: "text-red-300/80",
    spinner: "text-red-400",
  },
}

function StepBadge({ done, n, label }: { done?: boolean; n: number; label: string }) {
  return (
    <div className={cn("flex items-center gap-2 text-sm", done ? "text-emerald-300" : "text-slate-500")}>
      <span
        className={cn(
          "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold",
          done ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40" : "bg-slate-800 text-slate-400"
        )}
      >
        {done ? <Check className="h-3.5 w-3.5" /> : n}
      </span>
      {label}
    </div>
  )
}

function SourceVideoCard({
  video,
  platform,
  index,
  selected = false,
  onToggleSelect,
  selectDisabled = false,
}: {
  video: MvpKeywordVideo
  platform: MvpKeywordPlatform
  index: number
  selected?: boolean
  onToggleSelect?: () => void | Promise<void>
  selectDisabled?: boolean
}) {
  const ui = PLATFORM_UI[platform]
  const youtubeOnly = platform === "youtube" && !video.videoUrl
  const canSelect = youtubeOnly || Boolean(video.videoUrl?.trim().startsWith("http"))
  const [playing, setPlaying] = useState(false)
  const [picking, setPicking] = useState(false)
  const presenterLikely = isLikelyPresenterTitle(video.title)
  const sourceWarning = remixSourceWarning(video)
  const selectBlocked = presenterLikely || (selectDisabled && !selected)
  const durationLabel = formatMediaDurationLabel(video.durationSec)

  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border bg-black/20 transition",
        selected ? "border-violet-500 ring-1 ring-violet-500/50" : ui.border
      )}
    >
      <div className="relative">
        {canSelect && onToggleSelect ? (
          <button
            type="button"
            className={cn(
              "absolute right-1.5 top-1.5 z-10 flex h-7 w-7 items-center justify-center rounded-md border shadow-lg transition",
              selected
                ? studio.btnSegmentActive
                : "border-white/20 bg-black/70 text-slate-300 hover:border-violet-400/60",
              selectBlocked && !selected ? "cursor-not-allowed opacity-40" : ""
            )}
            disabled={picking || (selectBlocked && !selected)}
            title={
              presenterLikely
                ? L.videoCard.presenterTitle
                : selected
                  ? L.videoCard.deselect
                  : L.videoCard.add
            }
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
              setPicking(true)
              void Promise.resolve(onToggleSelect()).finally(() => setPicking(false))
            }}
          >
            {picking ? <Loader2 className="h-4 w-4 animate-spin" /> : selected ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4" />}
          </button>
        ) : null}
        {youtubeOnly && playing ? (
          <iframe
            className="block aspect-[9/16] w-full"
            src={`https://www.youtube.com/embed/${video.url.split("/").pop()}?autoplay=1&playsinline=1`}
            title={video.title}
            allow="autoplay; encrypted-media; fullscreen"
          />
        ) : (
          <MvpXhsInlineVideoPreview
            videoUrl={video.videoUrl}
            thumbnail={video.thumbnail}
            title={video.title}
            aspectClass="aspect-[9/16]"
            loadPriority={index < 6 ? "eager" : "lazy"}
          />
        )}
        {youtubeOnly && !playing ? (
          <button
            type="button"
            aria-label="미리보기"
            className="absolute inset-0 flex items-center justify-center text-2xl text-white"
            onClick={() => setPlaying(true)}
          >
            <span className="rounded-full bg-black/70 px-4 py-2">▶</span>
          </button>
        ) : null}
        <span
          className={cn("absolute left-2 top-2 rounded-md px-1.5 py-0.5 text-[10px]", ui.badgeClass)}
        >
          {ui.badge}
        </span>
        {presenterLikely ? (
          <span className="pointer-events-none absolute left-2 top-8 rounded bg-amber-950/90 px-1 py-0.5 text-[9px] text-amber-200">
            {L.videoCard.presenterBadge}
          </span>
        ) : sourceWarning ? (
          <span className="pointer-events-none absolute left-2 top-8 rounded bg-red-950/90 px-1 py-0.5 text-[9px] text-red-200">
            {L.videoCard.sourceWarning[sourceWarning]}
          </span>
        ) : null}
        {durationLabel !== "?" ? (
          <span className="pointer-events-none absolute bottom-2 right-2 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[10px] font-medium text-white">
            {durationLabel}
          </span>
        ) : null}
      </div>
      <div className="p-3">
        <p className="line-clamp-2 text-sm font-medium text-white">{video.title}</p>
        <div className="mt-1 flex flex-wrap gap-2 text-xs text-slate-500">
          <span>{L.videoCard.length} {durationLabel}</span>
          <span>{L.videoCard.views} {formatCount(video.viewCount)}</span>
          <span>{L.videoCard.likes} {formatCount(video.likeCount)}</span>
          {video.relevanceScore != null ? (
            <span className={ui.accent}>
              {L.videoCard.relevance} {video.relevanceScore}
            </span>
          ) : null}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <MvpVideoSaveButton
            noteUrl={video.url}
            videoUrl={video.videoUrl}
            title={video.title}
            platform={platform}
          />
          <MvpCopyVideoUrlButton noteUrl={video.url} videoUrl={video.videoUrl} />
        </div>
      </div>
      {video.url ? (
        <div className="flex items-stretch border-t border-white/[0.06]">
          <a
            href={video.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex flex-1 items-center gap-1 px-3 py-2 text-xs text-slate-400 hover:text-violet-300"
          >
            <ExternalLink className="h-3 w-3" />
            {L.videoCard.openOriginal}
          </a>
        </div>
      ) : (
        <div className="border-t border-white/[0.06] px-3 py-2">
          <MvpCopyVideoUrlButton noteUrl={video.url} videoUrl={video.videoUrl} />
        </div>
      )}
    </div>
  )
}

function PlatformResultSection({
  platform,
  result,
  keyword,
  retrying,
  retryError,
  onRetry,
  onPasteLinks,
  pasting,
  editPickKeys,
  onToggleVideoPick,
}: {
  platform: MvpKeywordPlatform
  /** 플랫폼 추가 전에 저장된 프로젝트는 결과가 없다 */
  result: MvpPlatformSourceResult | undefined
  /** 직접 찾기에 쓸 중국어 검색어 */
  keyword: string | undefined
  retrying: boolean
  retryError: string | null
  onRetry: () => void
  /** 복사한 링크의 영상을 결과에 넣고 바로 담는다 */
  onPasteLinks: () => void
  pasting: boolean
  editPickKeys: Set<string>
  onToggleVideoPick: (video: MvpKeywordVideo, platform: MvpKeywordPlatform) => Promise<void>
}) {
  const ui = PLATFORM_UI[platform]
  const videos = result?.videos ?? []
  const empty = videos.length === 0
  const retrySuffix = platform === "xiaohongshu" ? ` (최대 ${MVP_XHS_PLATFORM_RETRY_MAX}회)` : ""

  return (
    <StudioPageCard className={ui.border}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className={studio.label}>
          {ui.title} · {L.platform.videoCount} {videos.length}
          {L.platform.countUnit}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={cn(studio.btnGhost, "shrink-0 text-xs")}
          disabled={retrying}
          onClick={onRetry}
        >
          {retrying ? (
            <>
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              {L.platform.retrying}
              {retrySuffix}
            </>
          ) : (
            <>
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              {L.platform.retry}
              {retrySuffix}
            </>
          )}
        </Button>
      </div>
      {platform === "xiaohongshu" && keyword ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <a
            href={xhsSearchUrl(keyword)}
            target="_blank"
            rel="noreferrer"
            className={cn(studio.btnGhost, "inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs")}
          >
            <ExternalLink className="h-3.5 w-3.5" />
            {L.platform.xhsDirect}
          </a>
          <button
            type="button"
            disabled={pasting}
            onClick={onPasteLinks}
            className={cn(studio.btnGhost, "inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs disabled:opacity-50")}
          >
            {pasting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ClipboardPaste className="h-3.5 w-3.5" />}
            {pasting ? L.platform.pasting : L.platform.pasteLinks}
          </button>
          <span className="text-xs text-slate-500">{L.platform.xhsDirectHint}</span>
          <details className="w-full text-xs text-slate-500">
            <summary className="cursor-pointer font-semibold">{L.platform.xhsLogin}</summary>
            <ol className="mt-1.5 list-decimal space-y-1 pl-5">
              {XHS_LOGIN_STEPS.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </details>
        </div>
      ) : null}
      {result?.notice && empty ? <p className="mt-2 text-xs text-slate-500">{result.notice}</p> : null}
      {retryError ? <p className="mt-2 text-xs text-red-300">{retryError}</p> : null}
      {retrying && empty ? (
        <div className="flex min-h-[120px] items-center justify-center gap-2 py-8 text-sm text-slate-400">
          <Loader2 className={cn("h-5 w-5 animate-spin", ui.spinner)} />
          {L.platform.retryingEmpty}
          {retrySuffix}
        </div>
      ) : empty ? (
        <div className="py-8 text-center">
          <p className="text-sm text-slate-500">{L.platform.empty}</p>
          <p className="mt-1 text-xs text-slate-600">
            {!result
              ? L.platform.notSearched
              : platform === "xiaohongshu"
                ? L.platform.emptyXhs.replace("{max}", String(MVP_XHS_PLATFORM_RETRY_MAX))
                : L.platform.emptySameQuery}
          </p>
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {sortRemixSourceVideos(videos).map((v, i) => {
            const key = videoPickKey(v.url, v.videoUrl)
            const selected = editPickKeys.has(key)
            return (
              <SourceVideoCard
                key={`${v.url}:${v.videoUrl}`}
                video={v}
                platform={platform}
                index={i}
                selected={selected}
                onToggleSelect={() => onToggleVideoPick(v, platform)}
                selectDisabled={!selected && editPickKeys.size >= MAX_AUTO_EDIT_VIDEOS}
              />
            )
          })}
        </div>
      )}
    </StudioPageCard>
  )
}

function inferMvpSourceMode(d: MvpTestProjectData): MvpSourceMode {
  if (MVP_REPROCESS_SOURCE_ENABLED) {
    if (d.sourceMode === "reprocess" || d.reprocessUrlText) return "reprocess"
    if (d.editPicks?.length && !d.sourceResult) {
      const platform = d.editPicks[0]?.platform
      if (platform === "youtube" || platform === "tiktok") return "reprocess"
    }
  }
  if (d.sourceMode === "direct_url" || d.directUrlText) return "direct_url"
  if (d.editPicks?.length && !d.sourceResult) return "direct_url"
  return "keyword"
}

function buildProjectData(args: {
  sourceMode: MvpSourceMode
  directUrlText: string
  reprocessUrlText: string
  keywordText: string
  multiKeyword: boolean
  keywordPairs: KoZhKeywordPair[]
  data: MvpKeywordSourceResult | null
  editPicks: AutoEditPick[]
  v2RemixProjectId: string | null
  analyzedVideoUrl: string | null
  postEditStudio: { result: AutoEditJobResult; videoBlobUrl: string | null } | null
  postEditScriptOverrides: Record<string, string>
  postEditStudioData: MvpStudioPersistData
}): MvpTestProjectData {
  return {
    sourceMode: args.sourceMode,
    directUrlText: args.directUrlText || undefined,
    reprocessUrlText: args.reprocessUrlText || undefined,
    keywordText: args.keywordText,
    multiKeyword: args.multiKeyword,
    keywordPairs: args.keywordPairs,
    sourceResult: args.data,
    editPicks: args.editPicks,
    v2RemixProjectId: args.v2RemixProjectId,
    analyzedVideoUrl: args.analyzedVideoUrl,
    postEditResult: args.postEditStudio?.result ?? null,
    postEditScriptOverrides: args.postEditScriptOverrides,
    postEditStudioData: args.postEditStudioData,
  }
}

function projectDataSnapshot(args: Parameters<typeof buildProjectData>[0]): string {
  return safeJsonKey(prepareMvpProjectDataForSave(buildProjectData(args))) ?? ""
}

function formatSaveError(e: unknown): string {
  if (e instanceof Error) return e.message
  return L.errors.saveFailed
}

export type MvpTestViewProps = {
  project: MvpTestProject
  userId: string
  onBackToProjects: () => void
  onProjectUpdated: (project: MvpTestProject) => void
}

export function MvpTestView({ project, userId, onBackToProjects, onProjectUpdated }: MvpTestViewProps) {
  /** ??? ?? ? editPicks ?? ? studio ???? */
  const studioPicksKeyRef = useRef<string | null>(null)
  const skipTranslateOnceRef = useRef(false)
  const skipSaveRef = useRef(true)
  const lastSavedKeyRef = useRef<string | null>(null)
  const onProjectUpdatedRef = useRef(onProjectUpdated)
  onProjectUpdatedRef.current = onProjectUpdated
  const workspaceRef = useRef<{
    sourceMode: MvpSourceMode
    directUrlText: string
    reprocessUrlText: string
    keywordText: string
    multiKeyword: boolean
    keywordPairs: KoZhKeywordPair[]
    data: MvpKeywordSourceResult | null
    editPicks: AutoEditPick[]
    v2RemixProjectId: string | null
    analyzedVideoUrl: string | null
    postEditStudio: { result: AutoEditJobResult; videoBlobUrl: string | null; videoBlob: Blob | null } | null
    postEditScriptOverrides: Record<string, string>
    postEditStudioData: MvpStudioPersistData
  } | null>(null)
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle")
  const [saveError, setSaveError] = useState<string | null>(null)
  const [projectName, setProjectName] = useState(project.name)
  const projectNameRef = useRef(project.name)
  projectNameRef.current = projectName
  const [sourceMode, setSourceMode] = useState<MvpSourceMode>("keyword")
  const [directUrlText, setDirectUrlText] = useState("")
  const [pastingLinks, setPastingLinks] = useState(false)
  const [reprocessUrlText, setReprocessUrlText] = useState("")
  const [directUrlResolved, setDirectUrlResolved] = useState<MvpResolvedUrlItem[]>([])
  const [reprocessPrefetchedBlobs, setReprocessPrefetchedBlobs] = useState<Record<string, Blob>>({})
  const [reprocessResolved, setReprocessResolved] = useState<MvpReprocessResolvedItem | null>(null)
  const [keywordText, setKeywordText] = useState("")
  const [multiKeyword, setMultiKeyword] = useState(false)
  const [keywordPairs, setKeywordPairs] = useState<KoZhKeywordPair[]>([])
  const [translateLoading, setTranslateLoading] = useState(false)
  const [loading, setLoading] = useState(false)
  const [retrying, setRetrying] = useState<Partial<Record<MvpKeywordPlatform, boolean>>>({})
  const [retryErr, setRetryErr] = useState<Partial<Record<MvpKeywordPlatform, string | null>>>({})
  const [err, setErr] = useState<string | null>(null)
  const [data, setData] = useState<MvpKeywordSourceResult | null>(null)
  const [editPicks, setEditPicks] = useState<AutoEditPick[]>([])
  const [autoEditOpen, setAutoEditOpen] = useState(false)
  const [pickHint, setPickHint] = useState<string | null>(null)
  const [pickUrlRefreshing, setPickUrlRefreshing] = useState(false)
  const [pickUrlRefreshMsg, setPickUrlRefreshMsg] = useState("")
  const pickUrlRefreshForProjectRef = useRef<string | null>(null)
  const editPicksRef = useRef(editPicks)
  editPicksRef.current = editPicks
  const [v2RemixProjectId, setV2RemixProjectId] = useState<string | null>(null)
  const [v2HasOutput, setV2HasOutput] = useState(false)
  const [analyzedVideoUrl, setAnalyzedVideoUrl] = useState<string | null>(null)
  const [postEditStudio, setPostEditStudio] = useState<{
    result: AutoEditJobResult
    videoBlobUrl: string | null
    videoBlob: Blob | null
  } | null>(null)
  const [postEditScriptOverrides, setPostEditScriptOverrides] = useState<Record<string, string>>({})
  const [postEditStudioData, setPostEditStudioData] = useState<MvpStudioPersistData>({})
  const [postEditStudioOpen, setPostEditStudioOpen] = useState(false)
  const [postEditDetailMode, setPostEditDetailMode] = useState(false)

  workspaceRef.current = {
    sourceMode,
    directUrlText,
    reprocessUrlText,
    keywordText,
    multiKeyword,
    keywordPairs,
    data,
    editPicks,
    v2RemixProjectId,
    analyzedVideoUrl,
    postEditStudio,
    postEditScriptOverrides,
    postEditStudioData,
  }

  useEffect(() => {
    setProjectName(project.name)
  }, [project.id, project.name])

  useEffect(() => {
    return () => {
      const w = workspaceRef.current
      if (!w || !userId) return
      const trimmedName = projectNameRef.current.trim() || project.name
      void updateMvpTestProject(project.id, {
        name: trimmedName !== project.name ? trimmedName : undefined,
        data: prepareMvpProjectDataForSave(buildProjectData(w)),
      })
    }
  }, [project.id, project.name, userId])

  const editPickKeys = useMemo(() => new Set(editPicks.map((p) => p.key)), [editPicks])
  const editPicksKey = useMemo(() => editPicks.map((p) => p.key).join("|"), [editPicks])

  /** 검색으로 가져온 전체 소스(선택 픽이 아님) — 추가 영상 팝업용 */
  const sourceLibraryPicks = useMemo((): AutoEditPick[] => {
    if (!data) return []
    const out: AutoEditPick[] = []
    const seen = new Set<string>()
    const push = (video: MvpKeywordVideo, platform: MvpKeywordPlatform) => {
      if (!video.videoUrl?.trim().startsWith("http")) return
      const urls = normalizeMvpPickUrls({ url: video.url, videoUrl: video.videoUrl })
      const key = videoPickKey(urls.noteUrl, urls.videoUrl)
      if (seen.has(key)) return
      seen.add(key)
      out.push({
        key,
        video_id: `src_${String(out.length + 1).padStart(3, "0")}`,
        videoUrl: urls.videoUrl,
        title: video.title,
        noteUrl: urls.noteUrl,
        platform,
      })
    }
    for (const platform of MVP_KEYWORD_PLATFORMS) {
      for (const v of mvpPlatformResult(data, platform)?.videos ?? []) push(v, platform)
    }
    return out
  }, [data])

  useEffect(() => {
    const d = project.data || {}
    setPostEditStudioOpen(false)
    setPostEditDetailMode(false)
    studioPicksKeyRef.current = null
    skipTranslateOnceRef.current = Boolean(d.sourceResult || d.keywordPairs?.length)
    skipSaveRef.current = true
    setSourceMode(inferMvpSourceMode(d))
    setDirectUrlText(d.directUrlText ?? "")
    setReprocessUrlText(d.reprocessUrlText ?? "")
    setDirectUrlResolved([])
    setReprocessResolved(null)
    setKeywordText(d.keywordText ?? "")
    setMultiKeyword(Boolean(d.multiKeyword))
    setKeywordPairs(d.keywordPairs ?? [])
    setData(d.sourceResult ?? null)
    setEditPicks(
      (d.editPicks ?? []).map((p) => {
        const urls = normalizeMvpPickUrls({ url: p.noteUrl, videoUrl: p.videoUrl })
        if (urls.noteUrl === p.noteUrl && urls.videoUrl === p.videoUrl) return p
        return { ...p, noteUrl: urls.noteUrl, videoUrl: urls.videoUrl }
      })
    )
    setV2RemixProjectId(d.v2RemixProjectId ?? null)
    setV2HasOutput(false)
    if (d.v2RemixProjectId) {
      void fetch(`/api/wings-shopping-v2/projects/${encodeURIComponent(d.v2RemixProjectId)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((proj: { output?: { file?: string } } | null) => {
          if (proj?.output?.file === "output.mp4") setV2HasOutput(true)
        })
        .catch(() => undefined)
    }
    setAnalyzedVideoUrl(d.analyzedVideoUrl ?? null)
    setErr(null)
    if (d.postEditResult) {
      setPostEditStudio({ result: d.postEditResult, videoBlobUrl: null, videoBlob: null })
      setPostEditScriptOverrides(d.postEditScriptOverrides ?? d.postEditStudioData?.scriptOverrides ?? {})
      setPostEditStudioData(d.postEditStudioData ?? {})
    } else {
      studioPicksKeyRef.current = null
      setPostEditStudio(null)
      setPostEditScriptOverrides({})
      setPostEditStudioData({})
    }
    lastSavedKeyRef.current = projectDataSnapshot({
      sourceMode: inferMvpSourceMode(d),
      directUrlText: d.directUrlText ?? "",
      reprocessUrlText: d.reprocessUrlText ?? "",
      keywordText: d.keywordText ?? "",
      multiKeyword: Boolean(d.multiKeyword),
      keywordPairs: d.keywordPairs ?? [],
      data: d.sourceResult ?? null,
      editPicks: d.editPicks ?? [],
      v2RemixProjectId: d.v2RemixProjectId ?? null,
      analyzedVideoUrl: d.analyzedVideoUrl ?? null,
      postEditStudio: d.postEditResult
        ? { result: d.postEditResult, videoBlobUrl: null }
        : null,
      postEditScriptOverrides: d.postEditScriptOverrides ?? d.postEditStudioData?.scriptOverrides ?? {},
      postEditStudioData: d.postEditStudioData ?? {},
    })
  }, [project.id])

  const handleStudioPersistChange = useCallback((data: MvpStudioPersistData) => {
    const slimmed = slimStudioPersistForSave(data)
    setPostEditStudioData((prev) => {
      const key = safeJsonKey(slimmed)
      const prevKey = safeJsonKey(prev)
      if (key && prevKey && prevKey === key) return prev
      return slimmed
    })
    if (slimmed.scriptOverrides && Object.keys(slimmed.scriptOverrides).length) {
      setPostEditScriptOverrides((prev) => {
        const key = safeJsonKey(slimmed.scriptOverrides)
        const prevKey = safeJsonKey(prev)
        if (key && prevKey && prevKey === key) return prev
        return slimmed.scriptOverrides!
      })
    }
    if (workspaceRef.current) {
      workspaceRef.current = {
        ...workspaceRef.current,
        postEditStudioData: slimmed,
        postEditScriptOverrides: slimmed.scriptOverrides ?? workspaceRef.current.postEditScriptOverrides,
      }
    }
  }, [])

  const commitProjectName = useCallback(async () => {
    const trimmed = projectNameRef.current.trim()
    if (!trimmed) {
      setProjectName(project.name)
      return true
    }
    if (trimmed === project.name) return true

    setSaveState("saving")
    setSaveError(null)
    try {
      const updated = await updateMvpTestProject(project.id, { name: trimmed })
      onProjectUpdatedRef.current(updated)
      setProjectName(updated.name)
      setSaveState("saved")
      window.setTimeout(() => setSaveState("idle"), 2000)
      return true
    } catch (e) {
      setSaveState("error")
      setSaveError(formatSaveError(e))
      setProjectName(project.name)
      return false
    }
  }, [project.id, project.name])

  const commitProjectNameRef = useRef(commitProjectName)
  commitProjectNameRef.current = commitProjectName

  const persistProject = useCallback(async (opts?: { force?: boolean }) => {
    if (!userId) {
      setSaveError(L.errors.noUserId)
      setSaveState("error")
      return false
    }
    const w = workspaceRef.current
    if (!w) return false

    const payload = prepareMvpProjectDataForSave(buildProjectData(w))
    const key = safeJsonKey(payload)
    if (!key) {
      setSaveState("error")
      setSaveError("프로젝트 데이터가 너무 커서 저장할 수 없습니다. 썸네일을 다시 생성해 주세요.")
      return false
    }
    if (!opts?.force && lastSavedKeyRef.current === key) {
      setSaveState("saved")
      window.setTimeout(() => setSaveState("idle"), 2000)
      return true
    }

    setSaveState("saving")
    setSaveError(null)
    try {
      try {
        await cacheMvpThumbnailGalleryForSave(project.id, w.postEditStudioData?.thumbnailGallery)
      } catch (e) {
        console.warn("[MvpTestView] thumbnail IDB cache failed:", e)
      }
      const updated = await updateMvpTestProject(project.id, { data: payload })
      lastSavedKeyRef.current = key
      onProjectUpdatedRef.current(updated)
      setSaveState("saved")
      window.setTimeout(() => setSaveState("idle"), 2000)
      return true
    } catch (e) {
      setSaveState("error")
      setSaveError(formatSaveError(e))
      return false
    }
  }, [userId, project.id])

  const persistProjectRef = useRef(persistProject)
  persistProjectRef.current = persistProject

  /** ??????(data) ?? ? ?? ?? (???? ? ? ? ?? ??) */
  useEffect(() => {
    if (skipSaveRef.current) {
      skipSaveRef.current = false
      return
    }
    const timer = window.setTimeout(() => {
      void persistProjectRef.current()
    }, 1200)
    return () => window.clearTimeout(timer)
  }, [
    sourceMode,
    directUrlText,
    reprocessUrlText,
    keywordText,
    multiKeyword,
    keywordPairs,
    editPicks,
    analyzedVideoUrl,
    postEditStudio,
    postEditScriptOverrides,
    postEditStudioData,
  ])

  useEffect(() => {
    if (postEditStudio) {
      if (studioPicksKeyRef.current === null) {
        studioPicksKeyRef.current = editPicksKey
      }
    } else {
      studioPicksKeyRef.current = null
    }
  }, [postEditStudio, editPicksKey])

  useEffect(() => {
    if (!postEditStudio) return
    const locked = studioPicksKeyRef.current
    if (locked === null || editPicksKey === locked) return
    setPostEditStudio(null)
    setPostEditScriptOverrides({})
    studioPicksKeyRef.current = null
    if (workspaceRef.current) {
      workspaceRef.current = {
        ...workspaceRef.current,
        postEditStudio: null,
        postEditScriptOverrides: {},
      }
    }
    void persistProjectRef.current({ force: true })
  }, [editPicksKey, postEditStudio])

  const toggleVideoPick = useCallback(async (video: MvpKeywordVideo, platform: MvpKeywordPlatform) => {
    if (platform === "youtube" && !video.videoUrl && !isLikelyPresenterTitle(video.title)) {
      setPickHint("유튜브 영상을 받고 있어요. 1분쯤 걸릴 수 있어요.")
      const { videoUrl, error } = await refreshMvpPickVideoUrl({ videoUrl: "", noteUrl: video.url, title: video.title, platform, video_id: "" })
      setPickHint(videoUrl ? null : error || "유튜브 영상을 받지 못했어요")
      if (!videoUrl) {
        window.setTimeout(() => setPickHint(null), 6000)
        return
      }
      const url = video.url
      video = { ...video, videoUrl }
      setData((prev) => {
        const found = prev && mvpPlatformResult(prev, "youtube")
        if (!prev || !found) return prev
        return withMvpPlatformResult(prev, "youtube", { ...found, videos: found.videos.map((v) => (v.url === url ? { ...v, videoUrl } : v)) })
      })
    }
    if (!video.videoUrl?.trim().startsWith("http")) return
    if (isLikelyPresenterTitle(video.title)) {
      setPickHint(L.errors.presenterPick)
      window.setTimeout(() => setPickHint(null), 3500)
      return
    }
    const key = videoPickKey(video.url, video.videoUrl)
    setEditPicks((prev) => {
      const exists = prev.find((p) => p.key === key)
      if (exists) {
        return prev
          .filter((p) => p.key !== key)
          .map((p, i) => ({ ...p, video_id: `video_${String(i + 1).padStart(3, "0")}` }))
      }
      if (prev.length >= MAX_AUTO_EDIT_VIDEOS) {
        setPickHint(L.errors.maxEdit.replace("{max}", String(MAX_AUTO_EDIT_VIDEOS)))
        window.setTimeout(() => setPickHint(null), 3500)
        return prev
      }
      const urls = normalizeMvpPickUrls({ url: video.url, videoUrl: video.videoUrl })
      return [
        ...prev,
        {
          key,
          video_id: `video_${String(prev.length + 1).padStart(3, "0")}`,
          videoUrl: urls.videoUrl,
          title: video.title,
          noteUrl: urls.noteUrl,
          platform,
        },
      ]
    })
  }, [])

  const clearEditPicks = useCallback(() => {
    setEditPicks([])
    setAutoEditOpen(false)
    setPostEditStudio(null)
    setPostEditScriptOverrides({})
    studioPicksKeyRef.current = null
  }, [])

  const refreshSelectedPickUrls = useCallback(async () => {
    const current = editPicksRef.current
    if (!current.length) return current

    setPickUrlRefreshing(true)
    setPickUrlRefreshMsg("")
    try {
      const result = await refreshExpiredMvpEditPicks(current, setPickUrlRefreshMsg)
      if (result.refreshedCount > 0) {
        setEditPicks(result.picks)
        setPickHint(L.errors.urlRefreshed.replace("{count}", String(result.refreshedCount)))
        window.setTimeout(() => setPickHint(null), 4000)
      }
      if (result.errors.length) {
        const summary =
          result.errors.length === 1
            ? result.errors[0]!
            : L.errors.urlRefreshFail.replace("{first}", result.errors[0]).replace("{rest}", String(result.errors.length - 1))
        setPickHint(summary)
        window.setTimeout(() => setPickHint(null), 6000)
      }
      return result.picks
    } finally {
      setPickUrlRefreshing(false)
      setPickUrlRefreshMsg("")
    }
  }, [])

  useEffect(() => {
    if (pickUrlRefreshForProjectRef.current === project.id) return
    const saved = project.data?.editPicks ?? []
    pickUrlRefreshForProjectRef.current = project.id
    if (!saved.length) return

    void (async () => {
      setPickUrlRefreshing(true)
      try {
        const result = await refreshExpiredMvpEditPicks(saved, setPickUrlRefreshMsg)
        if (result.refreshedCount > 0) {
          setEditPicks(result.picks)
        }
        if (result.refreshedCount > 0 || result.errors.length) {
          const parts: string[] = []
          if (result.refreshedCount > 0) parts.push(L.errors.urlRefreshDone.replace("{count}", String(result.refreshedCount)))
          if (result.errors.length) parts.push(L.errors.urlRefreshErrors.replace("{count}", String(result.errors.length)))
          setPickHint(parts.join(" | "))
          window.setTimeout(() => setPickHint(null), 5000)
        }
      } finally {
        setPickUrlRefreshing(false)
        setPickUrlRefreshMsg("")
      }
    })()
  }, [project.id])

  const handleDirectUrlPicksReady = useCallback(
    (picks: AutoEditPick[], resolved: MvpResolvedUrlItem[]) => {
      setDirectUrlResolved(resolved)
      setEditPicks(picks)
      setPostEditStudio(null)
      setPostEditScriptOverrides({})
      studioPicksKeyRef.current = null
      setErr(null)
      skipSaveRef.current = true
    },
    []
  )

  const handleReprocessPicksReady = useCallback(
    (
      picks: AutoEditPick[],
      resolved: MvpReprocessResolvedItem,
      opts?: { prefetchedBlobs?: Record<string, Blob> }
    ) => {
      setReprocessResolved(resolved)
      setReprocessPrefetchedBlobs(opts?.prefetchedBlobs ?? {})
      setEditPicks(picks)
      setPostEditStudio(null)
      setPostEditScriptOverrides({})
      studioPicksKeyRef.current = null
      setErr(null)
      skipSaveRef.current = true
      setAutoEditOpen(true)
    },
    []
  )

  const switchSourceMode = useCallback((mode: MvpSourceMode) => {
    if (mode === "reprocess" && !MVP_REPROCESS_SOURCE_ENABLED) return
    if (mode === sourceMode) return
    setSourceMode(mode)
    setErr(null)
  }, [sourceMode])

  const applyKeywordsFromVideo = useCallback((keywords: string[]) => {
    const cleaned = keywords.map((k) => k.trim()).filter(Boolean)
    if (!cleaned.length) return
    if (cleaned.length === 1) {
      setMultiKeyword(false)
      setKeywordText(cleaned[0]!)
    } else {
      setMultiKeyword(true)
      setKeywordText(cleaned.join("\n"))
    }
    setKeywordPairs([])
    setData(null)
    clearEditPicks()
    setErr(null)
  }, [clearEditPicks])

  const koInputs = useMemo(
    () =>
      multiKeyword
        ? parseKoKeywordInputs(false, "", keywordText)
        : [keywordText.trim()].filter(Boolean),
    [keywordText, multiKeyword]
  )

  const handleOpenAutoEdit = useCallback(async () => {
    const gemini = localStorage.getItem("shotform_gemini_api_key")?.trim()
    if (gemini) {
      await fetch("/api/shotform/gemini-key", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ apiKey: gemini }),
      }).catch(() => undefined)
    }
    await refreshSelectedPickUrls()
    setAutoEditOpen(true)
  }, [refreshSelectedPickUrls])

  /** 현재 한국어 입력에 맞는 중국어 번역이 준비됐는지 */
  const translationReady = useMemo(() => {
    if (!koInputs.length || !keywordPairs.length) return false
    return koInputs.every((ko) =>
      keywordPairs.some((p) => p.ko === ko && Boolean(p.zh?.trim()))
    )
  }, [koInputs, keywordPairs])

  // 키워드가 바뀌면 번역 무효화 (불러오기 직후는 유지)
  useEffect(() => {
    if (skipTranslateOnceRef.current) {
      skipTranslateOnceRef.current = false
      return
    }
    setKeywordPairs([])
  }, [koInputs])

  const runTranslateToZh = useCallback(async () => {
    setErr(null)
    if (!koInputs.length) {
      setErr(L.errors.keywordRequired)
      return
    }
    const openai = shotformOpenAIKey()
    if (!openai) {
      setErr(L.errors.openaiKey)
      return
    }
    setTranslateLoading(true)
    try {
      const json = await fetchCnKeywordTranslation({
        keywords: koInputs,
        openaiApiKey: openai,
        platform: "xiaohongshu",
      })
      if (!json.pairs?.length) {
        setErr("중국어 번역 결과를 받지 못했습니다.")
        setKeywordPairs([])
        return
      }
      setKeywordPairs(json.pairs)
    } catch (e) {
      setKeywordPairs([])
      setErr(e instanceof Error ? e.message : L.errors.network)
    } finally {
      setTranslateLoading(false)
    }
  }, [koInputs])

  const runSourceSearch = useCallback(async () => {
    setErr(null)
    setData(null)
    clearEditPicks()

    if (!koInputs.length) {
      setErr(L.errors.keywordRequired)
      return
    }

    if (!translationReady) {
      setErr(L.translateFirst)
      return
    }

    const openai = shotformOpenAIKey()
    if (!openai) {
      setErr(L.errors.openaiKey)
      return
    }

    setLoading(true)
    try {
      const pairs = keywordPairs
      const searchQueries = pairs.map((p) => p.zh).filter(Boolean)

      const res = await fetch("/api/shotform/mvp-keyword-source", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          keywords: koInputs,
          keywordPairs: pairs,
          searchQueries,
          openaiApiKey: openai,
          tikhubApiKey: shotformTikhubKey(),
          youtubeApiKey: shotformYoutubeKey(),
        }),
      })
      const json = (await res.json().catch(() => ({}))) as MvpKeywordSourceResult & { error?: string }
      if (!res.ok) {
        setErr(json.error || `${L.errors.sourceFail} (${res.status})`)
        return
      }
      setData(json)
      if (json.keywordPairs?.length) setKeywordPairs(json.keywordPairs)
      skipSaveRef.current = true
    } catch (e) {
      setErr(e instanceof Error ? e.message : L.errors.network)
    } finally {
      setLoading(false)
    }
  }, [koInputs, keywordPairs, translationReady, clearEditPicks])

  const retryPlatform = useCallback(
    async (platform: MvpKeywordPlatform) => {
      if (!data?.searchQueries?.length) {
        setErr(L.errors.searchFirst)
        return
      }

      setRetryErr((prev) => ({ ...prev, [platform]: null }))
      setRetrying((prev) => ({ ...prev, [platform]: true }))

      try {
        const res = await fetch("/api/shotform/mvp-keyword-source", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            keywords: koInputs.length ? koInputs : data.searchQueries,
            keywordPairs: data.keywordPairs,
            searchQueries: data.searchQueries,
            tikhubApiKey: shotformTikhubKey(),
            youtubeApiKey: shotformYoutubeKey(),
            platform,
            ...(platform === "xiaohongshu" ? { maxAttempts: MVP_XHS_PLATFORM_RETRY_MAX } : {}),
          }),
        })
        const json = (await res.json().catch(() => ({}))) as {
          platform?: MvpKeywordPlatform
          result?: MvpPlatformSourceResult
          error?: string
        }
        if (!res.ok || !json.result) {
          throw new Error(json.error || `${L.errors.retryFail} (${res.status})`)
        }

        setData((prev) => {
          if (!prev) return prev
          const next = withMvpPlatformResult(prev, platform, json.result!)
          const counts = MVP_KEYWORD_PLATFORMS.map(
            (p): [string, number] => [PLATFORM_UI[p].badge, mvpPlatformResult(next, p)?.videos.length ?? 0]
          )
          return { ...next, notice: formatSearchRetryNotice(prev.searchQueries, counts) }
        })
        skipSaveRef.current = true
      } catch (e) {
        setRetryErr((prev) => ({ ...prev, [platform]: e instanceof Error ? e.message : L.errors.retryFail }))
      } finally {
        setRetrying((prev) => ({ ...prev, [platform]: false }))
      }
    },
    [data, koInputs]
  )

  const ttsDone = Boolean(postEditStudioData.voiceLineCues?.length)

  const studioPhase = normalizeStudioPhase(postEditStudioData.phase)

  const stepsDone = useMemo(() => {
    const isDirect = sourceMode === "direct_url"
    const isReprocess = sourceMode === "reprocess"
    return {
      s1: isReprocess
        ? reprocessUrlText.trim().length > 0
        : isDirect
          ? directUrlText.trim().length > 0
          : koInputs.length > 0,
      s2: isReprocess
        ? Boolean(reprocessResolved?.videoUrl.startsWith("http"))
        : isDirect
          ? directUrlResolved.some((i) => i.videoUrl.startsWith("http"))
          : keywordPairs.length > 0 || Boolean(data?.searchQueries.length),
      s3: isReprocess || isDirect
        ? editPicks.length > 0
        : Boolean(data && MVP_KEYWORD_PLATFORMS.some((p) => (mvpPlatformResult(data, p)?.videos.length ?? 0) > 0)),
      s4: editPicks.length > 0,
      s5: postEditStudio != null && ttsDone,
      s6: postEditStudio != null && (studioPhase === "script-style" || studioPhase === "thumbnail" || studioPhase === "export"),
      s7: postEditStudio != null && (studioPhase === "thumbnail" || studioPhase === "export"),
      s8: postEditStudio != null && studioPhase === "export",
    }
  }, [
    sourceMode,
    directUrlText,
    reprocessUrlText,
    directUrlResolved,
    reprocessResolved,
    koInputs.length,
    keywordPairs.length,
    data,
    editPicks.length,
    postEditStudio,
    ttsDone,
    studioPhase,
  ])

  /** 결과가 없는 플랫폼은 뒤로 (샤오홍슈가 비면 더우인·TikTok 이 먼저) */
  const platformOrder = useMemo(() => {
    const empty = (p: MvpKeywordPlatform) => Number(!(data && mvpPlatformResult(data, p)?.videos.length))
    return [...MVP_KEYWORD_PLATFORMS].sort((a, b) => empty(a) - empty(b))
  }, [data])

  const pasteCopiedLinks = async () => {
    const say = (text: string) => {
      setPickHint(text)
      window.setTimeout(() => setPickHint(null), 6000)
    }
    const { links, error } = await readCopiedLinks()
    if (error) return say(error)
    setPastingLinks(true)
    try {
      const res = await fetch("/api/shotform/mvp-resolve-urls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ urls: links, tikhubApiKey: shotformTikhubKey() }),
      })
      const json = (await res.json().catch(() => ({}))) as { items?: MvpResolvedUrlItem[]; error?: string }
      const items = json.items ?? []
      const good = items.filter((i) => i.videoUrl.startsWith("http"))
      for (const i of good) {
        const video: MvpKeywordVideo = { platform: i.platform, title: i.title, thumbnail: "", author: "", url: i.noteUrl, contentLength: "short", videoUrl: i.videoUrl, durationSec: null }
        setData((prev) => {
          if (!prev) return prev
          const found = mvpPlatformResult(prev, i.platform) ?? { videos: [], apifyHttpCalls: 0, apifyActor: "", keywordsUsed: [], notice: "" }
          return withMvpPlatformResult(prev, i.platform, { ...found, videos: [video, ...found.videos.filter((v) => v.url !== video.url)] })
        })
        if (!editPicks.some((p) => p.noteUrl === video.url || p.key === videoPickKey(video.url, video.videoUrl))) await toggleVideoPick(video, i.platform)
      }
      const failed = items.find((i) => !i.videoUrl.startsWith("http"))
      if (failed || !good.length) say(failed?.error || json.error || "영상을 가져오지 못했어요. 잠시 뒤 다시 눌러 주세요.")
    } catch {
      say("영상을 가져오지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.")
    } finally {
      setPastingLinks(false)
    }
  }

  const handleStudioReady = useCallback(
    (args: { result: AutoEditJobResult; videoBlobUrl: string | null; videoBlob: Blob | null }) => {
      const studioData: MvpStudioPersistData = {
        phase: "edit",
        editMp4CachedJobId: args.result.jobId || undefined,
        editTtsCachedJobId: args.result.voiceLineCues?.length ? args.result.jobId : undefined,
        voiceLineCues: args.result.voiceLineCues,
        sceneFitEnabled: false,
        selectedVoiceId: args.result.ttsVoiceId,
        chineseMosaicAutoJobId: isPaidRemixMosaicMode(args.result.mosaicMode) ? args.result.jobId : undefined,
        voiceStyle: args.result.ttsVoiceStyle,
        speechSpeed: args.result.voiceLineCues?.[0]?.speed,
      }
      setPostEditScriptOverrides({})
      setPostEditStudioData(studioData)
      setPostEditStudio(args)
      setPostEditStudioOpen(true)
      setPostEditDetailMode(false)
      if (workspaceRef.current) {
        workspaceRef.current = {
          ...workspaceRef.current,
          postEditStudio: args,
          postEditScriptOverrides: {},
          postEditStudioData: studioData,
        }
      }
      setAutoEditOpen(false)
      void persistProjectRef.current({ force: true })
    },
    [editPicks]
  )

  const closePostEditStudio = useCallback(() => {
    setPostEditStudioOpen(false)
    setPostEditDetailMode(false)
    void persistProjectRef.current({ force: true })
  }, [])

  const handleBackToProjects = useCallback(async () => {
    await commitProjectNameRef.current()
    await persistProjectRef.current({ force: true })
    onBackToProjects()
  }, [onBackToProjects])

  return (
    <div className="space-y-6 pb-16">
      <MvpProjectToolbar
        projectName={projectName}
        onProjectNameChange={setProjectName}
        onProjectNameCommit={() => void commitProjectName()}
        saveState={saveState}
        saveError={saveError}
        onSave={() => void (async () => {
          await commitProjectName()
          await persistProject({ force: true })
        })()}
        onBackToProjects={() => void handleBackToProjects()}
      />

      <StudioPageHeader
        icon={Zap}
        title={projectName}
        editableTitle={{
          value: projectName,
          onChange: setProjectName,
          onCommit: () => void commitProjectName(),
        }}
      />

      <StudioPageCard>
        <p className={studio.label}>{L.sourceFind}</p>

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => switchSourceMode("keyword")}
            disabled={loading}
            className={cn(
              "rounded-lg border px-3 py-2 text-sm transition",
              sourceMode === "keyword" ? studio.btnTabActive : studio.btnTabIdle
            )}
          >
            {L.tabKeyword}
          </button>
          <button
            type="button"
            onClick={() => switchSourceMode("direct_url")}
            disabled={loading}
            className={cn(
              "rounded-lg border px-3 py-2 text-sm transition",
              sourceMode === "direct_url" ? studio.btnTabActive : studio.btnTabIdle
            )}
          >
            {L.tabDirectUrl}
          </button>
          {MVP_REPROCESS_SOURCE_ENABLED ? (
            <button
              type="button"
              onClick={() => switchSourceMode("reprocess")}
              disabled={loading}
              className={cn(
                "rounded-lg border px-3 py-2 text-sm transition",
                sourceMode === "reprocess" ? studio.btnTabActive : studio.btnTabIdle
              )}
            >
              {L.tabReprocess}
            </button>
          ) : null}
        </div>

        {sourceMode === "keyword" ? (
          <>
            <MvpVideoUrlKeywordPanel
              disabled={loading}
              onApplyKeywords={applyKeywordsFromVideo}
              onAnalyzedUrl={setAnalyzedVideoUrl}
            />

            <p className="mt-4 text-xs text-slate-500">{L.keywordHint}</p>

            <label className="mt-3 flex items-center gap-2 text-sm text-slate-300">
              <input
                type="checkbox"
                checked={multiKeyword}
                onChange={(e) => setMultiKeyword(e.target.checked)}
                disabled={loading}
              />
              <span>{L.multiKeyword}</span>
            </label>

            {multiKeyword ? (
              <textarea
                value={keywordText}
                onChange={(e) => setKeywordText(e.target.value)}
                rows={3}
                disabled={loading}
                placeholder={L.multiKeywordPlaceholder}
                className="mt-3 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm text-white"
              />
            ) : (
              <input
                type="text"
                value={keywordText}
                onChange={(e) => setKeywordText(e.target.value)}
                disabled={loading}
                placeholder={L.keywordPlaceholder}
                className="mt-3 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm text-white"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !loading && !translateLoading) {
                    if (translationReady) void runSourceSearch()
                    else void runTranslateToZh()
                  }
                }}
              />
            )}

            {translateLoading ? (
              <p className="mt-2 text-xs text-slate-500">{L.translating}</p>
            ) : keywordPairs.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-2">
                {keywordPairs.map((p) => (
                  <span
                    key={`${p.ko}:${p.zh}`}
                    className="rounded-lg border border-violet-500/25 bg-violet-950/20 px-2 py-1 text-xs text-violet-100"
                  >
                    {p.ko} {"->"} <span className="font-medium text-amber-200">{p.zh}</span>
                  </span>
                ))}
              </div>
            ) : !shotformOpenAIKey() ? (
              <p className="mt-2 text-xs text-amber-400/90">{L.openaiKeyHint}</p>
            ) : null}

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={loading || translateLoading || !koInputs.length}
                onClick={() => void runTranslateToZh()}
                className={cn(
                  studio.btnGhost,
                  "inline-flex items-center gap-2 rounded-xl border border-violet-500/40 px-4 py-2 text-sm font-medium text-violet-100 disabled:opacity-50"
                )}
              >
                {translateLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {L.translating}
                  </>
                ) : (
                  <>
                    <Languages className="h-4 w-4" />
                    {L.translateBtn}
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={loading || translateLoading || !translationReady}
                onClick={() => void runSourceSearch()}
                className={cn(
                  studio.btnPrimary,
                  "inline-flex items-center gap-2 px-4 py-2 text-sm font-medium disabled:opacity-50"
                )}
                title={!translationReady ? L.translateFirst : undefined}
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {L.searching}
                  </>
                ) : (
                  <>
                    <Search className="h-4 w-4" />
                    {L.searchBtn}
                  </>
                )}
              </button>
            </div>
          </>
        ) : sourceMode === "direct_url" ? (
          <>
            <p className="mt-3 text-xs text-slate-500">{L.directUrlHint}</p>
            <MvpDirectUrlPickPanel
              disabled={loading}
              urlText={directUrlText}
              onUrlTextChange={setDirectUrlText}
              resolved={directUrlResolved}
              onResolvedChange={setDirectUrlResolved}
              onPicksReady={handleDirectUrlPicksReady}
              onPicksClear={() => {
                setEditPicks([])
                setAutoEditOpen(false)
              }}
              onError={setErr}
            />
          </>
        ) : MVP_REPROCESS_SOURCE_ENABLED && sourceMode === "reprocess" ? (
          <>
            <p className="mt-3 text-xs text-slate-500">{L.reprocessHint}</p>
            <MvpReprocessUrlPanel
              disabled={loading}
              urlText={reprocessUrlText}
              onUrlTextChange={setReprocessUrlText}
              resolved={reprocessResolved}
              onResolvedChange={setReprocessResolved}
              onPicksReady={handleReprocessPicksReady}
              onPicksClear={() => {
                setEditPicks([])
                setAutoEditOpen(false)
              }}
              onError={setErr}
            />
          </>
        ) : null}

        {err ? <p className="mt-3 text-sm text-red-300">{err}</p> : null}
        {sourceMode === "keyword" && data?.notice ? (
          <p className="mt-3 text-xs text-violet-200/80">{data.notice}</p>
        ) : null}
      </StudioPageCard>

      {sourceMode === "keyword" && loading ? (
        <StudioPageCard className="overflow-hidden p-0">
          <MvpSourceCollectLoading caption={L.sourceLoading} />
        </StudioPageCard>
      ) : null}

      {sourceMode === "direct_url" && editPicks.length > 0 ? (
        <StudioPageCard className="bg-white/[0.02]">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8">
            <StepBadge done={stepsDone.s1} n={1} label={L.steps.urlInput} />
            <StepBadge done={stepsDone.s2} n={2} label={L.steps.urlResolve} />
            <StepBadge done={stepsDone.s3} n={3} label={formatVideoPickLabel(editPicks.length, MAX_AUTO_EDIT_VIDEOS)} />
            <StepBadge done={stepsDone.s4} n={4} label={L.steps.aiEdit} />
            <StepBadge done={stepsDone.s5} n={5} label={L.steps.videoEdit} />
            <StepBadge done={stepsDone.s6} n={6} label={L.steps.scriptSubtitle} />
            <StepBadge done={stepsDone.s7} n={7} label={L.steps.thumbnail} />
            <StepBadge done={stepsDone.s8} n={8} label={L.steps.export} />
          </div>
          <p className="mt-2 text-xs text-slate-500">
            {L.footer.direct.replace("{count}", String(editPicks.length))}
          </p>
        </StudioPageCard>
      ) : null}

      {MVP_REPROCESS_SOURCE_ENABLED && sourceMode === "reprocess" && editPicks.length > 0 ? (
        <StudioPageCard className="bg-white/[0.02]">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8">
            <StepBadge done={stepsDone.s1} n={1} label={L.steps.urlInput} />
            <StepBadge done={stepsDone.s2} n={2} label={L.steps.urlResolve} />
            <StepBadge done={stepsDone.s3} n={3} label={formatVideoPickLabel(editPicks.length, MAX_AUTO_EDIT_VIDEOS)} />
            <StepBadge done={stepsDone.s4} n={4} label={L.steps.aiEdit} />
            <StepBadge done={stepsDone.s5} n={5} label={L.steps.videoEdit} />
            <StepBadge done={stepsDone.s6} n={6} label={L.steps.scriptSubtitle} />
            <StepBadge done={stepsDone.s7} n={7} label={L.steps.thumbnail} />
            <StepBadge done={stepsDone.s8} n={8} label={L.steps.export} />
          </div>
          <p className="mt-2 text-xs text-slate-500">{L.footer.reprocess}</p>
        </StudioPageCard>
      ) : null}

      {sourceMode === "keyword" && data ? (
        <>
          <StudioPageCard className="bg-white/[0.02]">
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8">
              <StepBadge done={stepsDone.s1} n={1} label={L.steps.keywordInput} />
              <StepBadge done={stepsDone.s2} n={2} label={L.steps.zhConvert} />
              <StepBadge done={stepsDone.s3} n={3} label={L.steps.sourceSearch} />
              <StepBadge done={stepsDone.s4} n={4} label={formatVideoPickLabel(editPicks.length, MAX_AUTO_EDIT_VIDEOS)} />
              <StepBadge done={stepsDone.s5} n={5} label={L.steps.aiEdit} />
              <StepBadge done={stepsDone.s6} n={6} label={L.steps.videoEdit} />
              <StepBadge done={stepsDone.s7} n={7} label={L.steps.scriptSubtitle} />
              <StepBadge done={stepsDone.s8} n={8} label={L.steps.export} />
            </div>
            <p className="mt-2 text-xs text-slate-500">
              {L.footer.keyword.replace("{max}", String(MAX_AUTO_EDIT_VIDEOS))}
            </p>
          </StudioPageCard>

          <div className="grid gap-6 xl:grid-cols-2">
            {platformOrder.map((platform) => (
              <PlatformResultSection
                key={platform}
                platform={platform}
                result={mvpPlatformResult(data, platform)}
                keyword={data.searchQueries[0]}
                retrying={Boolean(retrying[platform])}
                retryError={retryErr[platform] ?? null}
                onRetry={() => void retryPlatform(platform)}
                onPasteLinks={() => void pasteCopiedLinks()}
                pasting={pastingLinks}
                editPickKeys={editPickKeys}
                onToggleVideoPick={toggleVideoPick}
              />
            ))}
          </div>
        </>
      ) : null}

      {pickHint ? (
        <p className="fixed bottom-24 left-1/2 z-30 max-w-md -translate-x-1/2 rounded-lg border border-amber-500/40 bg-amber-950/95 px-3 py-2 text-center text-xs text-amber-100 shadow-lg">
          {pickHint}
        </p>
      ) : null}

      {(editPicks.length > 0 || v2RemixProjectId || postEditStudio) ? (
        <MvpEditPicksBar
          picks={editPicks}
          editComplete={v2HasOutput || Boolean(v2RemixProjectId)}
          urlRefreshing={pickUrlRefreshing}
          urlRefreshMsg={pickUrlRefreshMsg}
          onClearPicks={clearEditPicks}
          onRefreshUrls={() => void refreshSelectedPickUrls()}
          onOpenAutoEdit={() => void handleOpenAutoEdit()}
          v2Picture={v2HasOutput}
          onOpenEditor={() => void handleOpenAutoEdit()}
        />
      ) : null}

      <MvpV2RemixWorkspace
        projectName={projectName}
        sourceKeywords={koInputs}
        open={autoEditOpen && editPicks.length > 0}
        onOpenChange={(open) => {
          setAutoEditOpen(open)
          if (!open) setReprocessPrefetchedBlobs({})
        }}
        picks={editPicks}
        projectId={project.id}
        v2ProjectId={v2RemixProjectId}
        onV2ProjectIdChange={(nextV2Id) => {
          setV2RemixProjectId(nextV2Id)
          if (workspaceRef.current) {
            workspaceRef.current = { ...workspaceRef.current, v2RemixProjectId: nextV2Id }
          }
          void persistProjectRef.current({ force: true })
        }}
        onV2OutputStateChange={setV2HasOutput}
        initialPrefetchedBlobs={reprocessPrefetchedBlobs}
      />
    </div>
  )
}
