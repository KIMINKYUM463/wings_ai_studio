import { voicePreviewBgmSrc } from "../shotform-factory-voice-preview-bgm.ts"
import { wingsSsulBgmSrc } from "../wings-ssul-bgm.ts"

type TravelBgm = { id: string; label: string; src: string }

/** 썰쇼핑숏폼 곡 번호 → 분위기 이름. 이름은 소리 분석(earshot, 2026-12-14)으로 붙임 */
const MOODS: Array<{ label: string; tracks: Array<[id: string, label: string]> }> = [
  { label: "희망차고 밝은", tracks: [["10", "맑은 아침"], ["6", "오후 햇살"], ["2", "가벼운 산책"], ["7", "바다로 드라이브"], ["4", "여행 출발"], ["11", "신나게 달려"]] },
  { label: "귀엽고 경쾌한", tracks: [["9", "우쿨렐레 나들이"], ["1", "통통 마림바"], ["5", "아기자기 피아노"], ["3", "폴짝폴짝 피아노"], ["8", "장난기 가득"], ["15", "엉뚱 발랄 1"], ["16", "엉뚱 발랄 2"]] },
  { label: "감성, 편안한", tracks: [["12", "로맨틱한 저녁"], ["17", "느긋한 비트 1"], ["18", "느긋한 비트 2"]] },
  { label: "궁금하게 만드는", tracks: [["19", "살금살금 재즈 1"], ["20", "살금살금 재즈 2"]] },
  { label: "신나는", tracks: [["13", "클럽 하우스"], ["14", "상큼한 인디팝"]] },
]

/** 썰쇼핑숏폼 배경음악. 예전 프로젝트의 "1"~"5"(옛 배경음)와 겹치지 않게 앞에 ssul- 을 붙임 */
export const TRAVEL_BGM_GROUPS: Array<{ label: string; tracks: TravelBgm[] }> = MOODS.map((g) => ({
  label: g.label,
  tracks: g.tracks.map(([id, label]) => ({ id: `ssul-${id}`, label, src: wingsSsulBgmSrc(id)! })),
}))

export const TRAVEL_BGM: TravelBgm[] = TRAVEL_BGM_GROUPS.flatMap((g) => g.tracks)

export const travelBgmSrc = (id: string): string | null => TRAVEL_BGM.find((t) => t.id === id)?.src ?? voicePreviewBgmSrc(id)

/** 인디팝만 원본이 8dB 커서 목소리를 덮음 → 줄임 */
export const travelBgmVolume = (id: string, pct: number): number => (id === "ssul-14" ? pct * 0.4 : pct)
