"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  Home,
  ImagePlus,
  Loader2,
  MoreHorizontal,
  Pencil,
  Link2,
  Plane,
  PlaneTakeoff,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AUTO_BUILD_STAGES,
  SEVEN_CUT_STAGES,
  autoBuildFromCoupang,
  autoBuildFromPhotos,
  type AutoBuildStageId,
  type SevenCutStageId,
} from "@/lib/travel-shorts/auto-build";
import { shotformReplicateKey } from "@/lib/travel-shorts/animate";
import {
  deleteTravelProject,
  listTravelProjects,
  loadTravelProject,
  saveTravelProject,
} from "@/lib/travel-shorts/store";
import {
  SEVEN_CUT_SIZE,
  TRAVEL_MAX_PHOTOS,
  TRAVEL_STEPS,
  newTravelProject,
  type TravelProject,
  type TravelStep,
} from "@/lib/travel-shorts/types";
import { TravelInfoStep } from "./TravelInfoStep";
import { TravelPhotosStep } from "./TravelPhotosStep";
import { TravelPreviewStep } from "./TravelPreviewStep";
import { TravelScriptStep } from "./TravelScriptStep";
import { TravelVoiceStep } from "./TravelVoiceStep";
import { TravelTemplateStep } from "./TravelTemplateStep";
import {
  ErrorNote,
  assertPhotoOpens,
  btnGhost,
  inputClass,
  isPhotoFile,
} from "./travel-ui";

const AUTOSAVE_MS = 600;

/** 단계별 완료 여부 — 탭에 체크 표시 */
function stepDone(project: TravelProject, step: TravelStep): boolean {
  switch (step) {
    case "info":
      return Boolean(
        project.info.placeName.trim() || project.info.region.trim(),
      );
    case "photos":
      return project.photos.length >= 2;
    case "script":
      return project.variants.length > 0;
    case "template":
      return Boolean(project.audio) || project.step === "voice" || project.step === "preview";
    case "voice":
      return Boolean(project.audio);
    case "preview":
      return false;
  }
}

function relativeTime(ts: number): string {
  const sec = Math.max(0, Date.now() - ts) / 1000;
  if (sec < 60) return "방금 전";
  if (sec < 3600) return `${Math.floor(sec / 60)}분 전`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}시간 전`;
  if (sec < 86400 * 7) return `${Math.floor(sec / 86400)}일 전`;
  return new Date(ts).toLocaleDateString("ko-KR");
}

/** 프로젝트 카드 커버 — 첫 사진 */
function Cover({ blob }: { blob?: Blob }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!blob) return setUrl("");
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  if (!url) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[linear-gradient(135deg,#0a7c86_0%,#0e3a40_100%)]">
        <Plane className="h-8 w-8 -rotate-12 text-white/50" />
      </div>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="" className="h-full w-full object-cover" />;
}

const focusRing =
  "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25";

/** 자동 만들기 진행 단계 표시 (쿠팡 링크·사진 7장 공용) */
function StageList({
  stages,
  current,
  detail,
}: {
  stages: ReadonlyArray<{ id: string; label: string }>;
  current: string;
  detail?: string;
}) {
  const currentIndex = stages.findIndex((s) => s.id === current);
  return (
    <ol className="mt-6 grid gap-2 sm:grid-cols-2" aria-live="polite">
      {stages.map((stage, i) => {
        const state =
          i < currentIndex ? "done" : i === currentIndex ? "active" : "todo";
        return (
          <li
            key={stage.id}
            className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm ${
              state === "active"
                ? "bg-[#eaf5f6] font-semibold text-[#0e1016]"
                : state === "done"
                  ? "text-[#0a7c86]"
                  : "text-[#9aa0ad]"
            }`}
          >
            {state === "done" ? (
              <Check className="h-4 w-4 shrink-0" />
            ) : state === "active" ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#0a7c86] motion-reduce:animate-none" />
            ) : (
              <span className="h-4 w-4 shrink-0 rounded-full border-2 border-[#d5d9e1]" />
            )}
            <span className="min-w-0">
              {stage.label}
              {state === "active" && detail ? (
                <span className="block truncate text-xs font-normal text-[#5c6170]">
                  {detail}
                </span>
              ) : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export default function TravelShoppingPage() {
  const [projects, setProjects] = useState<TravelProject[]>([]);
  const [project, setProject] = useState<TravelProject | null>(null);
  const [loading, setLoading] = useState(true);
  const [newName, setNewName] = useState("");
  const [saveState, setSaveState] = useState<"saved" | "saving" | "error">(
    "saved",
  );
  const [error, setError] = useState("");
  /** 자동 만들기가 중간에 멈췄을 때 프로젝트 화면 위에 띄우는 안내 */
  const [notice, setNotice] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [building, setBuilding] = useState<{
    stage: AutoBuildStageId;
    detail?: string;
  } | null>(null);
  const [sevenBuilding, setSevenBuilding] = useState<{
    stage: SevenCutStageId;
    detail?: string;
  } | null>(null);
  const [sevenAnimate, setSevenAnimate] = useState(false);
  const [sevenVoice, setSevenVoice] = useState(false);
  const [hasReplicate, setHasReplicate] = useState(false);
  const sevenInput = useRef<HTMLInputElement>(null);
  const stepNav = useRef<HTMLElement>(null);
  const openStep = project?.step;
  // 휴대폰에서는 4·5단계가 화면 밖이라 지금 단계를 가운데로 (scrollIntoView 는 페이지까지 움직임)
  useEffect(() => {
    const nav = stepNav.current;
    const now = nav?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!nav || !now) return;
    const a = now.getBoundingClientRect();
    const b = nav.getBoundingClientRect();
    nav.scrollLeft += a.left + a.width / 2 - (b.left + b.width / 2);
  }, [openStep]);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(
    null,
  );
  const dirtyRef = useRef(false);

  const refreshList = useCallback(async () => {
    try {
      setProjects(await listTravelProjects());
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "프로젝트 목록을 불러오지 못했습니다.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshList();
    setHasReplicate(Boolean(shotformReplicateKey()));
  }, [refreshList]);

  /** 변경 후 잠깐 기다렸다가 저장 (타이핑마다 저장하지 않도록) */
  useEffect(() => {
    if (!project || !dirtyRef.current) return;
    setSaveState("saving");
    const timer = window.setTimeout(() => {
      saveTravelProject(project)
        .then(() => {
          dirtyRef.current = false;
          setSaveState("saved");
        })
        .catch(() => setSaveState("error"));
    }, AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
  }, [project]);

  const update = useCallback((fn: (prev: TravelProject) => TravelProject) => {
    dirtyRef.current = true;
    setProject((prev) =>
      prev ? { ...fn(prev), updatedAt: Date.now() } : prev,
    );
  }, []);

  const goStep = (step: TravelStep) => update((p) => ({ ...p, step }));

  const create = async () => {
    const created = newTravelProject(newName.trim() || "새 여행 숏폼");
    await saveTravelProject(created);
    setNewName("");
    setProject(created);
  };

  const buildFromLink = async () => {
    const url = linkUrl.trim();
    if (!url || building) return;
    setError("");
    setNotice("");
    setBuilding({ stage: "import" });
    try {
      const result = await autoBuildFromCoupang(
        newTravelProject("쿠팡 링크 숏폼"),
        url,
        {
          onStage: (stage, detail) => setBuilding({ stage, detail }),
          onProject: (p) => void saveTravelProject(p),
        },
      );
      await saveTravelProject(result.project);
      dirtyRef.current = false;
      setLinkUrl("");
      setNotice(result.error ?? "");
      setProject(result.project);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "쿠팡 링크를 불러오지 못했습니다.",
      );
    } finally {
      setBuilding(null);
    }
  };

  const buildFromPhotos = async (list: FileList | null) => {
    const files = Array.from(list ?? [])
      .filter(isPhotoFile)
      .slice(0, TRAVEL_MAX_PHOTOS);
    if (!files.length || building || sevenBuilding) return;
    setError("");
    setNotice("");
    setSevenBuilding({ stage: "classify" });
    try {
      for (const f of files) await assertPhotoOpens(f);
      const result = await autoBuildFromPhotos(
        newTravelProject("사진 7장 숏폼"),
        files,
        { animate: sevenAnimate && hasReplicate, voice: sevenVoice },
        {
          onStage: (stage, detail) => setSevenBuilding({ stage, detail }),
          onProject: (p) => void saveTravelProject(p),
        },
      );
      await saveTravelProject(result.project);
      dirtyRef.current = false;
      setNotice(result.error ?? result.note ?? "");
      setProject(result.project);
    } catch (e) {
      setError(e instanceof Error ? e.message : "사진으로 만들지 못했습니다.");
    } finally {
      setSevenBuilding(null);
      if (sevenInput.current) sevenInput.current.value = "";
    }
  };

  const open = async (id: string) => {
    const found = await loadTravelProject(id);
    if (found) {
      setNotice("");
      setProject(found);
    }
  };

  /** 지금 프로젝트를 저장하고 다른 프로젝트로 (외국어 버전과 원본 오가기) */
  const openOther = async (id: string) => {
    if (project && dirtyRef.current) await saveTravelProject(project);
    dirtyRef.current = false;
    await open(id);
    window.scrollTo(0, 0);
  };

  const remove = async (id: string) => {
    if (
      !window.confirm(
        "이 프로젝트를 삭제할까요? 사진과 음성도 함께 지워집니다.",
      )
    )
      return;
    await deleteTravelProject(id);
    await refreshList();
  };

  const commitRename = async () => {
    if (!renaming) return;
    const target = projects.find((p) => p.id === renaming.id);
    const name = renaming.name.trim();
    setRenaming(null);
    if (!target || !name || name === target.name) return;
    await saveTravelProject({ ...target, name, updatedAt: Date.now() });
    await refreshList();
  };

  const backToList = async () => {
    if (project && dirtyRef.current) await saveTravelProject(project);
    dirtyRef.current = false;
    setNotice("");
    setProject(null);
    await refreshList();
  };

  if (!project) {
    return (
      <div className="light-keep min-h-screen bg-[#f5f6fa] text-[#0e1016] antialiased">
        <div className="mx-auto max-w-6xl px-4 pb-24 pt-6 sm:px-6 md:pt-8">
          <div>
            <Link
              href="/WingsAIStudioShotForm"
              className={`inline-flex items-center gap-1.5 rounded-lg text-sm font-medium text-[#5c6170] hover:text-[#0e1016] ${focusRing}`}
            >
              <ArrowLeft className="h-4 w-4" />
              숏폼 홈
            </Link>
          </div>

          <header className="mt-10 md:mt-14">
            <p className="text-sm font-bold text-[#0a7c86]">AI 여행쇼핑숏폼</p>
            <h1 className="mt-3 text-[38px] font-black leading-[1.08] tracking-[-0.04em] sm:text-5xl md:text-[60px]">
              숙소 사진만 올리면,
              <br />
              <span className="text-[#5c6170]">떠나고 싶어지는 숏폼.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#5c6170]">
              AI가 사진 순서와 대본, 배경음까지 맞춰 세로 영상으로 만들어요. 아직 숙소를
              못 정했다면 아래 지도에서 다른 채널 반응이 터진 곳을 골라 보세요.
            </p>
          </header>

          {/* 사진만 올리면 끝 — 물놀이 3 · 여기만의 공간 2 · 객실 2 */}
          <section
            aria-labelledby="seven-cut-title"
            className="mt-10 rounded-[24px] border-2 border-[#0a7c86] bg-white p-6 shadow-[0_30px_60px_-30px_rgba(14,16,22,0.28)] sm:p-8"
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <h2
                  id="seven-cut-title"
                  className="text-2xl font-black tracking-[-0.03em]"
                >
                  사진 올려서 바로 만들기
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-[#5c6170]">
                  물놀이 3장 · 여기만의 공간 2장 · 객실 2장, 이렇게 {SEVEN_CUT_SIZE}장이면
                  가장 좋아요. AI가 사진을 골라 물놀이 장면부터 배치하고, 짧게 끊기는
                  자막 대본 3가지와 배경음까지 넣어 20초 영상으로 만들어요.
                </p>
                <label
                  className={`mt-3 flex flex-wrap items-center gap-x-2 text-sm ${hasReplicate ? "text-[#2a2e38]" : "text-[#9aa0ad]"}`}
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[#0a7c86]"
                    checked={sevenAnimate && hasReplicate}
                    disabled={!hasReplicate || sevenBuilding !== null}
                    onChange={(e) => setSevenAnimate(e.target.checked)}
                  />
                  사진을 움직이는 AI 영상으로 만들기
                  <span className="text-xs text-[#5c6170]">
                    {hasReplicate
                      ? "· Replicate 요금이 장마다 나가요, 장당 1~2분"
                      : "· 숏폼 홈 → 설정에서 Replicate 키를 넣으면 켤 수 있어요"}
                  </span>
                </label>
                <label className="mt-2 flex flex-wrap items-center gap-x-2 text-sm text-[#2a2e38]">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[#0a7c86]"
                    checked={sevenVoice}
                    disabled={sevenBuilding !== null}
                    onChange={(e) => setSevenVoice(e.target.checked)}
                  />
                  AI 목소리 넣기
                  <span className="text-xs text-[#5c6170]">
                    · 끄면 인스타 여행 릴스 대부분처럼 배경음과 자막만
                  </span>
                </label>
              </div>
              <input
                ref={sevenInput}
                type="file"
                accept="image/*"
                multiple
                hidden
                aria-label="숙소 사진 선택"
                onChange={(e) => void buildFromPhotos(e.target.files)}
              />
              <Button
                type="button"
                disabled={building !== null || sevenBuilding !== null}
                onClick={() => sevenInput.current?.click()}
                className="h-14 shrink-0 rounded-2xl bg-[#0a7c86] px-7 text-base font-black text-white hover:bg-[#086a73]"
              >
                {sevenBuilding ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" />
                ) : (
                  <ImagePlus className="mr-2 h-4 w-4" aria-hidden />
                )}
                {sevenBuilding ? "만드는 중" : "사진 골라서 만들기"}
              </Button>
            </div>
            {sevenBuilding ? (
              <StageList
                stages={SEVEN_CUT_STAGES}
                current={sevenBuilding.stage}
                detail={sevenBuilding.detail}
              />
            ) : null}
          </section>

          {/* 보조: 쿠팡 링크가 이미 있으면 자동으로 끝까지 */}
          <div className="mt-4 rounded-2xl border border-[#e3e6ec] bg-white/60 p-3 sm:pl-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <span className="shrink-0 text-sm font-semibold text-[#2a2e38]">
                쿠팡 링크로 자동 완성
              </span>
              <Input
                id="travel-link"
                value={linkUrl}
                disabled={building !== null}
                onChange={(e) => setLinkUrl(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void buildFromLink()}
                className={`${inputClass} mt-0`}
                placeholder="https://trip.coupang.com/tp/products/... (사진·대본·음성까지 한 번에)"
                aria-label="쿠팡 트래블 링크"
              />
              <Button
                type="button"
                disabled={building !== null || !linkUrl.trim()}
                onClick={() => void buildFromLink()}
                className={`${btnGhost} shrink-0`}
              >
                {building ? (
                  <Loader2 className="mr-1 h-4 w-4 animate-spin motion-reduce:animate-none" />
                ) : (
                  <Link2 className="mr-1 h-4 w-4" />
                )}
                {building ? "만드는 중" : "자동으로 만들기"}
              </Button>
            </div>
              {building ? (
                <StageList
                  stages={AUTO_BUILD_STAGES}
                  current={building.stage}
                  detail={building.detail}
                />
              ) : null}
          </div>

          <ErrorNote message={error} />

          {/* 보딩패스 — 숙소를 아직 못 정한 경우: 프로젝트 만들기 → 1단계 숙소 지도 */}
          <section
            aria-labelledby="map-start-title"
            className="relative mt-10 grid overflow-hidden rounded-[24px] bg-white shadow-[0_1px_2px_rgba(14,16,22,0.05),0_30px_60px_-30px_rgba(14,16,22,0.28)] md:grid-cols-[1fr_260px]"
          >
            <div className="p-6 sm:p-8">
              <h2
                id="map-start-title"
                className="text-xl font-black tracking-[-0.02em]"
              >
                숙소부터 고르고 싶다면
              </h2>

              <div className="mt-5 flex items-end gap-4">
                <div>
                  <p className="text-xs font-semibold text-[#9aa0ad]">출발</p>
                  <p className="text-3xl font-black tracking-[-0.03em] sm:text-4xl">
                    숙소 지도
                  </p>
                </div>
                <div className="relative mb-3 flex-1 border-t-2 border-dashed border-[#d5d9e1]">
                  <Plane className="absolute -top-[11px] left-1/2 h-5 w-5 -translate-x-1/2 rotate-45 bg-white text-[#0a7c86]" />
                </div>
                <div className="text-right">
                  <p className="text-xs font-semibold text-[#9aa0ad]">도착</p>
                  <p className="text-3xl font-black tracking-[-0.03em] sm:text-4xl">
                    숏폼
                  </p>
                </div>
              </div>

              <label
                htmlFor="travel-new-name"
                className="mt-7 block text-[13px] font-semibold text-[#2a2e38]"
              >
                프로젝트 이름{" "}
                <span className="font-normal text-[#5c6170]">
                  · 비워 두면 &apos;새 여행 숏폼&apos;
                </span>
              </label>
              <Input
                id="travel-new-name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void create()}
                className={`${inputClass} h-14 text-base md:text-base`}
                placeholder="예: 12월 강원 풀빌라 숏폼"
              />
              <p className="mt-3 text-sm text-[#5c6170]">
                만들면 바로 1단계 숙소 지도가 열려요. 숙소를 고른 뒤 사진·대본·목소리
                순서로 이어 갑니다.
              </p>
            </div>

            {/* 절취선 + 스텁 */}
            <div className="relative flex flex-col justify-between gap-6 border-t-2 border-dashed border-[#e3e6ec] bg-[#0a7c86] p-6 text-white sm:p-8 md:border-l-2 md:border-t-0 md:border-[#f5f6fa]/0">
              <span
                aria-hidden
                className="absolute -left-3 -top-3 hidden h-6 w-6 rounded-full bg-[#f5f6fa] md:block"
              />
              <span
                aria-hidden
                className="absolute -bottom-3 -left-3 hidden h-6 w-6 rounded-full bg-[#f5f6fa] md:block"
              />
              <span
                aria-hidden
                className="absolute inset-y-4 left-0 hidden border-l-2 border-dashed border-white/40 md:block"
              />
              <div>
                <p className="text-[28px] font-black leading-tight tracking-[-0.03em]">
                  지도에서 시작
                </p>
                <p className="mt-3 text-sm leading-relaxed text-white/75">
                  프로젝트는 이 브라우저에 저장돼요.
                </p>
              </div>
              <Button
                type="button"
                disabled={building !== null || sevenBuilding !== null}
                onClick={() => void create()}
                className={`h-14 w-full rounded-2xl bg-white text-base font-black text-[#0e1016] hover:bg-[#f0f7f8] disabled:bg-white/80 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/50`}
              >
                <PlaneTakeoff className="mr-2 h-5 w-5 text-[#0a7c86]" aria-hidden />
                프로젝트 만들기
              </Button>
            </div>
          </section>

          <section className="mt-16" aria-labelledby="travel-projects">
            <div className="mb-5 flex items-end justify-between gap-3 border-b border-[#e3e6ec] pb-4">
              <div>
                <h2
                  id="travel-projects"
                  className="text-2xl font-black tracking-[-0.03em]"
                >
                  내 프로젝트
                  {!loading && projects.length ? (
                    <span className="ml-2 text-base font-bold text-[#9aa0ad]">
                      {projects.length}
                    </span>
                  ) : null}
                </h2>
                <p className="mt-1 text-sm text-[#5c6170]">
                  이 브라우저에만 저장돼요. 다른 기기에서는 보이지 않아요.
                </p>
              </div>
            </div>

            {loading ? (
              <div
                className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3"
                aria-busy="true"
                aria-label="불러오는 중"
              >
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="overflow-hidden rounded-[20px] bg-white"
                  >
                    <div className="aspect-[4/3] animate-pulse bg-[#eceef3] motion-reduce:animate-none" />
                    <div className="space-y-2 p-5">
                      <div className="h-4 w-2/3 animate-pulse rounded bg-[#eceef3] motion-reduce:animate-none" />
                      <div className="h-3 w-1/3 animate-pulse rounded bg-[#eceef3] motion-reduce:animate-none" />
                    </div>
                  </div>
                ))}
              </div>
            ) : projects.length === 0 ? (
              <div className="rounded-[20px] border-2 border-dashed border-[#d5d9e1] px-6 py-16 text-center">
                <Plane className="mx-auto h-9 w-9 -rotate-12 text-[#c3c8d2]" />
                <p className="mt-4 text-lg font-bold">
                  아직 떠난 여행이 없어요
                </p>
                <p className="mt-1 text-sm text-[#5c6170]">
                  위에서 사진을 올리거나 지도에서 시작하면 첫 숏폼이 여기에 쌓입니다.
                </p>
              </div>
            ) : (
              <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {projects.map((p) => {
                  const stepIdx = TRAVEL_STEPS.findIndex(
                    (s) => s.id === p.step,
                  );
                  const stepLabel = TRAVEL_STEPS[stepIdx]?.label;
                  const isRenaming = renaming?.id === p.id;
                  return (
                    <li
                      key={p.id}
                      className="group relative overflow-hidden rounded-[20px] bg-white shadow-[0_1px_2px_rgba(14,16,22,0.05),0_12px_30px_-20px_rgba(14,16,22,0.25)] transition-shadow hover:shadow-[0_1px_2px_rgba(14,16,22,0.05),0_24px_48px_-24px_rgba(14,16,22,0.35)] motion-reduce:transition-none"
                    >
                      <div className="relative aspect-[4/3] overflow-hidden bg-[#eceef3]">
                        <div className="h-full w-full transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transform-none motion-reduce:transition-none">
                          <Cover blob={p.photos[0]?.blob} />
                        </div>
                        <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
                        <span className="absolute bottom-3 left-3 rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-[#0e1016]">
                          {stepIdx + 1}/{TRAVEL_STEPS.length} · {stepLabel}
                        </span>
                        <span className="absolute bottom-3 right-3 text-xs font-semibold text-white">
                          사진 {p.photos.length}장
                        </span>
                      </div>
                      <div className="p-5">
                        {isRenaming ? (
                          <Input
                            autoFocus
                            value={renaming.name}
                            onChange={(e) =>
                              setRenaming({ id: p.id, name: e.target.value })
                            }
                            onBlur={() => void commitRename()}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") void commitRename();
                              if (e.key === "Escape") setRenaming(null);
                            }}
                            aria-label="프로젝트 이름"
                            className={`${inputClass} relative z-10 mt-0 h-9 px-2.5 font-bold`}
                          />
                        ) : (
                          // 카드 전체를 덮는 클릭 영역 (after:inset-0)
                          <button
                            type="button"
                            onClick={() => void open(p.id)}
                            className={`block max-w-full truncate rounded text-left text-[17px] font-bold after:absolute after:inset-0 after:rounded-[20px] after:content-[''] ${focusRing}`}
                          >
                            {p.name}
                          </button>
                        )}
                        <p className="mt-0.5 truncate text-sm text-[#5c6170]">
                          {[p.info.placeName, p.info.region]
                            .filter(Boolean)
                            .join(" · ") || "숙소 미입력"}
                        </p>
                        <div className="mt-4 flex items-center gap-3">
                          <div
                            className="flex flex-1 gap-1"
                            role="img"
                            aria-label={`진행 ${stepIdx + 1}/${TRAVEL_STEPS.length}단계`}
                          >
                            {TRAVEL_STEPS.map((s, i) => (
                              <span
                                key={s.id}
                                className={`h-1 flex-1 rounded-full ${
                                  stepDone(p, s.id) || i < stepIdx
                                    ? "bg-[#0a7c86]"
                                    : i === stepIdx
                                      ? "bg-[#0a7c86]/40"
                                      : "bg-[#e3e6ec]"
                                }`}
                              />
                            ))}
                          </div>
                          <time
                            className="shrink-0 text-xs text-[#9aa0ad]"
                            dateTime={new Date(p.updatedAt).toISOString()}
                          >
                            {relativeTime(p.updatedAt)}
                          </time>
                        </div>
                      </div>

                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            aria-label={`${p.name} 메뉴`}
                            className={`absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-[#0e1016] shadow-sm backdrop-blur hover:bg-white ${focusRing}`}
                          >
                            <MoreHorizontal className="h-5 w-5" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          align="end"
                          className="light-keep min-w-[160px] rounded-xl border-[#e3e6ec] bg-white p-1.5 text-[#0e1016]"
                        >
                          <DropdownMenuItem
                            className="rounded-lg px-3 py-2 text-sm"
                            onSelect={() => void open(p.id)}
                          >
                            <Plane className="h-4 w-4" />
                            열기
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="rounded-lg px-3 py-2 text-sm"
                            onSelect={() =>
                              setRenaming({ id: p.id, name: p.name })
                            }
                          >
                            <Pencil className="h-4 w-4" />
                            이름 바꾸기
                          </DropdownMenuItem>
                          <DropdownMenuSeparator className="bg-[#eceef3]" />
                          <DropdownMenuItem
                            variant="destructive"
                            className="rounded-lg px-3 py-2 text-sm"
                            onSelect={() => void remove(p.id)}
                          >
                            <Trash2 className="h-4 w-4" />
                            삭제
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    );
  }

  const stepIndex = TRAVEL_STEPS.findIndex((s) => s.id === project.step);
  const next = () =>
    goStep(TRAVEL_STEPS[Math.min(stepIndex + 1, TRAVEL_STEPS.length - 1)]!.id);
  const stepProps = { project, update, onNext: next };

  return (
    <div className="light-keep min-h-screen bg-[#f5f6fa] text-[#0e1016] antialiased">
      <header className="sticky top-0 z-30 border-b border-[#e3e6ec] bg-[#f5f6fa]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 pt-4 sm:px-6">
          <div className="min-w-0 flex-1">
            <nav
              aria-label="경로"
              className="flex items-center gap-2 text-[13px] text-[#5c6170]"
            >
              <Link
                href="/WingsAIStudioShotForm"
                className={`rounded hover:text-[#0e1016] ${focusRing}`}
                aria-label="숏폼 홈"
              >
                <Home className="h-4 w-4" />
              </Link>
              <span className="text-[#c3c8d2]">/</span>
              <button
                type="button"
                className={`rounded font-medium hover:text-[#0e1016] ${focusRing}`}
                onClick={() => void backToList()}
              >
                여행쇼핑숏폼
              </button>
            </nav>
            <Input
              value={project.name}
              onChange={(e) => update((p) => ({ ...p, name: e.target.value }))}
              className="mt-1 h-10 max-w-xl border-transparent bg-transparent px-0 text-xl font-black tracking-[-0.02em] text-[#0e1016] shadow-none hover:border-[#e3e6ec] hover:px-2 focus-visible:border-[#0a7c86] focus-visible:bg-white focus-visible:px-2 focus-visible:ring-[#0a7c86]/15 md:text-xl"
              aria-label="프로젝트 이름"
            />
          </div>
          <span
            role="status"
            className={`inline-flex shrink-0 items-center gap-2 rounded-full border bg-white px-3 py-1.5 text-xs font-semibold ${
              saveState === "error"
                ? "border-[#f3c7c3] text-[#a3271c]"
                : "border-[#e3e6ec] text-[#5c6170]"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                saveState === "saving"
                  ? "animate-pulse bg-[#e0a43a] motion-reduce:animate-none"
                  : saveState === "error"
                    ? "bg-[#d23b2f]"
                    : "bg-[#0a7c86]"
              }`}
            />
            {saveState === "saving"
              ? "저장 중…"
              : saveState === "error"
                ? "저장 실패"
                : "자동 저장됨"}
          </span>
        </div>

        <nav
          aria-label="제작 단계"
          ref={stepNav}
          className="mx-auto max-w-6xl overflow-x-auto [scrollbar-width:none] px-4 pb-4 pt-3 sm:px-6"
        >
          <ol className="flex min-w-max items-center gap-1">
            {TRAVEL_STEPS.map((step, index) => {
              const active = step.id === project.step;
              const done = stepDone(project, step.id);
              return (
                <li key={step.id} className="flex items-center gap-1">
                  {index > 0 ? (
                    <span
                      aria-hidden
                      className={`h-px w-4 sm:w-8 ${done || active ? "bg-[#0a7c86]" : "bg-[#d5d9e1]"}`}
                    />
                  ) : null}
                  <button
                    type="button"
                    onClick={() => goStep(step.id)}
                    aria-current={active ? "step" : undefined}
                    className={`flex items-center gap-2.5 rounded-full py-1.5 pl-1.5 pr-4 text-left transition-colors motion-reduce:transition-none ${focusRing} ${
                      active
                        ? "bg-[#0e1016] text-white"
                        : "text-[#0e1016] hover:bg-white"
                    }`}
                  >
                    <span
                      className={`flex h-8 w-8 items-center justify-center rounded-full text-[13px] font-black ${
                        active
                          ? "bg-[#0a7c86] text-white"
                          : done
                            ? "bg-[#eaf5f6] text-[#0a7c86]"
                            : "border border-[#d5d9e1] bg-white text-[#5c6170]"
                      }`}
                    >
                      {done && !active ? (
                        <Check className="h-4 w-4" />
                      ) : (
                        index + 1
                      )}
                    </span>
                    <span>
                      <span className="block text-sm font-bold leading-tight">
                        {step.label}
                      </span>
                      <span
                        className={`hidden text-xs leading-tight sm:block ${active ? "text-white/65" : "text-[#5c6170]"}`}
                      >
                        {step.description}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 md:py-10">
        {notice ? (
          <p
            role="status"
            className="mb-5 rounded-xl border border-[#f0dcae] bg-[#fdf8ec] px-4 py-3 text-sm leading-relaxed text-[#7a5410]"
          >
            {notice}
          </p>
        ) : null}
        {project.step === "info" ? <TravelInfoStep {...stepProps} /> : null}
        {project.step === "photos" ? <TravelPhotosStep {...stepProps} /> : null}
        {project.step === "script" ? <TravelScriptStep {...stepProps} /> : null}
        {project.step === "template" ? <TravelTemplateStep {...stepProps} /> : null}
        {project.step === "voice" ? <TravelVoiceStep {...stepProps} /> : null}
        {project.step === "preview" ? (
          <TravelPreviewStep
            key={project.id}
            project={project}
            update={update}
            onOpenProject={(id) => void openOther(id)}
          />
        ) : null}
      </main>
    </div>
  );
}
