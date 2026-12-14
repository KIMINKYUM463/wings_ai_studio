import type { ReactNode } from "react"

/** AI 영상을 만드는 Server Action 이 중간에 끊기지 않도록 */
export const maxDuration = 300

export default function TravelShoppingLayout({ children }: { children: ReactNode }) {
  return children
}
