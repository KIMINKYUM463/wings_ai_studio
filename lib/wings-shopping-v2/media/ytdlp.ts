import path from 'node:path';
import fs from 'node:fs/promises';
import { exec } from './exec';
import { FFMPEG, probeDuration } from './ffmpeg';
import { resolveDirectVideoUrl, tikhubReason, TikhubError } from '../search/tikhub';
import { openVideo } from '@/lib/open-video';
import { FREE_LINK_FAILED } from '@/lib/free-link-video';
import { sabangVideoId } from '@/lib/sabang/host';
import { MULTI_USER } from '../request-ctx';
import { downloadByRoutes, maskProxy, YoutubeDownloadError } from './youtube-route';

const PYTHON = process.env.PYTHON_PATH || 'python';

export function normalizeYoutubeUrl(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www\.|m\.|music\.)/, '');
  let id: string | null = null;
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com') {
    if (u.pathname === '/watch') id = u.searchParams.get('v');
    else {
      const m = u.pathname.match(/^\/(shorts|embed|live)\/([^/?#]+)/);
      if (m) id = m[2];
    }
  }
  if (!id || !/^[\w-]{6,}$/.test(id)) return null;
  return `https://www.youtube.com/watch?v=${id}`;
}

export function detectPlatform(url: string): 'youtube' | 'tiktok' | 'instagram' | 'douyin' | 'xiaohongshu' | 'other' {
  let host = '';
  try {
    host = new URL(url).hostname;
  } catch {
    return 'other';
  }
  if (/(^|\.)youtube\.com$|(^|\.)youtu\.be$/.test(host)) return 'youtube';
  if (/(^|\.)tiktok\.com$/.test(host)) return 'tiktok';
  if (/(^|\.)instagram\.com$/.test(host)) return 'instagram';
  if (/(^|\.)douyin\.com$/.test(host)) return 'douyin';
  if (/(^|\.)(xiaohongshu\.com|rednote\.com|xhslink\.com)$/.test(host)) return 'xiaohongshu';
  return 'other';
}

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36';

/** TikHub로 원본 mp4 주소를 받아 직접 내려받는다. 키가 없거나 주소를 못 찾으면 null */
async function downloadViaTikhub(url: string, outFile: string): Promise<{ file: string; duration: number } | null> {
  // TikHub 주소 해석도 가끔 일시 오류(400)라 한 번 더
  const resolve = async (skipFree = false) => {
    try {
      return await resolveDirectVideoUrl(url, skipFree);
    } catch (e) {
      if (!(e instanceof TikhubError) || e.status !== 400) throw e;
      await sleep(1500);
      return resolveDirectVideoUrl(url, true);
    }
  };
  let direct: Awaited<ReturnType<typeof resolveDirectVideoUrl>>;
  try {
    direct = await resolve();
  } catch (e) {
    if (e instanceof TikhubError) throw new Error(`TikHub ${tikhubReason(e)}`);
    throw e;
  }
  if (!direct) return null;
  // 더우인은 같은 영상을 여러 미러 주소로 준다: 하나가 막히면(fetch failed·403) 다음 주소로.
  // 전부 막히면 잠시 쉬었다가 주소를 새로 받아 최대 3바퀴까지 다시 받는다 (중국 CDN 접속이 가끔 끊김)
  let last: unknown;
  for (let round = 0; round < 3; round++) {
    if (round > 0) {
      await sleep(round * 3000);
      direct = (await resolve(true).catch(() => null)) ?? direct; // 무료 주소가 안 받아졌으면 이번엔 TikHub
    }
    for (const u of direct.urls ?? [direct.url]) {
      try {
        const signal = AbortSignal.timeout(120_000);
        const res = sabangVideoId(u) ? await openVideo(u, { signal }) : await fetch(u, { headers: { referer: direct.referer, 'user-agent': UA }, signal });
        if (!res.ok) throw new Error(`원본 영상 다운로드 실패 (${res.status})`);
        await fs.writeFile(outFile, Buffer.from(await res.arrayBuffer()));
        return { file: outFile, duration: await probeDuration(outFile) };
      } catch (e) {
        last = e;
        await fs.rm(outFile, { force: true }).catch(() => {});
      }
    }
  }
  throw last instanceof Error && last.message === 'fetch failed' ? new Error('원본 영상 서버(중국 CDN)에 접속하지 못했어요. 잠시 후 다시 가져오기를 눌러 주세요.') : last;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 유튜브: 다른 무료 길(InnerTube 등)로 영상 주소를 찾아 내려받는다. yt-dlp 가 다 막혔을 때만 쓴다. */
async function downloadYoutubeOtherWay(url: string, outFile: string): Promise<{ file: string; duration: number; title?: string }> {
  // 빈 토큰을 넘겨 유료 Apify 를 쓰지 않는다
  const { resolveReprocessUrl } = await import('@/lib/shotform-mvp-reprocess-url');
  const row = await resolveReprocessUrl('', url);
  if (!row.videoUrl.startsWith('http')) throw new Error(row.error || '유튜브 영상 주소를 찾지 못했어요');
  const res = await fetch(row.videoUrl, { headers: { 'user-agent': UA, referer: 'https://www.youtube.com/' }, signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`유튜브 영상 다운로드 실패 (${res.status})`);
  await fs.writeFile(outFile, Buffer.from(await res.arrayBuffer()));
  return { file: outFile, duration: await probeDuration(outFile), title: row.title };
}

/** yt-dlp로 720p 이하 mp4를 받는다. */
export async function download(url: string, outFile: string): Promise<{ file: string; duration: number; title?: string }> {
  await fs.mkdir(path.dirname(outFile), { recursive: true });
  const platform = detectPlatform(url);
  // 더우인·샤오홍슈는 yt-dlp가 막히므로 TikHub를 먼저 쓴다
  if (platform === 'douyin' || platform === 'xiaohongshu') {
    const r = await downloadViaTikhub(url, outFile);
    if (r) return r;
  }
  if (platform === 'youtube') return downloadYoutube(url, outFile);
  try {
    return await ytdlpOnce(url, outFile, '');
  } catch (e) {
    // TikTok 등에서 yt-dlp가 실패하면 TikHub로 한 번 더
    if (platform === 'tiktok') {
      const r = await downloadViaTikhub(url, outFile).catch(() => null);
      if (r) return r;
    }
    if (platform === 'douyin' || platform === 'xiaohongshu') throw new Error(FREE_LINK_FAILED);
    throw e;
  }
}

/** 유튜브 전용 주거용 프록시 (http://아이디:비번@주소:포트, 여러 개면 쉼표로 구분).
 *  주소를 받는 것과 내려받는 것이 같은 출구 IP 여야 해서 고정 IP 를 쓰고, 한 번 받을 때는 하나만 쓴다 */
const YTDLP_PROXIES = (process.env.YTDLP_PROXY ?? '').split(',').map((x) => x.trim()).filter(Boolean);

/** 유튜브: 서버 직접 → 우회 주소 → 다른 무료 길 순으로 받는다 */
async function downloadYoutube(url: string, outFile: string): Promise<{ file: string; duration: number; title?: string }> {
  try {
    return await downloadByRoutes(YTDLP_PROXIES, async (proxy) => {
      try {
        return await ytdlpOnce(url, outFile, proxy);
      } catch (e) {
        await fs.rm(outFile, { force: true }).catch(() => {});
        throw e;
      }
    }, { paced: MULTI_USER });
  } catch (e) {
    if (!(e instanceof YoutubeDownloadError) || e.kind === 'gone') throw e;
    try {
      return await downloadYoutubeOtherWay(url, outFile);
    } catch (t) {
      console.error('[v2 youtube 다른 길]', maskProxy(t instanceof Error ? t.message : String(t)));
      await fs.rm(outFile, { force: true }).catch(() => {});
      throw e;
    }
  }
}

async function ytdlpOnce(url: string, outFile: string, proxyUrl: string): Promise<{ file: string; duration: number; title?: string }> {
  const proxy = proxyUrl ? ['--proxy', proxyUrl] : [];
  const isYoutube = detectPlatform(url) === 'youtube';
  const { stdout } = await exec(PYTHON, [
    '-m', 'yt_dlp', '--no-playlist', '--no-progress', '--no-warnings', ...proxy,
    // 클라우드 PC: 최신 yt-dlp 는 유튜브 서명 해석에 JS 런타임이 필요해 설치된 node 를 쓴다
    ...(MULTI_USER ? ['--js-runtimes', 'node'] : []),
    // 화질: 짧은 변(res) 기준. 예전 설정은 유튜브 쇼츠를 360×640 AV1 로 받아 흐렸다.
    // 공용 서버와 프록시는 저장 공간·데이터 요금·속도 때문에 720(720×1280), 내 PC 에서 직접 받을 때는 1080
    '-f', 'bv*[vcodec!^=av01]+ba/b[vcodec!^=av01]/bv*+ba/b', '-S', `res:${proxyUrl || (MULTI_USER && isYoutube) ? 720 : 1080},vcodec:h264,ext:mp4:m4a`,
    '--merge-output-format', 'mp4', '--remux-video', 'mp4',
    '--ffmpeg-location', path.dirname(FFMPEG),
    '--print', 'after_move:title',
    '-o', outFile, url,
  ], { timeoutMs: (MULTI_USER && isYoutube ? 3 : 5) * 60_000 });
  const duration = await probeDuration(outFile);
  return { file: outFile, duration, title: stdout.trim().split('\n').pop() || undefined };
}
