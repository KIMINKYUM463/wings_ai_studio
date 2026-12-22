/**
 * 유튜브 영상을 수강생 PC 의 인터넷으로 받는다 (WINGS Research 확장이 대신 받아 줌).
 * 서버 주소는 유튜브가 막는 일이 잦아서, 확장이 있으면 이 길을 먼저 쓰고 안 되면 서버가 받는다.
 */
import type { Project } from './types';

export function youtubeId(url: string): string | null {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^(www\.|m\.|music\.)/, '');
    const id = host === 'youtu.be' ? u.pathname.slice(1).split('/')[0]
      : host !== 'youtube.com' ? null
        : u.pathname === '/watch' ? u.searchParams.get('v')
          : u.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1];
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** 담은 영상 중 아직 못 받은 유튜브 영상 */
export function pendingYoutube(p: Pick<Project, 'selected' | 'sources'>): { id: string; url: string }[] {
  const have = new Set(p.sources.filter((s) => s.url && s.file && s.status !== 'needsUpload' && s.status !== 'error').map((s) => youtubeId(s.url!)));
  const out = new Map<string, string>();
  for (const url of p.selected) {
    const id = youtubeId(url);
    if (id && !have.has(id) && !out.has(id)) out.set(id, url);
  }
  return [...out].map(([id, url]) => ({ id, url }));
}

type Reply = { source?: string; type?: string; videoId?: string; progress?: number; error?: string; video?: ArrayBuffer; audio?: ArrayBuffer | null };

function listen(on: (m: Reply) => void): () => void {
  const h = (e: MessageEvent) => {
    if (e.source === window && e.origin === window.location.origin && e.data?.source === 'wings-research') on(e.data as Reply);
  };
  window.addEventListener('message', h);
  return () => window.removeEventListener('message', h);
}
const ask = (m: Record<string, unknown>) => window.postMessage({ source: 'wings-app', ...m }, window.location.origin);

/** 확장이 켜져 있는지 (없으면 0.6초 뒤 false) */
export function hasPcHelper(): Promise<boolean> {
  return new Promise((resolve) => {
    const done = (v: boolean) => { off(); clearTimeout(t); resolve(v); };
    const off = listen((m) => { if (m.type === 'yt-hello') done(true); });
    const t = setTimeout(() => done(false), 600);
    ask({ type: 'yt-ping' });
  });
}

/** 90초 동안 아무 소식이 없으면 포기한다 */
const SILENCE_MS = 90_000;

function fetchOnPc(videoId: string, onProgress: (ratio: number) => void): Promise<{ video: ArrayBuffer; audio: ArrayBuffer | null }> {
  return new Promise((resolve, reject) => {
    let t: ReturnType<typeof setTimeout>;
    const end = () => { off(); clearTimeout(t); };
    const arm = () => {
      clearTimeout(t);
      t = setTimeout(() => { end(); ask({ type: 'yt-close' }); reject(new Error('확장 프로그램이 응답하지 않아요')); }, SILENCE_MS);
    };
    const off = listen((m) => {
      if (m.videoId !== videoId) return;
      arm();
      if (m.type === 'yt-progress') onProgress(m.progress ?? 0);
      else if (m.type === 'yt-error') { end(); reject(new Error(m.error || '받지 못했어요')); }
      else if (m.type === 'yt-result' && m.video) { end(); resolve({ video: m.video, audio: m.audio ?? null }); }
    });
    arm();
    ask({ type: 'yt-fetch', videoId });
  });
}

/** 못 받은 유튜브 영상을 PC 로 받아 프로젝트에 올린다. 실패한 영상은 건너뛴다 (뒤에서 서버가 다시 받음) */
export async function pullYoutubeOnPc(p: Project, onProgress: (message: string, ratio: number) => void): Promise<void> {
  const todo = pendingYoutube(p);
  if (!todo.length || !(await hasPcHelper())) return;
  try {
    for (const [i, { id, url }] of todo.entries()) {
      const say = (what: string, r: number) => onProgress(`내 PC로 유튜브 영상 ${what} (${i + 1}/${todo.length})`, (i + r) / todo.length);
      say('받는 중...', 0);
      try {
        const got = await fetchOnPc(id, (r) => say('받는 중...', r * 0.7));
        say('올리는 중...', 0.75);
        const fd = new FormData();
        fd.append('file', new File([got.video], `${id}.mp4`, { type: 'video/mp4' }));
        if (got.audio) fd.append('audio', new File([got.audio], `${id}.m4a`, { type: 'audio/mp4' }));
        fd.append('url', url);
        const res = await fetch(`/api/wings-shopping-v2/projects/${p.id}/upload`, { method: 'POST', body: fd });
        if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `업로드 실패 (${res.status})`);
      } catch (e) {
        console.warn('[내 PC로 받기]', id, e instanceof Error ? e.message : e);
      }
    }
  } finally {
    ask({ type: 'yt-close' });
  }
}
