/**
 * AI 쇼핑숏폼 프로젝트 저장용 — 본문에 들어 있는 파일(blob:/data:)을 저장소 주소로 바꾼다.
 * 파일째 저장하면 배포 서버 요청 한도(약 4.5MB)에 걸려 저장이 거절되고,
 * blob: 주소는 새로고침하면 사라져 복원할 수 없다.
 */

/** 배포 서버 요청 한도(약 4.5MB)보다 조금 작게 잡은 저장 가능 크기 */
export const MAX_PROJECT_SAVE_BYTES = 4 * 1024 * 1024

/** 아이콘처럼 아주 작은 data: 주소는 그대로 둔다 */
const INLINE_KEEP_CHARS = 2048

const UPLOAD_TIMEOUT_MS = 3 * 60 * 1000

/** 사용자에게 그대로 보여 줘도 되는 저장 오류 */
export class ProjectSaveError extends Error {}

export type InlineMediaResult<T> = {
  data: T
  /** 올리지 못한 파일 수 (다시 시도하면 될 수 있음) */
  failed: number
  /** 브라우저에서 이미 사라진 파일 수 (다시 시도해도 안 됨) */
  lost: number
}

function needsUpload(value: string): boolean {
  if (value.startsWith("blob:")) return true
  return /^data:(image|video|audio)\//i.test(value) && value.length > INLINE_KEEP_CHARS
}

function mapStrings(value: unknown, fn: (text: string) => string): unknown {
  if (typeof value === "string") return fn(value)
  if (Array.isArray(value)) return value.map((item) => mapStrings(item, fn))
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, mapStrings(item, fn)])
    )
  }
  return value
}

export function mediaKindOf(mime: string): "image" | "clip" | "tts" {
  if (mime.startsWith("image/")) return "image"
  if (mime.startsWith("video/")) return "clip"
  return "tts"
}

/**
 * 같은 파일은 한 번만 올리고, cache(원본 주소 → 저장소 주소)로 다음 저장 때도 다시 올리지 않는다.
 * 올리지 못한 data: 는 그대로 남기고(작으면 저장 가능), blob: 은 복원할 수 없으므로 비운다.
 */
export async function replaceInlineMedia<T>(
  data: T,
  upload: (blob: Blob) => Promise<string>,
  cache: Map<string, string>
): Promise<InlineMediaResult<T>> {
  const pending = new Set<string>()
  mapStrings(data, (text) => {
    if (needsUpload(text) && !cache.has(text)) pending.add(text)
    return text
  })

  let failed = 0
  let lost = 0
  const queue = [...pending]
  const worker = async () => {
    for (let source = queue.shift(); source !== undefined; source = queue.shift()) {
      const blob = await fetch(source).then((r) => r.blob()).catch(() => null)
      if (!blob?.size) {
        lost += 1
        continue
      }
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        // 멈춘 업로드 하나가 뒤의 저장을 모두 막지 않게 한다
        const timeout = new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("업로드 시간 초과")), UPLOAD_TIMEOUT_MS)
        })
        cache.set(source, await Promise.race([upload(blob), timeout]))
      } catch (error) {
        failed += 1
        console.error("[Shopping] 프로젝트 파일 업로드 실패:", error)
      } finally {
        clearTimeout(timer)
      }
    }
  }
  await Promise.all([worker(), worker(), worker()])

  return {
    data: mapStrings(data, (text) => {
      if (!needsUpload(text)) return text
      return cache.get(text) ?? (text.startsWith("blob:") ? "" : text)
    }) as T,
    failed,
    lost,
  }
}

/** 예전 저장분에 남은 blob: 주소는 이미 사라진 파일이라 비운다 */
export function dropDeadBlobUrls<T>(data: T): T {
  return mapStrings(data, (text) => (text.startsWith("blob:") ? "" : text)) as T
}

export function assertProjectSaveSize(data: unknown): void {
  const bytes = new TextEncoder().encode(JSON.stringify(data)).length
  if (bytes <= MAX_PROJECT_SAVE_BYTES) return
  throw new ProjectSaveError(
    `저장할 내용이 너무 큽니다 (${(bytes / 1024 / 1024).toFixed(1)}MB). 이미지·썸네일을 저장소에 올리지 못했을 수 있습니다. 인터넷 연결을 확인하고 잠시 뒤 다시 저장해 주세요.`
  )
}

/** 배포 환경에서는 서버 오류 문구가 가려지므로, 아는 오류만 그대로 보여 준다 */
export function describeProjectSaveError(error: unknown): string {
  if (error instanceof ProjectSaveError) return error.message
  return "서버에 저장하지 못했습니다. 인터넷 연결과 로그인 상태를 확인하고 다시 시도해 주세요."
}
