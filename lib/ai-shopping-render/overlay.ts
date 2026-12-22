/**
 * AI 쇼핑 숏폼: 미리보기와 완성 영상이 함께 쓰는 화면 설정 (자막 모양 · 안내 문구 · 썸네일 길이).
 * 브라우저에서도 불러 쓰므로 node 전용 모듈을 import 하지 않는다.
 */
import { buildMotionGraphicsLines, DEFAULT_STYLE, type MotionOpts } from '../wings-shopping-v2/motion/ass.ts';
import { disclosureLines, onScreenText } from '../wings-shopping-v2/publish/disclosure.ts';

/** 썸네일이 영상 맨 앞에 보이는 시간(초) */
export const THUMBNAIL_SECONDS = 0.2;
/** 하단 광고 안내가 보이는 시간(초) — disclosureLines 와 같다 */
export const AD_BANNER_SECONDS = 3;

/** 화면에 보이는 안내 문구 (미리보기·기존 방식 다운로드용. 완성 영상은 disclosureLines 가 같은 문구를 그린다) */
export const NOTICE_TEXT = { adTag: '[광고]', adBanner: onScreenText('coupang'), aiTag: 'AI 생성 영상 포함' };

export type RenderOptions = {
  /** 오른쪽 위 [광고] */
  adTag: boolean;
  /** 처음 3초 쿠팡 파트너스 안내 */
  adBanner: boolean;
  /** 왼쪽 아래 'AI 생성 영상 포함' */
  aiTag: boolean;
  /** 자동 확대·그래픽·효과음 (미리보기에는 안 보임) */
  autoEffects: boolean;
};
export const DEFAULT_RENDER_OPTIONS: RenderOptions = { adTag: true, adBanner: true, aiTag: true, autoEffects: false };

/** 저장된 값·요청 값에서 boolean 만 받아 기본값과 합친다 */
export function normalizeRenderOptions(v?: Partial<RenderOptions> | null): RenderOptions {
  const out = { ...DEFAULT_RENDER_OPTIONS };
  for (const k of Object.keys(out) as (keyof RenderOptions)[]) if (typeof v?.[k] === 'boolean') out[k] = v[k] as boolean;
  return out;
}

export type RenderSubtitleStyle = {
  fontSize: number;
  color: string;
  backgroundColor?: string;
  /** 자막 중심 위치 (화면 %) */
  xPercent: number;
  yPercent: number;
  /** 0 이면 외곽선 없음 */
  outlineWidth: number;
  outlineColor: string;
  /** null 이면 그림자 없음 */
  shadow: { color: string; distance: number; angle: number } | null;
};
export const DEFAULT_RENDER_SUBTITLE: RenderSubtitleStyle = {
  fontSize: 54, color: '#FFFFFF', xPercent: 50, yPercent: 72, outlineWidth: 8, outlineColor: '#000000',
  shadow: { color: '#000000', distance: 3, angle: -46 },
};

/** 미리보기·기존 방식 다운로드의 자막 글꼴. 다른 화면 글씨가 바뀌지 않게 전용 이름을 쓴다 */
export const CAPTION_FONT = "'WingsCaption', 'Pretendard', sans-serif";
export const CAPTION_FONT_FACE = "@font-face{font-family:'WingsCaption';src:url('/fonts/Pretendard-Bold.otf') format('opentype');font-weight:100 900;font-display:swap}";

/** 편집 화면의 폰 프레임 폭(px). 외곽선·그림자 px 값은 이 폭이 기준이다 */
const PREVIEW_WIDTH = 240;

/** 자막 글자 크기 (화면 폭 %). 긴 문장은 88% 폭 안에 들어가게 줄인다 */
export function subtitleSizePercent(fontSize: number, text: string): number {
  const len = Math.max(1, text.replace(/\s/g, '').length);
  return Math.min(Math.max(4.3, Math.min(fontSize * 0.16, 78 / len)), 92 / len);
}
/** 편집 화면 px → 화면 폭 % (cqw) */
export const previewPxToPercent = (px: number) => (px / PREVIEW_WIDTH) * 100;

/** '#RGB' · '#RRGGBB' → ASS BGR. 그 밖의 값은 fallback */
function assColor(hex: string | undefined, fallback: string): string {
  let h = (hex ?? '').trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(h)) h = [...h].map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/i.test(h)) h = fallback;
  return `${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`.toUpperCase();
}

function assTime(t: number): string {
  const cs = Math.max(0, Math.round(t * 100));
  const p = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(cs / 360000)}:${p(Math.floor((cs % 360000) / 6000))}:${p(Math.floor((cs % 6000) / 100))}.${p(cs % 100)}`;
}

/** libass 글자 크기는 줄 높이 기준이라 CSS px 에 Pretendard 의 (ascent+descent)/unitsPerEm 를 곱해야 같은 크기가 된다 */
const PRETENDARD_LINE = 2443 / 2048;

/** 미리보기와 같은 모양의 자막 + 안내 문구 ASS */
export function buildOverlayAss(o: {
  cues: { text: string; start: number; end: number }[];
  subtitle: RenderSubtitleStyle;
  options: RenderOptions;
  width: number;
  height: number;
  total: number;
  /** autoEffects 일 때만 */
  motion?: MotionOpts;
}): string {
  const { width: W, height: H, subtitle: s, total } = o;
  const px = (v: number) => (v * W) / PREVIEW_WIDTH;
  const pos = `\\an5\\pos(${Math.round((W * s.xPercent) / 100)},${Math.round((H * s.yPercent) / 100)})`;
  // CSS 외곽선은 선 굵기의 절반만 글자 밖으로 나온다
  const outline = px(s.outlineWidth * 0.35) / 2;
  const boxed = /^#[0-9a-f]{3,6}$/i.test(s.backgroundColor?.trim() ?? '');
  const lines: string[] = o.motion ? buildMotionGraphicsLines({ totalDuration: total, motion: o.motion }) : [];
  for (const c of o.cues) {
    const text = c.text.replace(/[{}\\]/g, '').replace(/\s*\n\s*/g, ' ').trim();
    if (!text || c.end <= c.start) continue;
    const at = `${assTime(c.start)},${assTime(c.end)}`;
    const fs = `\\fs${((subtitleSizePercent(s.fontSize, text) / 100) * W * PRETENDARD_LINE).toFixed(1)}`;
    if (boxed) lines.push(`Dialogue: 4,${at},Box,,0,0,0,,{${pos}${fs}\\1a&HFF&\\3c&H${assColor(s.backgroundColor, '000000')}&}${text}`);
    if (s.shadow) {
      // 그림자만 흐리게: 글자·외곽선은 투명하게 두고 그림자만 아래층에 그린다
      const a = (s.shadow.angle * Math.PI) / 180;
      const d = px(s.shadow.distance);
      lines.push(`Dialogue: 5,${at},Sub,,0,0,0,,{${pos}${fs}\\bord${outline.toFixed(1)}\\1a&HFF&\\3a&HFF&\\4a&H00&\\4c&H${assColor(s.shadow.color, '000000')}&\\xshad${(Math.cos(a) * d || 0.01).toFixed(2)}\\yshad${(Math.sin(a) * d || 0.01).toFixed(2)}\\blur${(px(4) / 2).toFixed(1)}}${text}`);
    }
    lines.push(`Dialogue: 6,${at},Sub,,0,0,0,,{${pos}${fs}\\bord${outline.toFixed(1)}\\shad0\\1c&H${assColor(s.color, 'FFFFFF')}&\\3c&H${assColor(s.outlineColor, '000000')}&}${text}`);
  }
  lines.push(
    ...disclosureLines({ affiliate: 'coupang', aiUsed: o.options.aiTag, total, showBanner: o.options.adBanner })
      .filter((l) => o.options.adTag || !l.includes('\\an9')),
  );
  return `[Script Info]
ScriptType: v4.00+
PlayResX: ${W}
PlayResY: ${H}
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
${DEFAULT_STYLE}
Style: Sub,Pretendard,86,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,6,0,5,0,0,0,1
Style: Box,Pretendard,86,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,3,14,0,5,0,0,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${lines.join('\n')}
`;
}
