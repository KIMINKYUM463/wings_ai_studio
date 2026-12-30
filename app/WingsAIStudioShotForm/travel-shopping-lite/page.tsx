"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Play, Plus, Settings, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { newLiteProject } from "@/lib/travel-shorts/lite";
import {
  deleteTravelProject,
  listTravelProjects,
  saveTravelProject,
} from "@/lib/travel-shorts/store";
import {
  TRAVEL_STEPS,
  type TravelProject,
  type TravelStep,
} from "@/lib/travel-shorts/types";
import { TravelInfoStep } from "../travel-shopping/TravelInfoStep";
import { TravelPhotosStep } from "../travel-shopping/TravelPhotosStep";
import { TravelPreviewStep } from "../travel-shopping/TravelPreviewStep";
import { TravelScriptStep } from "../travel-shopping/TravelScriptStep";
import { TravelTemplateStep } from "../travel-shopping/TravelTemplateStep";
import { TravelVoiceStep } from "../travel-shopping/TravelVoiceStep";
import {
  ErrorNote,
  btnPrimary,
  inputClass,
  labelClass,
  useBlobUrl,
} from "../travel-shopping/travel-ui";
import type { TravelClips } from "../travel-shopping/use-travel-clips";
import { useSharpPhotos } from "../travel-shopping/use-sharp-photos";
import { useTravelProject } from "../travel-shopping/use-travel-project";

const KEY = "shotform_gemini_api_key";
/** 사진을 영상으로 만드는 기능은 라이트판에 없음 */
const NO_CLIPS: TravelClips = { working: [], error: "", make: async () => {} };
const focusRing =
  "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25";

/** 오른쪽 위 톱니바퀴. 사진 고르기·대본·목소리를 모두 제미나이 키 하나로 */
function KeySettings({
  saved,
  open,
  onOpenChange,
  onSave,
}: {
  saved: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: () => void;
}) {
  const [value, setValue] = useState("");
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setValue("");
        onOpenChange(next);
      }}
    >
      <DialogTrigger
        aria-label={saved ? "API 키 설정" : "API 키 설정 (키가 필요해요)"}
        className={`relative grid h-11 w-11 shrink-0 place-items-center rounded-full border border-[#e3e6ec] bg-white text-[#0e1016] hover:border-[#c9ced8] ${focusRing}`}
      >
        <Settings className="h-5 w-5" aria-hidden />
        {saved ? null : (
          <span className="absolute right-0 top-0 h-3 w-3 rounded-full border-2 border-white bg-[#d4261c]" />
        )}
      </DialogTrigger>
      <DialogContent className="border-[#e3e6ec] bg-white text-[#0e1016] sm:max-w-md">
        <DialogTitle className="text-xl font-black">API 키 설정</DialogTitle>
        <DialogDescription className="break-keep text-[15px] leading-relaxed text-[#5c6170]">
          사진 고르기, 대본, 목소리에 제미나이 키를 써요. 이 브라우저에
          저장되고, AI를 쓸 때만 서버를 거쳐 구글로 전달돼요.
        </DialogDescription>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            localStorage.setItem(KEY, value.trim());
            setValue("");
            onSave();
            onOpenChange(false);
          }}
        >
          <label htmlFor="lite-key" className={labelClass}>
            제미나이 API 키
          </label>
          <input
            id="lite-key"
            type="password"
            autoComplete="off"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={
              saved
                ? "저장돼 있어요. 바꾸려면 새 키를 넣으세요"
                : "키를 붙여 넣으세요"
            }
            className={`${inputClass} w-full border`}
          />
          <div className="mt-4 flex items-center justify-between gap-3">
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className={`rounded py-2 text-[15px] font-bold text-[#0a7c86] underline underline-offset-4 ${focusRing}`}
            >
              키 만들러 가기
            </a>
            <Button
              type="submit"
              disabled={!value.trim()}
              className={btnPrimary}
            >
              저장
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** 윙스 여행쇼핑숏폼 무료강의 신청 (wingstravel-free 랜딩과 같은 주소) */
const LECTURE_URL = "https://site.moneyupclass.com/32";

function FreeLecture({ compact = false }: { compact?: boolean }) {
  if (compact)
    return (
      <a
        href={LECTURE_URL}
        target="_blank"
        rel="noopener noreferrer"
        className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#042a33] px-4 py-3 text-white hover:bg-[#063a45] ${focusRing}`}
      >
        <span className="flex items-center gap-2 break-keep text-[15px] font-semibold">
          <Play className="h-4 w-4 shrink-0 fill-[#ffb547] text-[#ffb547]" aria-hidden />
          만들다 막히면 윙스 여행쇼핑숏폼 무료강의를 먼저 보세요
        </span>
        <span className="shrink-0 rounded-full bg-[#f2410f] px-3.5 py-1.5 text-[14px] font-bold">
          무료강의 신청 ›
        </span>
      </a>
    );
  return (
    <a
      href={LECTURE_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={`group mt-10 flex flex-col gap-4 rounded-2xl bg-[#042a33] p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:p-6 ${focusRing}`}
    >
      <span className="flex items-center gap-4">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-[#f2410f]">
          <Play className="ml-0.5 h-6 w-6 fill-white text-white" aria-hidden />
        </span>
        <span className="min-w-0">
          <span className="block text-[13px] font-bold text-[#ffb547]">
            무료강의
          </span>
          <span className="block break-keep text-[19px] font-black leading-snug tracking-[-0.02em] sm:text-[21px]">
            윙스의 여행쇼핑숏폼 무료강의
          </span>
          <span className="mt-1 block break-keep text-[15px] text-[#b9d3d6]">
            숙소 고르는 법부터 수익 구조까지, 강의로 먼저 보고 시작하세요.
          </span>
        </span>
      </span>
      <span className="shrink-0 rounded-xl bg-[#f2410f] px-6 py-3.5 text-center text-[16px] font-bold group-hover:bg-[#d8380b]">
        무료강의 신청하기 ›
      </span>
    </a>
  );
}

function ProjectCard({
  project,
  onOpen,
  onRemove,
}: {
  project: TravelProject;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const url = useBlobUrl(project.photos[0]?.blob);
  const name = project.info.placeName.trim() || project.name;
  return (
    <li className="flex items-center gap-2 rounded-2xl border border-[#e3e6ec] bg-white p-2.5">
      <button
        type="button"
        onClick={onOpen}
        className={`flex min-w-0 flex-1 items-center gap-4 rounded-xl text-left ${focusRing}`}
      >
        <span
          className="h-16 w-16 shrink-0 rounded-xl bg-[#d9ebed] bg-cover bg-center"
          style={url ? { backgroundImage: `url(${url})` } : undefined}
        />
        <span className="min-w-0">
          <span className="block truncate text-[17px] font-bold">{name}</span>
          <span className="block text-sm text-[#5c6170]">
            {TRAVEL_STEPS.find((s) => s.id === project.step)?.label} 단계, 사진{" "}
            {project.photos.length}장
          </span>
        </span>
      </button>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`${name} 삭제`}
        className={`grid h-11 w-11 shrink-0 place-items-center rounded-full text-[#5c6170] hover:text-[#b42318] ${focusRing}`}
      >
        <Trash2 className="h-5 w-5" />
      </button>
    </li>
  );
}

export default function TravelShoppingLitePage() {
  const { project, setProject, saveState, dirtyRef, update } =
    useTravelProject();
  const sharp = useSharpPhotos(project, update);
  const [projects, setProjects] = useState<TravelProject[]>([]);
  const [hasKey, setHasKey] = useState(true);
  const [keyOpen, setKeyOpen] = useState(false);
  const [error, setError] = useState("");

  const readKey = useCallback(
    () => setHasKey(Boolean(localStorage.getItem(KEY)?.trim())),
    [],
  );
  const refresh = useCallback(
    () =>
      listTravelProjects(true).then(setProjects, () =>
        setError("프로젝트를 불러오지 못했어요. 새로고침해 주세요."),
      ),
    [],
  );
  useEffect(() => {
    readKey();
    void refresh();
  }, [readKey, refresh]);

  const create = async () => {
    const created = newLiteProject();
    try {
      await saveTravelProject(created);
      setProject(created);
    } catch {
      setError(
        "이 브라우저에 저장할 수 없어요. 시크릿 창이라면 일반 창에서 열어 주세요.",
      );
    }
  };
  const remove = async (p: TravelProject) => {
    if (
      !window.confirm("이 프로젝트를 삭제할까요? 사진과 음성도 함께 지워져요.")
    )
      return;
    await deleteTravelProject(p.id);
    await refresh();
  };
  const back = async () => {
    if (project && dirtyRef.current) await saveTravelProject(project);
    dirtyRef.current = false;
    setProject(null);
    await refresh();
  };

  const shell =
    "light-keep min-h-screen bg-[#f5f6fa] text-[#0e1016] antialiased";

  const settings = (
    <KeySettings
      saved={hasKey}
      open={keyOpen}
      onOpenChange={setKeyOpen}
      onSave={readKey}
    />
  );
  const keyNotice = hasKey ? null : (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#f0dcae] bg-[#fdf8ec] px-4 py-3">
      <p className="text-[15px] font-semibold text-[#7a5410]">
        AI를 쓰려면 제미나이 API 키가 필요해요.
      </p>
      <button
        type="button"
        onClick={() => setKeyOpen(true)}
        className={`min-h-11 rounded-lg text-[15px] font-bold text-[#0a7c86] underline underline-offset-4 ${focusRing}`}
      >
        키 넣기
      </button>
    </div>
  );

  if (!project)
    return (
      <div className={shell}>
        <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <p className="text-[15px] font-bold text-[#0a7c86]">
            윙스 여행쇼핑숏폼 Lite
          </p>
          {settings}
        </header>
        <main className="mx-auto max-w-5xl px-4 pb-24 pt-8 sm:px-6 sm:pt-14">
          <div className="grid items-center gap-10 md:grid-cols-[minmax(0,1fr)_400px] md:gap-14">
            <div>
              <h1 className="break-keep text-[36px] font-black leading-[1.12] tracking-[-0.045em] sm:text-[52px]">
                숙소 링크 하나로
                <br />
                <span className="text-[#0a7c86]">여행 숏폼 완성</span>
              </h1>
              <p className="mt-5 max-w-md break-keep text-[17px] leading-relaxed text-[#5c6170]">
                쿠팡트래블 링크를 넣고 사진, 대본, 목소리를 차례로 고르면 세로
                영상이 완성돼요.
              </p>
              <ol
                className="mt-7 flex flex-wrap gap-1.5"
                aria-label="만드는 순서"
              >
                {TRAVEL_STEPS.map((s, i) => (
                  <li
                    key={s.id}
                    className="flex items-center gap-1.5 rounded-full border border-[#d7e6e8] bg-white py-1 pl-1 pr-3 text-[14px] font-bold text-[#0e1016]"
                  >
                    <span className="grid h-6 w-6 place-items-center rounded-full bg-[#e3f1f2] text-[12px] text-[#0a7c86]">
                      {i + 1}
                    </span>
                    {s.label}
                  </li>
                ))}
              </ol>
              <Button
                type="button"
                onClick={() => void create()}
                className={`${btnPrimary} mt-8 h-14 w-full text-[17px] sm:w-auto sm:px-10`}
              >
                <Plus className="mr-1.5 h-5 w-5" aria-hidden />새 숏폼 만들기
              </Button>
            </div>
            <figure className="w-full">
              <div className="overflow-hidden rounded-2xl border border-[#d7e6e8] bg-white shadow-[0_30px_60px_-30px_rgba(4,42,51,0.55)]">
                <video
                  src="/travel-lite/demo.mp4"
                  poster="/travel-lite/demo.jpg"
                  autoPlay
                  muted
                  loop
                  playsInline
                  preload="metadata"
                  className="block aspect-[14/11] w-full object-cover"
                  aria-label="라이트버전 실제 화면: 숙소 링크, 사진, 대본, 디자인, 목소리를 고르면 세로 영상이 완성돼요"
                />
              </div>
              <figcaption className="mt-3 text-center text-sm font-semibold text-[#5c6170]">
                라이트버전 실제 화면
              </figcaption>
            </figure>
          </div>
          <FreeLecture />
          <ErrorNote message={error} />
          {keyNotice ? <div className="mt-8">{keyNotice}</div> : null}
          {projects.length ? (
            <section className="mt-10" aria-labelledby="lite-projects">
              <h2
                id="lite-projects"
                className="text-xl font-black tracking-[-0.02em]"
              >
                내 숏폼
              </h2>
              <p className="mt-1 text-sm text-[#5c6170]">
                이 브라우저에만 저장돼요.
              </p>
              <ul className="mt-4 space-y-2.5">
                {projects.map((p) => (
                  <ProjectCard
                    key={p.id}
                    project={p}
                    onOpen={() => setProject(p)}
                    onRemove={() => void remove(p)}
                  />
                ))}
              </ul>
            </section>
          ) : null}
        </main>
      </div>
    );

  const at = TRAVEL_STEPS.findIndex((s) => s.id === project.step);
  const go = (step: TravelStep) => {
    update((p) => ({ ...p, step }));
    window.scrollTo(0, 0);
  };
  const stepProps = {
    project,
    update,
    onNext: () =>
      go(TRAVEL_STEPS[Math.min(at + 1, TRAVEL_STEPS.length - 1)]!.id),
  };

  return (
    <div className={shell}>
      <header className="sticky top-0 z-30 border-b border-[#e3e6ec] bg-[#f5f6fa]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <button
            type="button"
            onClick={() => void back()}
            className={`inline-flex min-h-11 min-w-0 items-center gap-1.5 rounded-lg text-[15px] font-bold ${focusRing}`}
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden />내 숏폼
          </button>
          <div className="flex items-center gap-3">
            <span
              role="status"
              className={`shrink-0 text-[13px] ${saveState === "error" ? "font-bold text-[#a3271c]" : "text-[#5c6170]"}`}
            >
              {saveState === "saving"
                ? "저장 중"
                : saveState === "error"
                  ? "저장하지 못했어요"
                  : "자동 저장됨"}
            </span>
            {settings}
          </div>
        </div>
        <nav
          aria-label="제작 단계"
          className="mx-auto max-w-6xl px-4 pb-3 sm:px-6"
        >
          <ol className="grid grid-cols-6 gap-1.5">
            {TRAVEL_STEPS.map((s, i) => (
              <li key={s.id}>
                <button
                  type="button"
                  aria-current={i === at ? "step" : undefined}
                  onClick={() => go(s.id)}
                  className={`min-h-11 w-full border-t-4 pt-1.5 text-center text-[13px] font-bold sm:text-[15px] ${focusRing} ${
                    i <= at ? "border-[#0a7c86]" : "border-[#d5d9e1]"
                  } ${i === at ? "text-[#0a7c86]" : "text-[#5c6170]"}`}
                >
                  {s.id === "info" ? "숙소" : s.label}
                </button>
              </li>
            ))}
          </ol>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 md:py-8">
        {keyNotice ? <div className="mb-5">{keyNotice}</div> : null}
        <div className="mb-5">
          <FreeLecture compact />
        </div>
        {project.step === "info" ? <TravelInfoStep {...stepProps} /> : null}
        {project.step === "photos" ? (
          <TravelPhotosStep {...stepProps} clips={NO_CLIPS} />
        ) : null}
        {project.step === "script" ? <TravelScriptStep {...stepProps} /> : null}
        {project.step === "template" ? (
          <TravelTemplateStep {...stepProps} />
        ) : null}
        {project.step === "voice" ? <TravelVoiceStep {...stepProps} /> : null}
        {project.step === "preview" ? (
          <TravelPreviewStep
            key={project.id}
            project={project}
            update={update}
            onOpenProject={() => {}}
            sharp={sharp}
          />
        ) : null}
      </main>
    </div>
  );
}
