'use client';
import { useEffect, useState } from 'react';
import { XHS_LOGIN_STEPS } from '@/lib/wings-shopping-v2/search/links';
import { PLATFORM_COLOR, PLATFORM_LABEL } from './ui';

type Guide = { login?: string[]; app: string[]; pc: string[]; tip?: string };

/** 플랫폼별 영상 링크 복사하는 법 (휴대폰 앱 / PC) */
const GUIDES: Record<'douyin' | 'xiaohongshu' | 'tiktok' | 'youtube' | 'instagram', Guide> = {
  douyin: {
    app: ['쓰고 싶은 영상을 엽니다.', '오른쪽의 화살표 모양 「分享」(공유)를 누릅니다.', '「复制链接」(링크 복사)를 누릅니다.', '여기에 그대로 붙여 넣으세요. 중국어 글이 같이 붙어도 괜찮아요.'],
    pc: ['douyin.com에서 영상을 엽니다.', '영상 오른쪽의 「分享」(공유) → 「复制链接」을 누르거나, 주소창의 주소를 복사합니다.'],
    tip: '영상 한 개를 연 화면에서 복사해 주세요. 프로필·검색 화면 링크는 안 돼요.',
  },
  xiaohongshu: {
    login: XHS_LOGIN_STEPS,
    app: ['쓰고 싶은 영상 게시물을 엽니다.', '오른쪽 위의 화살표(공유) 또는 「…」를 누릅니다.', '「复制链接」(링크 복사)를 누릅니다.', '여기에 그대로 붙여 넣으세요. 중국어 글이 같이 붙어도 괜찮아요.'],
    pc: ['rednote.com(한국어 화면) 또는 xiaohongshu.com에서 영상 게시물을 엽니다.', '오른쪽 아래 화살표(공유) → 「링크 복사」를 누릅니다.', '여기에 그대로 붙여 넣으세요. 한국어 글이 같이 붙어도 괜찮아요.'],
    tip: '영상 게시물만 돼요. 사진만 있는 게시물은 넣을 수 없어요.',
  },
  tiktok: {
    app: ['쓰고 싶은 영상을 엽니다.', '오른쪽의 화살표 「공유」를 누릅니다.', '「링크 복사」를 누릅니다.'],
    pc: ['tiktok.com에서 영상을 엽니다.', '주소창의 주소(…/video/숫자)를 복사합니다.'],
  },
  youtube: {
    app: ['쓰고 싶은 영상(쇼츠도 돼요)을 엽니다.', '「공유」를 누릅니다.', '「링크 복사」를 누릅니다.'],
    pc: ['youtube.com에서 영상을 엽니다.', '주소창의 주소를 복사합니다.'],
  },
  instagram: {
    app: ['쓰고 싶은 릴스를 엽니다.', '종이비행기 모양 「공유」를 누릅니다.', '「링크 복사」를 누릅니다.'],
    pc: ['instagram.com에서 릴스를 엽니다.', '주소창의 주소(…/reel/…)를 복사합니다.'],
    tip: '비공개 계정의 영상은 가져올 수 없어요.',
  },
};
const ORDER = Object.keys(GUIDES) as (keyof typeof GUIDES)[];

export default function LinkGuideModal({ start = 'douyin', onClose }: { start?: keyof typeof GUIDES; onClose: () => void }) {
  const [p, setP] = useState<keyof typeof GUIDES>(start);
  const g = GUIDES[p];
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="link-guide-title" onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <h3 id="link-guide-title" className="text-lg font-bold text-text">영상 링크 복사하는 법</h3>
          <button type="button" onClick={onClose} aria-label="닫기" className="grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-panel-2 hover:text-text">×</button>
        </div>
        <div className="mt-4 flex flex-wrap gap-1.5" role="tablist" aria-label="플랫폼">
          {ORDER.map((k) => (
            <button key={k} type="button" role="tab" aria-selected={p === k} onClick={() => setP(k)}
              className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${p === k ? 'bg-[var(--text)] text-white' : 'border border-line text-muted hover:text-text'}`}>
              <span className="h-2 w-2 rounded-full" style={{ background: PLATFORM_COLOR[k] }} />{PLATFORM_LABEL[k]}
            </button>
          ))}
        </div>
        {g.login && <Steps title="PC에서 처음 한 번 로그인" steps={g.login} />}
        <Steps title="휴대폰 앱에서" steps={g.app} />
        <Steps title="PC에서" steps={g.pc} />
        {g.tip && <p className="mt-4 rounded-xl bg-panel-2 px-3.5 py-2.5 text-sm text-text">💡 {g.tip}</p>}
        <p className="mt-4 text-xs text-muted">여러 개는 줄을 바꿔 한 번에 붙여 넣으면 돼요. 짧은 공유 링크도 자동으로 바꿔서 넣어요.</p>
      </div>
    </div>
  );
}

function Steps({ title, steps }: { title: string; steps: string[] }) {
  return (
    <section className="mt-5">
      <h4 className="text-sm font-bold text-text">{title}</h4>
      <ol className="mt-2 space-y-1.5">
        {steps.map((s, i) => (
          <li key={s} className="flex gap-2.5 text-sm text-text">
            <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[var(--amber)] text-[11px] font-bold text-white">{i + 1}</span>{s}
          </li>
        ))}
      </ol>
    </section>
  );
}
