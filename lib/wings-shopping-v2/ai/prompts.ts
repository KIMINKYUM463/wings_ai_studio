import type { Analysis, Clip } from '../types';
import { MAX_LINE } from './schemas';
import { hookFormulaPromptBlock } from '@/lib/shopping-hook-formulas';

export const ANALYZE_PROMPT = `너는 한국 쇼핑 숏폼(유튜브 쇼츠/릴스/틱톡) 분석가다. 첨부 영상을 보고 아래 JSON만 출력해라.

{
  "productName": "제품명 (브랜드 포함, 한국어 표기와 원어 병기 가능)",
  "category": "카테고리",
  "keywords": ["구매자가 검색할 만한 한국어 키워드 6~10개"],
  "searchQueries": {
    "youtube": ["유튜브 쇼츠에서 같은 제품 영상을 찾을 검색어 4개 (한국어 2, 영어 2)"],
    "tiktok": ["틱톡에서 같은 제품을 찾을 검색어 4개 (영어 위주, 브랜드명 포함)"],
    "instagram": ["인스타 릴스 검색어 4개 (한국어 2, 영어 2)"],
    "douyin": ["더우인 검색어 2개 (중국어 간체, 타오바오에서 이 상품을 부르는 흔한 이름 + 家用·迷你·便携 같은 크기·용도 말 + 种草·测评. 업소용·농업용·사료용 기계와 같은 이름이면 반드시 구분되는 말을 붙여라)"],
    "xiaohongshu": ["샤오홍슈 검색어 2개 (중국어 간체, 같은 규칙 + 测评·好物 같은 후기형 표현)"]
  },
  "structure": { "hook": "도입 후킹 방식", "body": "본문 전개 방식", "cta": "마무리/구매유도 방식" },
  "scenes": [
    { "start": 0, "end": 3, "description": "[샷 종류] 화면에 보이는 것", "onScreenText": "화면에 박힌 글자 그대로" }
  ],
  "narrationTone": "말투 특징 (예: 반말 구어체, 짧은 문장, 감탄사 등)"
}

규칙:
- scenes는 컷 전환 기준으로 영상 전체를 빈틈없이 덮어라. 시각은 초 단위 숫자(소수점 1자리).
- 제품을 정확히 식별할 수 없으면 보이는 특징으로 가장 그럴듯한 일반명을 써라.
- 영상이 여러 제품을 비교·순위(TOP3 등)로 소개하면 productName에는 가장 오래 나오거나 1위·추천으로 소개된 제품 하나만 써라. 다른 제품 이름을 '/'로 이어 붙이지 마라. 검색어도 그 한 제품 기준.`;

/** 썰·리믹스 대본 공통: 확인 안 된 효능·인기 주장 금지 (테스트에서 '미녹시딜과 동등', '올영 1위'를 지어냄) */
export const CLAIM_RULES = `[광고 표현 규칙 — 반드시 지켜라]
- 효능·치료 효과를 단정하지 마라: 탈모 방지·발모·치료·완치·살 빠짐·피부 재생, 의약품(미녹시딜 등)과 비교, "임상으로 입증", "모근까지 침투" 금지. "~용으로 나온", "~하는 분들이 많이 찾는"처럼 말해라.
- 판매 순위·1위·판매량·가격은 레퍼런스 영상 정보에 있는 것만 써라. 없으면 "후기가 많다", "인기가 많다" 같은 일반 표현으로.
- 누가 발명했는지(일본 주부, 독일 천재 등)는 레퍼런스에 나온 그대로만 쓰고 새로 지어내지 마라.`;

export function describeClipsPrompt(clips: { id: string; start: number; end: number }[], product?: string): string {
  return `첨부 영상의 아래 구간들을 각각 보고 JSON 배열만 출력해라.
구간: ${JSON.stringify(clips.map((c) => ({ id: c.id, start: c.start, end: c.end })))}

각 항목 형식:
{ "id": "구간 id", "description": "[샷 종류] 무엇이 보이는지 한 문장 (상품이 보이면 색·재질·모양을 짧게, 예: 흰 본체·유리 통)", "shotType": "클로즈업|착용|사용|인물|언박싱|텍스트화면|기타" (설명서·경고/안내 카드·인증 서류·스펙표처럼 글을 읽어야 하는 화면은 상품이 같이 보여도 텍스트화면), "hasBurnedText": 화면에 자막·글자가 크게 박혀 있으면 true, "quality": 1~5 (쇼핑 쇼츠 소재로서 쓸모, 흔들림/저화질/무관한 장면은 낮게), "textBoxes": [[ymin, xmin, ymax, xmax], ...]${product ? ', "offProduct": true 또는 false, "lookMatch": true 또는 false' : ''} }
${product ? `
offProduct 규칙: 상품은 "${product}" 이다. 그 구간에 이 상품(같은 종류)이 안 보이고 다른 상품이 나오거나, 상품 없이 사람이 말만 하거나, 상품을 직접 만드는 과정(재봉·DIY·공장)이면 true. 같은 종류라도 크기·용도·모양이 참고 모습과 확연히 다르면(가정용 소형 ↔ 업소용·사료용 대형 등) true. 이 상품을 쓰거나 보여주는 장면이면 false.
lookMatch 규칙: 상품이 보이는데 참고 모습과 색·재질·모양이 확연히 다른 다른 모델(예: 참고는 은색 스테인리스 통인데 흰 플라스틱 본체+유리 통)이면 false. 같은 모습이거나 판단이 어렵거나 상품이 안 보이면 true.
` : ''}
textBoxes 규칙:
- 그 구간에서 화면 위에 덧입힌 자막·문구·워터마크·채널 로고·계정 아이디·QR 코드의 위치. 제품 자체에 인쇄된 글자(포장, 로고)는 넣지 마라.
- 좌표는 영상 프레임 기준 0~1000 정수, [위, 왼쪽, 아래, 오른쪽] 순서. 구간 동안 글자가 지나가는 영역 전체를 덮게 넉넉히.
- 없으면 빈 배열.

모든 구간 id를 빠짐없이 포함해라.`;
}

export function scriptPrompt(
  analysis: Analysis,
  clips: Clip[],
  targetSeconds: number,
  structure?: string,
): string {
  const lib = clips
    .filter((c) => !c.excluded)
    .map((c) => ({ id: c.id, len: +(c.end - c.start).toFixed(1), desc: c.description, shot: c.shotType, text: c.hasBurnedText, q: c.quality, ...(c.lookMatch === false ? { otherModel: true } : {}) }));
  const beats = Math.max(5, Math.round(targetSeconds / 3.5));
  return `너는 한국 쇼핑 숏폼 대본 작가다. 레퍼런스 영상의 구조와 말투를 참고해서 새 나레이션 대본을 쓰고, 각 문장에 어울리는 영상 클립을 골라라.

[제품] ${analysis.productName} (${analysis.category})
[키워드] ${analysis.keywords.join(', ')}
[레퍼런스 구조] 후킹: ${analysis.structure.hook} / 본문: ${analysis.structure.body} / 마무리: ${analysis.structure.cta}
[레퍼런스 말투] ${analysis.narrationTone}
[레퍼런스 장면 흐름]
${analysis.scenes.map((s) => `- ${s.start}~${s.end}s: ${s.onScreenText ?? ''} | ${s.description}`).join('\n')}

[사용 가능한 클립 라이브러리]
${JSON.stringify(lib)}

출력(JSON만):
{
  "headcopy": ["상단 고정 문구 1줄 (12자 이내)", "2줄 (12자 이내, 제품명이나 핵심 혜택)"],
  "beats": [ { "text": "자막 줄1\\n자막 줄2", "clipId": "라이브러리의 id" } ]
}

규칙:
- 전체 낭독 길이 약 ${targetSeconds}초, 비트 ${beats}개 안팎. 한 비트는 읽는 데 2~5초.
- text는 자막 줄 단위로 \\n 구분, 한 줄 ${MAX_LINE}자 이하, 비트당 1~3줄.
- 첫 비트는 아래 후킹 공식으로 쓰고, 마지막 비트는 구매/댓글 유도.

${hookFormulaPromptBlock()}

- 레퍼런스 문장을 그대로 베끼지 말고 구조와 정보만 살려 새로 써라.
- 대본은 [제품] 한 가지만 소개한다. 레퍼런스가 여러 제품 비교·순위여도 다른 브랜드·모델 이름은 쓰지 마라.
- 클립 설명의 상품 색·재질·모양이 서로 다르면 같은 모습끼리 골라 한 제품처럼 보이게 하라.
- otherModel: true 인 클립은 같은 종류의 다른 모델이다. 상품을 소개·클로즈업하는 문장에는 쓰지 말고, 다른 클립이 모자랄 때만 사용 장면에 써라.
- 클립 화면 속 제품 브랜드가 [제품]과 다를 수 있으니 브랜드명은 첫 소개 한 번만, 나머지는 '이 다지기'처럼 일반명으로 불러라.

${CLAIM_RULES}
${structure ? `\n${structure}\n` : ""}
- 각 비트의 clipId는 그 문장 내용과 화면이 가장 잘 맞는 클립. 같은 클립을 연속으로 쓰지 말고, 가능하면 클립을 고르게 써라.
- shot이 '인물'인 클립(사람이 말하는 장면)은 영상 전체에서 2번까지만 써라. 상품이 움직이는 장면이 더 잘 팔린다.
- text:true(화면 글자 박힘) 클립과 q가 낮은 클립은 되도록 피하라.
- 숫자·영어는 읽기 쉽게 한글로 풀어 써도 좋다.
- 음성으로 읽히므로 ㄷㄷ, ㅋㅋ, ㅠㅠ 같은 자음·모음 표현과 이모지는 쓰지 마라.`;
}

export const TEXT_BOX_PROMPT = (keys: string[]) => `위 이미지들은 쇼핑 숏폼 영상에서 뽑은 정지 화면이다. 각 이미지에서 영상 위에 덧입힌 글자 영역을 모두 찾아라:
자막, 제목 문구, 가격·설명 텍스트, 워터마크, 채널 로고, 계정 아이디(@...), 플랫폼 로고, QR 코드(다른 사람 페이지로 연결되므로 꼭).
제품 본체나 포장에 원래 인쇄된 글자, 화면 속 디스플레이 숫자는 넣지 마라.

JSON만 출력: { ${keys.map((k) => `"${k}": [[ymin, xmin, ymax, xmax], ...]`).join(', ')} }
- 좌표는 이미지 기준 0~1000 정수. 글자 줄 전체(배경 띠가 있으면 띠까지)를 덮게.
- 글자가 없으면 빈 배열. 모든 키를 포함해라.`;

/** 참고 영상 없이 품목명만으로 시작할 때: 그 품목을 소개하는 숏폼을 찾을 검색어와 기본 구조 */
export const itemPrompt = (item: string) => `너는 한국 농수산물 쇼핑 숏폼 기획자다. 참고 영상 없이 품목 "${item}"을(를) 소개하는 쇼핑 숏폼을 만든다. 아래 JSON만 출력해라.

{
  "isFarm": "true 또는 false. 농산물·수산물·축산물과 그 가공식품(김치·젓갈·건어물·꿀·떡·장류·즙 등)이면 true. 공산품·화장품·가전·의류·생활용품·건강기능식품·서비스·사람·장소면 false",
  "productName": "${item}",
  "category": "과일|채소|곡물|수산물|축산물|가공식품 중 하나",
  "keywords": ["구매자가 검색할 만한 한국어 키워드 6~10개 (대표 산지·품종·제철·먹는 법 포함)"],
  "searchQueries": {
    "youtube": ["이 품목을 소개하는 유튜브 쇼츠를 찾을 한국어 검색어 4개 (예: ${item} 수확, ${item} 산지, 제철 ${item} 먹방, ${item} 고르는 법)"],
    "tiktok": ["틱톡 검색어 4개 (한국어 2, 영어 일반명 2 — 예: harvest, cutting, ASMR)"],
    "instagram": ["인스타 릴스 검색어 4개 (한국어 위주)"],
    "douyin": ["더우인 검색어 2개 (중국어 간체 품목 일반명 + 采摘·产地·吃法 같은 표현)"],
    "xiaohongshu": ["샤오홍슈 검색어 2개 (중국어 간체 품목 일반명 + 怎么挑·吃法 같은 표현)"]
  },
  "structure": { "hook": "이 품목에 맞는 도입 후킹 방식", "body": "산지 → 수확/손질 → 맛·식감 → 먹는 법 같은 본문 흐름", "cta": "구매 유도 방식" },
  "narrationTone": "친근한 존댓말, 짧은 문장"
}

규칙: 검색어는 그 품목 자체가 화면에 크게 나오는 영상(산지 풍경·수확·손질·단면·조리·먹방·택배 언박싱)을 찾게 써라. 다른 상품 리뷰·레시피 채널 홍보가 걸리지 않게 품목명을 꼭 넣어라.
isFarm 이 false 면 나머지 칸은 비워도 된다.`;

/** 품목으로 시작한 농수산물 프로젝트의 대본에 덧붙이는 규칙 */
export const FARM_SCRIPT_RULES = `[농수산물 대본 규칙]
- 산지·제철·품종·당도/신선도·식감·손질/먹는 법·포장/배송 중에서 화면과 맞는 정보를 골라 말해라.
- 공산품 리뷰 말투(성능·기능·스펙·가성비 템)는 쓰지 마라.
- 효능·치료 효과(면역력, 다이어트, 혈압 등)와 확인할 수 없는 숫자(당도 몇 브릭스, 몇 등급)는 지어내지 마라.
- 마무리는 "산지 직송", "제철에 한 번" 같은 구매 유도로.`;
