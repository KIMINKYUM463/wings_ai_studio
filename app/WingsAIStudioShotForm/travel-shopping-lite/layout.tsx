import type { Metadata } from "next"
import type { ReactNode } from "react"

export const metadata: Metadata = {
  title: "윙스 여행쇼핑숏폼 Lite",
  description: "쿠팡트래블 숙소 링크로 여행 숏폼 만들기",
}

/** 대본·목소리처럼 오래 걸리는 작업 */
export const maxDuration = 300

export default function TravelLiteLayout({ children }: { children: ReactNode }) {
  return children
}
