/** MvpTestView UI 한글 라벨 — UTF-8 인코딩 깨짐 방지용 */

import { MAX_AUTO_EDIT_VIDEOS } from "@/lib/shotform-auto-edit-types"

/** 재가공 AI편집(YouTube·TikTok) 탭 — 일시 비노출 */
export const MVP_REPROCESS_SOURCE_ENABLED = false

export const MVP_LABELS = {
  sourceFind: "1. 소스 찾기",
  tabKeyword: "키워드로 소스 찾기",
  tabDirectUrl: `URL 직접 입력 (다중 소스 리믹스, 최대 ${MAX_AUTO_EDIT_VIDEOS}개)`,
  tabReprocess: "재가공 AI편집 (YouTube·TikTok)",
  keywordHint:
    "한국어 키워드를 입력한 뒤 「중국어로 번역」을 누르세요. 번역이 끝나면 「소스찾기」가 활성화됩니다.",
  multiKeyword: "여러 키워드 (줄바꿈·쉼표)",
  keywordPlaceholder: "예: 차량용 청소기",
  multiKeywordPlaceholder: "차량용 청소기\n무선 차량 청소기",
  translating: "중국어 변환 중…",
  translateBtn: "중국어로 번역",
  translateFirst: "먼저 「중국어로 번역」을 눌러 주세요.",
  openaiKeyHint: "ShotForm 설정에서 OpenAI API 키를 저장해야 중국어 번역을 사용할 수 있습니다.",
  searching: "소스 찾는 중…",
  searchBtn: "소스찾기",
  directUrlHint:
    `도우인·샤오홍슈·TikTok URL을 입력한 뒤 「URL 해석」으로 영상을 확인하세요. 하단 「AI 리믹스」로 편집을 시작합니다. 기본 2칸, + 버튼으로 최대 ${MAX_AUTO_EDIT_VIDEOS}개까지 넣을 수 있으며, 리믹스는 버튼을 눌러야 시작됩니다.`,
  reprocessHint:
    "YouTube·TikTok URL을 넣고 「AI 리믹스」를 누르면 영상을 받아온 뒤 바로 리믹스가 시작됩니다.",
  sourceLoading: "도우인 · 샤오홍슈 · 틱톡 · 유튜브 검색 중…",
  steps: {
    urlInput: "URL 입력",
    urlResolve: "URL 해석",
    keywordInput: "키워드 입력",
    zhConvert: "중국어 변환",
    sourceSearch: "소스 검색",
    videoPick: "영상 선택",
    aiEdit: "AI 리믹스",
    videoEdit: "영상 편집",
    scriptSubtitle: "자막·대본",
    thumbnail: "썸네일",
    export: "보내기",
    sourceCollect: "소스 수집",
  },
  footer: {
    direct:
      "URL을 해석하면 최대 {count}개 영상이 소스로 선택됩니다. 하단 「AI 리믹스」로 편집을 시작하세요. 이후 TTS·자막·썸네일·보내기 순으로 진행합니다.",
    reprocess:
      "URL 해석 후 AI 리믹스가 바로 실행됩니다. 이후 TTS·자막·썸네일·보내기까지 기존과 같습니다.",
    keyword:
      "도우인·샤오홍슈·틱톡·유튜브에서 영상을 최대 {max}개까지 골라 AI 리믹스를 실행하세요. 이후 영상 편집에서 TTS·자막을 만들고 썸네일·보내기까지 이어갑니다.",
  },
  videoCard: {
    presenterTitle: "입방송·블로거 소개 영상 (리믹스 제외)",
    deselect: "선택 해제",
    add: "영상에 추가",
    douyin: "도우인",
    xhs: "샤오홍슈",
    tiktok: "틱톡",
    youtube: "유튜브",
    presenterBadge: "입방송 추정",
    sourceWarning: {
      negative: "비추천 리뷰",
      long: "긴 영상",
      comparison: "여러 제품 비교",
    },
    length: "길이",
    views: "조회",
    likes: "좋아요",
    relevance: "관련도",
    openOriginal: "원본 보기",
  },
  platform: {
    douyinTitle: "도우인 (Douyin)",
    xhsTitle: "샤오홍슈 (XHS)",
    tiktokTitle: "틱톡 (TikTok)",
    youtubeTitle: "유튜브 (YouTube Shorts)",
    videoCount: "영상",
    countUnit: "건",
    retrying: "다시 찾는 중",
    retry: "다시 소스 찾기",
    retryingEmpty: "다시 소스 찾는 중",
    empty: "표시할 영상이 없습니다.",
    emptySameQuery: "「다시 소스 찾기」를 누르면 같은 검색어로 다시 시도합니다.",
    notSearched: "이전에 저장된 프로젝트라 아직 검색하지 않았습니다. 「다시 소스 찾기」를 눌러 주세요.",
    xhsDirect: "샤오홍슈에서 직접 찾기",
    pasteLinks: "복사한 링크 가져오기",
    pasting: "영상 가져오는 중",
    xhsLogin: "샤오홍슈 로그인 방법 보기",
    xhsDirectHint:
      "샤오홍슈에 로그인해 영상을 연 뒤 공유 → 「링크 복사」를 누르고, 여기로 돌아와 「복사한 링크 가져오기」를 누르세요. 영상이 바로 담겨요.",
    emptyXhs: "「다시 소스 찾기」로 최대 {max}회까지 재시도할 수 있습니다.",
  },
  errors: {
    saveFailed: "저장에 실패했습니다.",
    noUserId: "로그인 사용자 ID가 없습니다. 다시 로그인 후 시도해 주세요.",
    presenterPick:
      "입방송·블로거 소개 영상은 리믹스에 넣을 수 없습니다. 다른 영상을 골라 주세요.",
    maxPicks: "최대 {max}개까지만 선택할 수 있습니다.",
    maxEdit: "리믹스는 최대 {max}개 영상까지만 가능합니다.",
    urlRefreshed: "{count}개 영상의 만료된 URL을 갱신했습니다.",
    urlRefreshFail: "{first} 외 {rest}개 URL 갱신 실패",
    urlRefreshDone: "{count}개 URL 갱신 완료",
    urlRefreshErrors: "{count}개 갱신 실패",
    keywordRequired: "키워드를 입력해 주세요.",
    openaiKey: "ShotForm 설정에서 OpenAI API 키를 저장해 주세요.",
    sourceFail: "소스 찾기 실패",
    network: "네트워크 오류",
    searchFirst: "먼저 소스찾기를 실행해 주세요.",
    retryFail: "재시도 실패",
  },
} as const

export function formatVideoPickLabel(count: number, max: number): string {
  return `영상 선택 (${count}/${max})`
}

export function formatSearchRetryNotice(queries: string[], counts: Array<[label: string, count: number]>): string {
  return `검색어「${queries.join(" · ")}」— ${counts.map(([label, n]) => `${label} ${n}건`).join(" · ")}`
}
