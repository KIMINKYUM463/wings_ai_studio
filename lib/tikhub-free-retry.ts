/**
 * TikHub 400 은 "요금 없음, 다시 시도하세요" 라는 뜻이다. 그래서 400 일 때만 잠깐 쉬고 다시 시도한다.
 * 키(401·403)·잔액(402)·서버(5xx) 오류는 요금이 나갔을 수 있거나 다시 해도 같아서 바로 던진다.
 */
export const isFree400 = (e: unknown): boolean => (e as { status?: unknown } | null)?.status === 400

export async function retryFree400<T>(run: () => Promise<T>, tries = 3, waitMs = 1500): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run()
    } catch (e) {
      if (!isFree400(e) || attempt >= tries) throw e
      await new Promise((r) => setTimeout(r, waitMs * attempt))
    }
  }
}

/** 여러 플랫폼 검색 중 일부가 실패해도 성공한 결과는 살린다. 전부 실패했을 때만 첫 오류를 던진다 */
export async function keepSuccessful<T>(jobs: Promise<T>[], onFail?: (e: unknown) => void): Promise<T[]> {
  const settled = await Promise.allSettled(jobs)
  const ok = settled.flatMap((s) => (s.status === "fulfilled" ? [s.value] : []))
  const failed = settled.flatMap((s) => (s.status === "rejected" ? [s.reason as unknown] : []))
  failed.forEach((e) => onFail?.(e))
  if (!ok.length && failed.length) throw failed[0]
  return ok
}
