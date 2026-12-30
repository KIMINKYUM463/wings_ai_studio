/** 제미나이 음성 실패 이유. 서버(이유 뽑기)와 브라우저(쉬운 말로 바꾸기)가 같이 씀 */

export type GeminiVoiceFailure = {
  status: number
  daily: boolean
  /** 무료 등급 한도에 걸림 */
  free?: boolean
  /** 하루 한도 횟수 */
  limit?: number
  /** 이만큼 기다리면 풀림 (초) */
  retrySec?: number
}

type QuotaViolation = { quotaId?: string; quotaMetric?: string; quotaValue?: string | number }

/** 구글 오류 답에서 어떤 한도인지 찾음. 분당 한도는 잠시 기다리면 풀리지만 하루 한도는 아님 */
export function geminiVoiceFailure(status: number, body: unknown): GeminiVoiceFailure {
  if (status !== 429) return { status, daily: false }
  const raw = (body as { details?: unknown } | null | undefined)?.details
  const details = (Array.isArray(raw) ? raw : []) as { violations?: QuotaViolation[]; retryDelay?: string }[]
  const perDay = /per_?day/i
  const daily = perDay.test(JSON.stringify(body ?? ""))
  const violations = details.flatMap((d) => (Array.isArray(d?.violations) ? d.violations : []))
  // 토큰 한도는 횟수가 아니라서 「N회」로 보여 주지 않음
  const requests = violations.find((v) => perDay.test(`${v.quotaId} ${v.quotaMetric}`) && /request/i.test(`${v.quotaId} ${v.quotaMetric}`))
  const limit = Number(requests?.quotaValue)
  const retrySec = Math.ceil(parseFloat(details.find((d) => typeof d?.retryDelay === "string")?.retryDelay ?? ""))
  return {
    status,
    daily,
    ...(/free_?tier/i.test(JSON.stringify(body ?? "")) ? { free: true } : {}),
    ...(limit > 0 ? { limit } : {}),
    ...(!daily && retrySec > 0 ? { retrySec } : {}),
  }
}

/** 하루 한도가 풀리는 한국 시각. 미국 서부 자정이라 겨울 오후 5시, 여름 오후 4시 */
function dailyResetKst(now: Date): string {
  const hourIn = (timeZone: string) => Number(new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", hourCycle: "h23" }).format(now))
  const kst = hourIn("Asia/Seoul")
  const reset = (kst - hourIn("America/Los_Angeles") + 24) % 24
  return `${kst >= reset ? "내일 " : ""}오후 ${reset - 12}시`
}

/** @param resumes 다시 누르면 이미 만든 장면을 건너뛰는 화면인지 */
export function geminiQuotaMessage(f: GeminiVoiceFailure, resumes = false, now = new Date()): string {
  if (f.free) return "지금 넣은 Gemini 키는 무료 한도로 쓰이고 있어요.\n결제를 등록했다면, 그 결제가 연결된 프로젝트에서 만든 키인지 확인해 주세요."
  if (f.daily)
    return [
      `오늘 쓸 수 있는 Gemini 음성 횟수를 다 썼어요${f.limit ? ` (하루 ${f.limit}회)` : ""}.`,
      `${dailyResetKst(now)} 이후에 다시 눌러 주세요.${resumes ? " 이미 만든 장면은 그대로 두고 나머지만 이어서 만들어요." : ""}`,
      "급하면 타입캐스트나 일레븐랩스 목소리를 골라 주세요.",
    ].join("\n")
  if (f.retrySec) return `음성 요청이 잠깐 몰렸어요.\n${f.retrySec}초 뒤에 다시 눌러 주세요.${resumes ? " 이미 만든 장면은 그대로 있어요." : ""}`
  return "Gemini 사용 한도에 걸렸어요.\n잠시 뒤 다시 눌러 주세요. 계속 안 되면 Google AI Studio에서 사용량과 크레딧 잔액을 확인해 주세요."
}

export class GeminiVoiceError extends Error {
  readonly status: number
  readonly daily: boolean
  readonly failure: GeminiVoiceFailure
  constructor(message: string, failure: GeminiVoiceFailure) {
    super(message)
    this.name = "GeminiVoiceError"
    this.status = failure.status
    this.daily = failure.daily
    this.failure = failure
  }
  get quota() {
    return this.status === 429
  }
  /** 음성 서버가 이유 없이 끊김 (서버 교체 중 등) */
  get offline() {
    return this.status === 0
  }
}

const MAX_LIMIT_WAITS = 3

/**
 * 분당 한도에 걸리면 구글이 알려 준 시간만큼 기다렸다가 다시 요청함 (한 문장에 세 번까지).
 * 하루 한도와 다른 오류는 기다려도 안 풀리므로 바로 던짐.
 * @param onWait 기다리는 동안 1초쯤마다 남은 초를 받음. false 를 돌려주면 그만 기다리고 오류를 던짐
 */
export async function retryMinuteLimit<T>(run: () => Promise<T>, onWait?: (leftSec: number) => boolean | void): Promise<T> {
  for (let waits = 0; ; waits += 1) {
    try {
      return await run()
    } catch (e) {
      if (!(e instanceof GeminiVoiceError) || !e.quota || e.daily || waits === MAX_LIMIT_WAITS) throw e
      // 예전 서버는 시간을 안 알려 줌. 분당 한도라 60초면 풀림
      const until = Date.now() + (Math.min(e.failure.retrySec ?? 30, 60) + 1) * 1000
      for (let left = until - Date.now(); left > 0; left = until - Date.now()) {
        if (onWait?.(Math.ceil(left / 1000)) === false) throw e
        await new Promise((r) => setTimeout(r, Math.min(1000, left)))
      }
    }
  }
}

/** 이미 만든 장면을 건너뛰는 화면에서, 한도 안내에 그 말을 덧붙임 */
export function resumableQuotaError(e: unknown): unknown {
  return e instanceof GeminiVoiceError && e.quota ? new GeminiVoiceError(geminiQuotaMessage(e.failure, true), e.failure) : e
}

/** 음성 서버 답을 사용자가 풀 수 있는 말로. 예전 서버는 이유를 글로만 주므로 글에서도 찾음 */
export function readGeminiVoiceError(httpStatus: number, data: Partial<GeminiVoiceFailure> & { error?: string }): GeminiVoiceError {
  const raw = data.error?.trim() ?? ""
  if (!raw) return new GeminiVoiceError(`음성 서버와 잠깐 연결이 끊겼어요. 1분 뒤 다시 눌러 주세요. (${httpStatus})`, { status: 0, daily: false })
  const status = data.status ?? Number(raw.match(/Gemini TTS 오류 (\d+)/)?.[1] ?? httpStatus)
  const daily = Boolean(data.daily)
  const failure: GeminiVoiceFailure = { status, daily, free: data.free, limit: data.limit, retrySec: data.retrySec }
  const fail = (message: string) => new GeminiVoiceError(message, failure)
  if (status === 429) return fail(geminiQuotaMessage(failure))
  if (/API key not valid|API key expired|API_KEY_INVALID/i.test(raw)) return fail("Gemini API 키가 맞지 않아요. 설정에서 키를 다시 확인해 주세요.")
  if (status === 403) return fail("이 Gemini API 키로는 음성을 만들 수 없어요. Google AI Studio에서 키를 확인해 주세요. (403)")
  if (status === 500 || status === 503) return fail(`구글 음성 서비스가 잠시 불안정해요. 조금 뒤 다시 눌러 주세요. (${status})`)
  return fail(raw)
}
