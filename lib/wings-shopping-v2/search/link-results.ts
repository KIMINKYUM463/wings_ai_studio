import type { Platform, SearchResult } from '../types';
import type { GoodLink } from './links';
import { fetchLinkInfo } from './tikhub';
import { resolveThumbnail, saveThumbnail } from './thumbnails';

const NAME: Record<Platform, string> = { youtube: '유튜브', tiktok: 'TikTok', instagram: '인스타그램', douyin: '더우인', xiaohongshu: '샤오홍슈' };

/** 유튜브·TikTok 공식 oEmbed (무료): 제목·작성자·표지 */
async function oembed(link: GoodLink): Promise<{ title?: string; author?: string; cover?: string } | null> {
  const base = link.platform === 'youtube' ? 'https://www.youtube.com/oembed?format=json&url=' : link.platform === 'tiktok' ? 'https://www.tiktok.com/oembed?url=' : null;
  if (!base) return null;
  try {
    const res = await fetch(base + encodeURIComponent(link.url), { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return null;
    const d = (await res.json()) as { title?: string; author_name?: string; thumbnail_url?: string };
    return { title: d.title?.trim() || undefined, author: d.author_name, cover: d.thumbnail_url };
  } catch {
    return null;
  }
}

/**
 * 직접 넣은 링크 → 검색 결과 카드. 더우인·샤오홍슈는 공개 페이지(무료)에서, 안 되면 TikHub 1번으로 재생 주소까지 받아 두고,
 * 유튜브·TikTok·인스타그램은 무료 방법만 쓴다. infoOk=false 면 제목·그림 없이 담은 것.
 */
export async function linkToResult(projectDir: string, link: GoodLink): Promise<{ result: SearchResult; infoOk: boolean }> {
  const info = link.platform === 'douyin' || link.platform === 'xiaohongshu' ? await fetchLinkInfo(link.url) : await oembed(link);
  const r: SearchResult = {
    platform: link.platform,
    url: link.url,
    title: info?.title?.slice(0, 120) || `직접 넣은 ${NAME[link.platform]} 영상`,
    author: info?.author,
    thumbnail: info?.cover,
    directUrl: (info as { directUrl?: string } | null)?.directUrl,
    manual: true,
  };
  r.thumbnail = await resolveThumbnail(r).catch(() => undefined);
  r.thumbFile = await saveThumbnail(projectDir, r).catch(() => undefined);
  return { result: r, infoOk: Boolean(info?.title || r.thumbnail) };
}
