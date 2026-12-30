import { extractLinks } from "./wings-shopping-v2/search/links.ts"

/** 「복사한 링크 가져오기」: 방금 복사한 글에서 링크를 꺼낸다 (브라우저 전용, 버튼을 눌렀을 때만) */
export async function readCopiedLinks(): Promise<{ links: string[]; error?: string }> {
  let copied: string
  try {
    copied = await navigator.clipboard.readText()
  } catch {
    return { links: [], error: "브라우저가 복사한 내용을 읽지 못하게 막았어요. 링크 칸을 누르고 Ctrl+V(맥은 ⌘V)로 붙여 넣어 주세요." }
  }
  const links = extractLinks(copied)
  return links.length ? { links } : { links, error: "복사한 내용에 링크가 없어요. 영상에서 공유 → 「링크 복사」를 누른 뒤 다시 눌러 주세요." }
}
