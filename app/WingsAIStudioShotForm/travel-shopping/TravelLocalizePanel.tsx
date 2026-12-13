"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { OPENAI_KEY_MISSING, hasTravelAiKey, localizeTravelProject } from "@/lib/travel-shorts/ai-client";
import { buildTravelAudio } from "@/lib/travel-shorts/audio";
import { TRAVEL_LANGS, getTravelLang, type TravelLang } from "@/lib/travel-shorts/langs";
import { listTravelProjects, saveTravelProject } from "@/lib/travel-shorts/store";
import type { TravelProject, TravelScriptVariant } from "@/lib/travel-shorts/types";
import { ErrorNote, StepCard, btnGhost, btnPrimary } from "./travel-ui";

/** 해외버전: 같은 사진·순서·효과음으로 그 나라 말 자막·목소리·게시글을 새 프로젝트로 만듦 (원본은 그대로) */
export function TravelLocalizePanel({
  project,
  variant,
  onOpen,
}: {
  project: TravelProject;
  variant: TravelScriptVariant;
  onOpen: (id: string) => void;
}) {
  const [made, setMade] = useState<TravelProject[]>([]);
  const [busy, setBusy] = useState<{ lang: string; label: string } | null>(null);
  const [error, setError] = useState("");
  const load = () =>
    listTravelProjects()
      .then((all) => setMade(all.filter((p) => p.sourceId === project.id)))
      .catch(() => undefined);
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  const own = getTravelLang(project.style?.lang);
  if (own && project.sourceId) {
    return (
      <StepCard title={`${own.name} 버전이에요`} description="다른 나라 말은 한국어 원본에서 만들 수 있어요.">
        <Button type="button" variant="outline" className={btnGhost} onClick={() => onOpen(project.sourceId!)}>
          한국어 원본 열기
        </Button>
      </StepCard>
    );
  }

  const make = async (lang: TravelLang) => {
    if (!hasTravelAiKey()) return setError(OPENAI_KEY_MISSING);
    setError("");
    setBusy({ lang: lang.id, label: "번역하는 중" });
    try {
      const next = await localizeTravelProject(project, variant, lang);
      // 목소리가 실패해도 번역은 남겨 둠 (열어서 다시 만들 수 있음)
      await saveTravelProject(next);
      await load();
      const audio = await buildTravelAudio(next.variants[0]!, next.voice, (label) => setBusy({ lang: lang.id, label }));
      await saveTravelProject({ ...next, audio });
      await load();
    } catch (e) {
      setError(`${lang.name}: ${e instanceof Error ? e.message : "만들지 못했어요. 다시 눌러 주세요."}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <StepCard
      title="해외버전 만들기"
      description="같은 사진과 순서로 자막, 목소리, 가격표, 게시글을 현지 말로 새로 만들어요. 지금 영상은 그대로 있고 새 프로젝트로 저장돼요."
    >
      <ul className="grid gap-2.5 sm:grid-cols-2">
        {TRAVEL_LANGS.map((l) => {
          const done = made.find((p) => p.style?.lang === l.id);
          const now = busy?.lang === l.id;
          return (
            <li key={l.id} className="flex flex-col gap-3 rounded-2xl border border-[#e3e6ec] p-4">
              <div>
                <p className="text-base font-bold">{l.name}</p>
                <p className="mt-0.5 text-[13px] text-[#5c6170]">{l.audience}</p>
              </div>
              <div className="mt-auto flex flex-wrap gap-2">
                {done && !now ? (
                  <Button type="button" className={btnPrimary} disabled={!!busy} onClick={() => onOpen(done.id)}>
                    {done.audio ? "열기" : "열어서 목소리 만들기"}
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  className={btnGhost}
                  disabled={!!busy}
                  onClick={() => void make(l)}
                  aria-label={now ? undefined : `${l.name} 버전 ${done ? "새로 만들기" : "만들기"}`}
                >
                  {now ? <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" /> : null}
                  <span aria-live="polite">{now ? busy!.label : done ? "새로 만들기" : "만들기"}</span>
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-[13px] text-[#5c6170]">
        한 언어에 1분쯤 걸려요. 만드는 동안 이 탭을 그대로 두세요. 올리기 전에 자막을 한 번 읽어 보는 걸 추천해요.
      </p>
      <ErrorNote message={error} />
    </StepCard>
  );
}
