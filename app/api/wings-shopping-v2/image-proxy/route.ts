import { fetchThumbImage, freshThumbUrl } from '@/lib/wings-shopping-v2/search/thumbnails';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * 외부 썸네일(틱톡·인스타·더우인·샤오홍슈 CDN 핫링크 차단 회피)을 서버가 대신 받아 전달한다.
 * url: 썸네일 주소. page: 그 영상 주소 (썸네일 주소가 만료됐을 때 새 썸네일을 다시 구하는 데 쓴다)
 */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const target = params.get('url') ?? '';
  const page = params.get('page') ?? '';
  if (!/^https?:\/\//i.test(target)) return new Response('bad url', { status: 400 });
  let img = await fetchThumbImage(target);
  if (!img && /^https:\/\//i.test(page)) {
    const fresh = await freshThumbUrl(page);
    if (fresh) img = await fetchThumbImage(fresh, 2);
  }
  if (!img) return new Response('not an image', { status: 502 });
  return new Response(new Uint8Array(img.body), { headers: { 'content-type': img.type, 'cache-control': 'public, max-age=86400' } });
}
