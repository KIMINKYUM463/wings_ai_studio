export type SabangVideo = {
  id: string
  url: string
  title: string
  author?: string
  thumbnail?: string
  /** 초 */
  duration?: number
  directUrls: string[]
}

/** 까닭을 사용자에게 그대로 보여 줄 실패 */
export class SabangError extends Error {}

/** Next 는 API 길마다 모듈을 따로 만들 수 있어, 크롬 창과 기억은 프로세스에 하나만 둔다 */
export function shared<T>(name: string, make: () => T): T {
  const g = globalThis as unknown as { __sabang?: Record<string, unknown> }
  const box = (g.__sabang ??= {})
  return (box[name] ??= make()) as T
}
