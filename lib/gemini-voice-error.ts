/** 제미나이 음성 실패 이유. 서버(이유 뽑기)와 브라우저(쉬운 말로 바꾸기)가 같이 씀 */

export type GeminiVoiceFailure = { status: number; daily: boolean }

/** 구글 오류 답에서 하루 한도인지 찾음. 분당 한도는 잠시 기다리면 풀리지만 하루 한도는 아님 */
export function geminiVoiceFailure(status: number, body: unknown): GeminiVoiceFailure {
  return { status, daily: status === 429 && /per_?day/i.test(JSON.stringify(body ?? "")) }
}

export class GeminiVoiceError extends Error {
  readonly status: number
  readonly daily: boolean
  constructor(message: string, failure: GeminiVoiceFailure) {
    super(message)
    this.name = "GeminiVoiceError"
    this.status = failure.status
    this.daily = failure.daily
  }
  get quota() {
    return this.status === 429
  }
  /** 음성 서버가 이유 없이 끊김 (서버 교체 중 등) */
  get offline() {
    return this.status === 0
  }
}

/** 음성 서버 답을 사용자가 풀 수 있는 말로. 예전 서버는 이유를 글로만 주므로 글에서도 찾음 */
export function readGeminiVoiceError(httpStatus: number, data: { error?: string; status?: number; daily?: boolean }): GeminiVoiceError {
  const raw = data.error?.trim() ?? ""
  if (!raw) return new GeminiVoiceError(`음성 서버와 잠깐 연결이 끊겼어요. 1분 뒤 다시 눌러 주세요. (${httpStatus})`, { status: 0, daily: false })
  const status = data.status ?? Number(raw.match(/Gemini TTS 오류 (\d+)/)?.[1] ?? httpStatus)
  const daily = Boolean(data.daily)
  const fail = (message: string) => new GeminiVoiceError(message, { status, daily })
  if (status === 429)
    return fail(
      daily
        ? "오늘 쓸 수 있는 제미나이 음성 한도를 다 썼어요. 한국 시간 오후 5시(여름에는 4시)가 지나면 다시 만들 수 있어요. (429)"
        : "제미나이 음성 한도를 넘었어요. 1~2분 뒤 다시 눌러 주세요. 계속 안 되면 오늘 한도를 다 쓴 것이라 오후 5시 이후에 풀려요. (429)"
    )
  if (/API key not valid|API key expired|API_KEY_INVALID/i.test(raw)) return fail("Gemini API 키가 맞지 않아요. 설정에서 키를 다시 확인해 주세요.")
  if (status === 403) return fail("이 Gemini API 키로는 음성을 만들 수 없어요. Google AI Studio에서 키를 확인해 주세요. (403)")
  if (status === 500 || status === 503) return fail(`구글 음성 서비스가 잠시 불안정해요. 조금 뒤 다시 눌러 주세요. (${status})`)
  return fail(raw)
}
