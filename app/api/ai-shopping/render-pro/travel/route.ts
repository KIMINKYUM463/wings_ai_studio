import crypto from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import { NextResponse } from "next/server"
import { RENDER_ROOT } from "@/lib/ai-shopping-render/engine"
import { renderTravelVideo, validateTravelRenderJob, type TravelRenderJob } from "@/lib/travel-shorts/server-render"

export const runtime = "nodejs"
// render-pro 아래에 둬서 클라우드 PC 로 넘어가는 기존 경로·결과 조회(/render-pro/[id])를 그대로 씀
export const maxDuration = 300

/** 여행쇼핑숏폼 고화질 렌더 시작 → id. 진행은 GET /api/ai-shopping/render-pro/{id}?status */
export async function POST(req: Request) {
  let job: TravelRenderJob
  try {
    job = validateTravelRenderJob(await req.json())
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "잘못된 요청" }, { status: 400 })
  }
  const id = crypto.randomBytes(8).toString("hex")
  const dir = path.join(RENDER_ROOT, id)
  await fs.mkdir(dir, { recursive: true })
  const status = (s: { state: "running" | "done" | "error"; progress?: number; error?: string }) =>
    fs.writeFile(path.join(dir, "status.json"), JSON.stringify(s))
  await status({ state: "running", progress: 0 })
  void (async () => {
    const work = path.join(dir, "work")
    try {
      const out = await renderTravelVideo(job, work, (r) => void status({ state: "running", progress: r }).catch(() => {}))
      await fs.rename(out, path.join(dir, "out.mp4"))
      await status({ state: "done", progress: 1 })
    } catch (e) {
      console.error("[render-pro/travel] 실패:", e)
      await status({ state: "error", error: e instanceof Error ? e.message : "렌더링 실패" }).catch(() => {})
    } finally {
      await fs.rm(work, { recursive: true, force: true }).catch(() => {})
    }
  })()
  return NextResponse.json({ id, url: `/api/ai-shopping/render-pro/${id}` }, { status: 202 })
}
