/**
 * 유튜브를 어느 길로 받을지 정한다: 서버 직접 → 우회 주소(프록시).
 * 막힌 길은 잠시 쉬게 하고, 서버 전체에서 한 번에 하나씩 간격을 두고 받아 다시 막히는 것을 줄인다.
 * (테스트에서 바로 불러 쓰도록 다른 모듈을 import 하지 않는다)
 */

const MIN = 60_000;
/** 서버 IP 는 돈이 안 들고 하나뿐이라 짧게, 우회 주소는 여러 개라 길게 쉰다 */
const DIRECT_REST_MS = 15 * MIN;
const PROXY_REST_MS = 60 * MIN;
const PROXY_AUTH_REST_MS = 6 * 60 * MIN;
/** 영상 하나에 쓰는 우회 주소 수 */
const MAX_PROXIES = 3;
/** 이 시간이 지나면 새 길을 더 시도하지 않는다 (뒤에서 기다리는 다른 수강생이 있다) */
const GIVE_UP_MS = 4 * MIN;
/** yt-dlp 공식 문서 권장 간격 5~10초 */
const GAP_MIN_MS = 5_000;
const GAP_MAX_MS = 10_000;

/** blocked: 유튜브가 이 IP 를 막음 · proxy: 우회 주소 고장 · gone: 영상 자체를 못 받음 · other: 그 밖 */
export type YoutubeFailure = 'blocked' | 'proxy' | 'gone' | 'other';

export function classifyYoutubeError(message: string): YoutubeFailure {
  if (/not a bot|HTTP Error 429|content isn.t available, try again later/i.test(message)) return 'blocked';
  if (/unable to connect to proxy|tunnel connection failed|407 proxy|ProxyError/i.test(message)) return 'proxy';
  if (/private video|video has been removed|no longer available|members-only|confirm your age/i.test(message)) return 'gone';
  return 'other';
}

/** 로그에 우회 주소의 아이디·비밀번호가 남지 않게 가린다 */
export const maskProxy = (text: string) => text.replace(/\/\/[^@\s/]+@/g, '//***@');

type State = { restUntil: Map<string, number>; queue: Promise<unknown>; lastEnd: number };
export const newRouteState = (): State => ({ restUntil: new Map(), queue: Promise.resolve(), lastEnd: 0 });

// API 라우트마다 모듈이 따로 묶여도 한 줄로 서도록 globalThis 에 둔다
const g = globalThis as unknown as { __wingsYoutubeRoute?: State };
const shared = () => (g.__wingsYoutubeRoute ??= newRouteState());

/** 지금 시도할 길. 빈 문자열은 서버 직접, 나머지는 우회 주소. 쉬는 중인 길은 뺀다 */
export function pickRoutes(proxies: string[], state: State, now = Date.now()): string[] {
  const awake = (r: string) => (state.restUntil.get(r) ?? 0) <= now;
  const pool = proxies.filter(awake);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  return [...(awake('') ? [''] : []), ...pool.slice(0, MAX_PROXIES)];
}

export class YoutubeDownloadError extends Error {
  readonly kind: YoutubeFailure;
  constructor(kind: YoutubeFailure) {
    super(
      kind === 'gone' ? '비공개·삭제·연령 제한 영상이라 받을 수 없어요'
        : kind === 'other' ? '유튜브 영상을 받지 못했어요. 잠시 후 「다시 받기」를 눌러 주세요.'
          : '유튜브가 잠시 접속을 막았어요. 15분쯤 뒤에 「다시 받기」를 눌러 주세요.',
    );
    this.kind = kind;
  }
}

type Options = {
  /** 여러 수강생이 함께 쓰는 서버: 한 번에 하나씩, 간격을 두고 받는다 */
  paced: boolean;
  state?: State;
  now?: () => number;
  sleep?: (ms: number) => Promise<unknown>;
  log?: (message: string) => void;
};

/** 길을 차례로 바꿔 가며 받는다. 전부 실패하면 YoutubeDownloadError */
export async function downloadByRoutes<T>(proxies: string[], attempt: (proxy: string) => Promise<T>, opts: Options): Promise<T> {
  const state = opts.state ?? shared();
  const now = opts.now ?? Date.now;
  const sleep = opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const log = opts.log ?? ((m: string) => console.error(m));

  const run = async (): Promise<T> => {
    const start = now();
    let kind: YoutubeFailure = 'blocked';
    for (const route of pickRoutes(proxies, state, start)) {
      if (now() - start > GIVE_UP_MS) break;
      try {
        return await attempt(route);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        kind = classifyYoutubeError(message);
        log(`[v2 youtube] ${route ? `우회 주소 ${proxies.indexOf(route) + 1}번` : '서버 직접'} 실패(${kind}): ${maskProxy(message)}`);
        if (kind === 'gone') break;
        if (kind === 'blocked') state.restUntil.set(route, now() + (route ? PROXY_REST_MS : DIRECT_REST_MS));
        if (kind === 'proxy' && route) state.restUntil.set(route, now() + PROXY_AUTH_REST_MS);
      }
    }
    throw new YoutubeDownloadError(kind);
  };
  if (!opts.paced) return run();

  const turn = state.queue.then(async () => {
    // 모든 길이 쉬는 중이면 유튜브에 접속하지 않으므로 기다리지 않고 바로 알린다
    if (pickRoutes(proxies, state, now()).length) {
      const gap = GAP_MIN_MS + Math.random() * (GAP_MAX_MS - GAP_MIN_MS);
      const wait = state.lastEnd + gap - now();
      if (wait > 0) await sleep(wait);
    }
    try {
      return await run();
    } finally {
      state.lastEnd = now();
    }
  });
  state.queue = turn.catch(() => {});
  return turn;
}
