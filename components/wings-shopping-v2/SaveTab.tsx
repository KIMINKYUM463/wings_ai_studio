'use client';
import { useEffect, useState } from 'react';
import { downloadBlob } from '@/lib/shotform-factory-capcut-export';
import { buildSrt, exportFullVoice, exportOriginalVideo, exportVoiceZip, projectFileName, type VoiceTrack } from '@/lib/wings-shopping-v2/auto-edit-export';
import { mediaUrl } from '@/lib/wings-shopping-v2/client';
import type { Beat, Project } from '@/lib/wings-shopping-v2/types';
import { useSaver } from './ClipSaver';
import { templatePreviewUrl } from './SsulPanel';
import type { StepProps } from './types';

/** 자동편집 「개별 저장」 탭: 영상·음성·자막·썸네일을 따로 내려받는다 */
export default function SaveTab({ project, beats, voice, staleVoiceIds, loadThumbnails }: {
  project: Project;
  beats: Beat[];
  /** 미리보기와 같은 음성 주소·길이 */
  voice: VoiceTrack;
  /** 문장이나 장면을 고친 뒤 음성을 아직 다시 만들지 않은 문장 */
  staleVoiceIds: Set<string>;
  /** 썰쇼핑 AI 썸네일 스튜디오에서 만든 썸네일 (이 브라우저에 보관됨) */
  loadThumbnails?: StepProps['loadThumbnails'];
}) {
  const { run, saveDialog } = useSaver();
  const [studioThumbs, setStudioThumbs] = useState<{ id: string; url: string }[]>([]);
  useEffect(() => {
    let alive = true;
    loadThumbnails?.().then((list) => { if (alive) setStudioThumbs(list); }, (e) => console.warn('[SaveTab] thumbnails', e));
    return () => { alive = false; };
    // 탭을 열 때 한 번만 읽는다 (탭을 바꾸면 새로 열림)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const id = project.id;
  const out = project.output;
  const rendering = project.jobs.render?.state === 'running';
  const voiceBusy = project.jobs.tts?.state === 'running';
  const noVoice = beats.filter((b) => !b.tts).length;
  const noClip = beats.filter((b) => !b.clipId).length;
  const stale = beats.filter((b) => b.tts && staleVoiceIds.has(b.id)).length;

  if (!beats.length) return <p className="text-sm text-muted">대본이 없습니다. 대본·음성 단계에서 먼저 만들어 주세요.</p>;

  const voiceBlock = voiceBusy ? '음성을 만드는 중이에요. 끝나면 저장할 수 있어요.' : noVoice ? `음성이 없는 문장이 ${noVoice}개 있어요. 장면 탭에서 「음성 다시 만들기」를 눌러 주세요.` : null;
  const clipBlock = noClip ? `장면이 없는 문장이 ${noClip}개 있어요. 장면 탭에서 골라 주세요.` : null;
  const staleNote = stale ? `고친 문장 ${stale}개는 음성을 다시 만들기 전 목소리로 저장돼요.` : undefined;
  const cover = project.ssul ? `${templatePreviewUrl(project, project.ssul.templateId, true)}&cover=${project.ssul.coverVariant ?? 'dark'}&hd=1` : null;
  const thumb = project.thumbnail?.file;

  return (
    <div className="flex flex-col gap-7">
      <p className="text-sm text-muted">필요한 것만 골라 내 컴퓨터에 저장하세요.</p>

      <Group title="목소리 (TTS)">
        <Item title="전체 음성" sub="모든 문장을 이은 MP3 파일 하나예요." block={voiceBlock} note={staleNote}>
          <SaveButton disabled={!!voiceBlock} label="전체 음성 저장" onClick={() => run({
            object: '음성을', done: '음성을 저장했어요', fileKind: '음성 파일(MP3)', total: 1,
            task: (o) => exportFullVoice(project, voice, o),
          })} />
        </Item>
        <Item title="문장별 음성" sub={`문장 ${beats.length}개의 음성을 압축파일 하나로 받아요.`} block={voiceBlock}>
          <SaveButton disabled={!!voiceBlock} label="문장별 음성 모두 저장" onClick={() => run({
            object: '음성을', done: `음성 ${beats.length}개를 저장했어요`, fileKind: '압축파일(ZIP)', total: beats.length,
            task: (o) => exportVoiceZip(project, beats, voice, o),
          })} />
        </Item>
      </Group>

      <Group title="자막">
        <Item title="자막 파일 (SRT)" sub="캡컷·프리미어 같은 편집 프로그램에서 불러올 수 있어요." block={voiceBlock}>
          <SaveButton disabled={!!voiceBlock} label="자막 파일 저장" onClick={() =>
            downloadBlob(new Blob(['\ufeff', buildSrt(beats, voice.durations)], { type: 'application/x-subrip;charset=utf-8' }), projectFileName(project, '자막.srt'))} />
        </Item>
      </Group>

      <Group title="썸네일">
        {cover && (
          <Item title="표지 썸네일" sub="「썸네일 생성」 탭에서 고른 모양이에요. 1080×1920 이미지로 저장돼요." image={cover}>
            <SaveLink label="표지 썸네일 저장" href={cover} name={projectFileName(project, '썸네일.jpg')} />
          </Item>
        )}
        {thumb && (
          <Item title="만든 썸네일" sub="썸네일 스튜디오에서 만들어 이 영상에 적용한 이미지예요." image={`${mediaUrl(id, thumb)}?v=${project.thumbnail?.at ?? 0}`}>
            <SaveLink label="만든 썸네일 저장" href={`${mediaUrl(id, thumb)}?v=${project.thumbnail?.at ?? 0}`} name={projectFileName(project, `썸네일_스튜디오${/\.\w+$/.exec(thumb)?.[0] ?? '.jpg'}`)} />
          </Item>
        )}
        {studioThumbs.map((t, i) => (
          <Item key={t.id} title={`AI 썸네일 ${i + 1}`} sub="AI 썸네일 스튜디오에서 만든 이미지예요. 만든 컴퓨터에서만 보여요." image={t.url}>
            <SaveLink label={`AI 썸네일 ${i + 1} 저장`} href={t.url} name={projectFileName(project, `AI썸네일${i + 1}.png`)} />
          </Item>
        ))}
        {!cover && !thumb && !studioThumbs.length && <p className="px-4 py-4 text-sm text-muted">「썸네일 생성」 탭에서 썸네일을 만들면 저장할 수 있어요.</p>}
      </Group>

      <Group title="영상">
        <Item title="완성 영상" sub="템플릿·자막·목소리·효과음·배경음악까지 모두 합친 영상이에요."
          block={rendering ? '영상을 합치는 중이에요. 끝나면 저장할 수 있어요.' : out ? null : '위쪽 「② 렌더링 (합치기)」를 누르면 저장할 수 있어요.'}
          note={out?.stale ? '편집을 바꾸기 전에 만든 영상이에요. 바뀐 내용을 넣으려면 다시 렌더링해 주세요.' : undefined}>
          <SaveLink disabled={!out || rendering} label="완성 영상 저장" href={`${mediaUrl(id, out?.file ?? 'output.mp4')}?v=${out?.at ?? 0}`} name={projectFileName(project, '완성영상.mp4')} />
        </Item>
        <Item title="최종 영상 (자막 지우기 전)" sub="고른 장면을 순서대로 이은 영상만 저장해요. 원본 글자는 그대로 있고, 소리와 템플릿·자막은 들어가지 않아요."
          block={clipBlock} note={noVoice ? `음성이 없는 문장 ${noVoice}개는 장면 길이 그대로 이어져요.` : undefined}>
          <SaveButton disabled={!!clipBlock} label="최종 영상 (자막 지우기 전) 저장" onClick={() => run({
            object: '영상을', done: '영상을 저장했어요', fileKind: '영상 파일(MP4)', total: beats.length, slow: true, copyright: true,
            task: (o) => exportOriginalVideo(project, beats, voice.durations, o),
          })} />
        </Item>
      </Group>
      {saveDialog}
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-base font-bold text-text">{title}</h3>
      <div className="divide-y divide-line rounded-2xl border border-line">{children}</div>
    </section>
  );
}

/** block: 아직 저장할 수 없는 이유, note: 저장은 되지만 알아둘 점 */
function Item({ title, sub, block, note, image, children }: { title: string; sub: string; block?: string | null; note?: string; image?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-4 px-4 py-3.5">
      {image && <img src={image} alt="" loading="lazy" className="h-20 w-[45px] shrink-0 rounded-lg bg-panel-2 object-cover" />}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-text">{title}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-muted">{sub}</p>
        {(block || note) && <p className="mt-1 text-xs font-medium leading-relaxed text-amber">{block || note}</p>}
      </div>
      {children}
    </div>
  );
}

const BUTTON = 'btn btn-ghost shrink-0 !py-2 text-sm';

function SaveButton({ label, disabled, onClick }: { label: string; disabled?: boolean; onClick: () => void }) {
  return <button type="button" className={BUTTON} aria-label={label} disabled={disabled} onClick={onClick}>저장</button>;
}

/** 서버에 이미 있는 파일은 브라우저 다운로드로 바로 받는다 */
function SaveLink({ label, href, name, disabled }: { label: string; href: string; name: string; disabled?: boolean }) {
  if (disabled) return <button type="button" className={BUTTON} aria-label={label} disabled>저장</button>;
  return <a className={BUTTON} aria-label={label} href={href} download={name}>저장</a>;
}
