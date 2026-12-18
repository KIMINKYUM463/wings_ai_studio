import { createHmac, timingSafeEqual } from 'node:crypto';
import { headers } from 'next/headers';
import { requireStoryUser } from '@/lib/story-shopping-security';

/**
 * 클라우드 PC(여러 수강생 공용)에서 돌 때만 켠다 (WINGS_V2_MULTI_USER=1).
 * 내 PC(npm run dev)에서는 꺼져 있어 예전처럼 혼자 쓰는 방식 그대로다.
 */
export const MULTI_USER = process.env.WINGS_V2_MULTI_USER === '1';

/** 지금 처리 중인 요청의 헤더 값. 요청 밖(스크립트 등)이면 빈 문자열.
 *  뒤에서 계속 도는 작업도 시작한 요청의 문맥을 이어받으므로 같은 값을 읽는다. */
export function requestHeader(name: string): string {
  try {
    return headers().get(name)?.trim() ?? '';
  } catch {
    return '';
  }
}

/** 브라우저가 요청마다 실어 보내는 수강생 본인의 API 키 */
export const BROWSER_KEY_HEADERS = {
  gemini: 'x-wings-gemini-key',
  tikhub: 'x-wings-tikhub-key',
  youtube: 'x-wings-youtube-key',
  typecast: 'x-wings-typecast-key',
  elevenlabs: 'x-wings-elevenlabs-key',
} as const;

/** 공용 모드에서 지금 요청한 수강생 id (카카오 로그인 확인). 혼자 쓰는 모드면 null */
export async function currentOwnerId(): Promise<string | null> {
  if (!MULTI_USER) return null;
  return liteOwnerId() ?? (await requireStoryUser()).userId;
}

/**
 * 윙스팜AI Lite(무료판) 고객: 카카오 로그인이 없어서 Lite 서버가 브라우저별 고객 ID 와 그 서명을 붙여 보낸다.
 * 서명 비밀값(LITE_ENGINE_SECRET)은 Lite 서버와 이 엔진만 알아서, 브라우저가 헤더를 꾸며도 통과하지 못한다.
 */
function liteOwnerId(): string | null {
  const secret = process.env.LITE_ENGINE_SECRET?.trim();
  const owner = requestHeader('x-wings-lite-owner');
  const sig = requestHeader('x-wings-lite-sig');
  if (!secret || !owner || !sig || !/^[0-9a-f-]{36}$/.test(owner)) return null;
  const expected = createHmac('sha256', secret).update(`lite:${owner}`).digest('hex');
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  return `lite-${owner}`;
}
