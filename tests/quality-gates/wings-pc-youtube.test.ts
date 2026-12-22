import test from 'node:test';
import assert from 'node:assert/strict';
import { pendingYoutube, youtubeId } from '../../lib/wings-shopping-v2/pc-youtube.ts';

test('유튜브 주소에서 영상 id 만 뽑는다', () => {
  for (const u of ['https://www.youtube.com/watch?v=FUTZE-yw7R4&t=3', 'https://youtube.com/shorts/FUTZE-yw7R4', 'https://youtu.be/FUTZE-yw7R4?si=x', 'https://m.youtube.com/shorts/FUTZE-yw7R4'])
    assert.equal(youtubeId(u), 'FUTZE-yw7R4');
  for (const u of ['https://www.tiktok.com/@a/video/738', 'https://evil.com/watch?v=FUTZE-yw7R4', 'https://youtube.com/@juu_home', '글자'])
    assert.equal(youtubeId(u), null);
});

test('아직 못 받은 유튜브만 PC 로 받는다 (받은 것·틱톡·중복은 빼고, 실패한 것은 다시)', () => {
  const yt = (id: string) => `https://www.youtube.com/shorts/${id}`;
  const got = pendingYoutube({
    selected: [yt('aaaaaaaaaaa'), yt('bbbbbbbbbbb'), 'https://youtu.be/bbbbbbbbbbb', yt('ccccccccccc'), 'https://www.tiktok.com/@a/video/7381234567890123456'],
    sources: [
      { id: '1', url: 'https://www.youtube.com/watch?v=aaaaaaaaaaa', file: 'sources/1.mp4', status: 'ready' },
      { id: '2', url: yt('bbbbbbbbbbb'), status: 'needsUpload' },
    ],
  });
  assert.deepEqual(got.map((x) => x.id), ['bbbbbbbbbbb', 'ccccccccccc']);
});
