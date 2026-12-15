"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Loader2, Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { buildTravelAudio, remixTravelBgm } from "@/lib/travel-shorts/audio";
import { TRAVEL_BGM, TRAVEL_BGM_GROUPS, travelBgmSrc } from "@/lib/travel-shorts/bgm";
import { LITE_BGM } from "@/lib/travel-shorts/lite";
import { withCalmAudio } from "@/lib/travel-shorts/scene-edit";
import { TRAVEL_NO_VOICE, selectedTravelScript, type TravelProject, type TravelVoiceSettings } from "@/lib/travel-shorts/types";
import { ErrorNote, StepCard, btnInk, labelClass, rangeClass } from "./travel-ui";

type BgmChoice = Pick<TravelVoiceSettings, "bgmId" | "bgmVolume">;

/** 배경음악 탭: 목소리는 그대로 두고 배경음악만 바꿔 섞음 */
export function TravelBgmPanel({
  project,
  update,
  disabled,
  onMixed,
}: {
  project: TravelProject;
  update: (fn: (p: TravelProject) => TravelProject) => void;
  disabled: boolean;
  /** 소리가 바뀌기 직전 (재생 멈춤) */
  onMixed: () => void;
}) {
  const { voice, audio } = project;
  const noVoice = voice.voiceId === TRAVEL_NO_VOICE;
  /** 섞는 동안 화면에 먼저 보여 줄 값. 다 섞이면 프로젝트에 한 번에 저장 */
  const [draft, setDraft] = useState<BgmChoice | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [listening, setListening] = useState("");
  const player = useRef<HTMLAudioElement | null>(null);
  const turn = useRef(0);
  const now = draft ?? voice;
  const locked = Boolean(audio && !audio.voiceBlob && !noVoice);

  const stopListening = () => {
    player.current?.pause();
    player.current = null;
    setListening("");
  };
  useEffect(() => () => player.current?.pause(), []);

  const listen = (id: string) => {
    const same = listening === id;
    stopListening();
    const src = same ? null : travelBgmSrc(id);
    if (!src) return;
    onMixed();
    const el = new Audio(src);
    el.volume = 0.5;
    el.onended = () => setListening("");
    player.current = el;
    setListening(id);
    void el.play().catch(() => setListening(""));
  };

  const choose = async (next: Partial<BgmChoice>) => {
    const choice = { bgmId: now.bgmId, bgmVolume: now.bgmVolume, ...next };
    const mine = ++turn.current;
    setError("");
    setDraft(choice);
    try {
      const blob = audio ? await remixTravelBgm(audio, { ...voice, ...choice }) : null;
      // 섞는 사이 다른 곡을 골랐으면 나중 것만 남김
      if (mine !== turn.current) return;
      onMixed();
      update((p) => {
        // 섞는 사이 목소리를 새로 만들었으면 옛 소리로 덮지 않음
        if (blob && p.audio !== audio) return p;
        return { ...p, voice: { ...p.voice, ...choice }, audio: blob && p.audio ? { ...p.audio, blob } : p.audio };
      });
    } catch (e) {
      if (mine === turn.current) setError(e instanceof Error ? e.message : "배경음악을 바꾸지 못했어요.");
    } finally {
      if (mine === turn.current) setDraft(null);
    }
  };

  const rebuild = async () => {
    const variant = selectedTravelScript(project);
    if (!variant) return;
    setError("");
    try {
      const made = await buildTravelAudio(variant, voice, setBusy);
      onMixed();
      update((p) => withCalmAudio(p, made));
    } catch (e) {
      setError(e instanceof Error ? e.message : "목소리를 만들지 못했어요.");
    } finally {
      setBusy("");
    }
  };

  return (
    <StepCard title="배경음악" description={`${project.lite ? "" : "썰쇼핑숏폼과 같은 곡이에요. "}들어 보고 누르면 목소리는 그대로, 배경음악만 바뀌어요.`}>
      {locked ? (
        <div className="mb-5 rounded-xl border border-[#f0dcae] bg-[#fdf8ec] px-4 py-3" role="status">
          <p className="text-sm text-[#7a5410]">
            예전에 만든 소리라 목소리와 배경음악이 하나로 붙어 있어요. 목소리를 한 번만 다시 만들면 그 뒤로는 자유롭게 바꿀 수 있어요. 유료 목소리라면 사용량이 들어요.
          </p>
          <Button type="button" className={`mt-3 ${btnInk}`} disabled={disabled || Boolean(busy)} onClick={() => void rebuild()}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" /> : null}
            {busy || "목소리 다시 만들기"}
          </Button>
        </div>
      ) : null}

      <label htmlFor="bgm-volume" className={labelClass}>
        배경음악 크기 <span className="tabular-nums text-[#0a7c86]">{now.bgmVolume}</span>
      </label>
      <input
        id="bgm-volume"
        type="range"
        min={0}
        max={100}
        step={5}
        disabled={disabled || locked || noVoice || !now.bgmId}
        value={now.bgmVolume}
        onChange={(e) => void choose({ bgmVolume: Number(e.target.value) })}
        className={rangeClass}
      />
      {noVoice ? <p className="mt-1 text-sm text-[#5c6170]">목소리가 없는 영상은 배경음악 크기를 알아서 맞춰요.</p> : null}

      {[{ label: "", tracks: [{ id: "", label: "배경음악 없음" }] }, ...(project.lite ? [{ label: "배경음악", tracks: TRAVEL_BGM.filter((t) => LITE_BGM.includes(t.id)) }] : TRAVEL_BGM_GROUPS)].map((group) => (
      <div key={group.label} className="mt-5">
      {group.label ? <p className={`mb-2 ${labelClass}`}>{group.label}</p> : null}
      <ul className="grid gap-2 sm:grid-cols-2" aria-label={group.label || "배경음악 없음"}>
        {group.tracks.map((t) => {
          const on = now.bgmId === t.id;
          return (
            <li
              key={t.id || "none"}
              className={`flex items-center gap-2 rounded-2xl border-2 p-1.5 ${on ? "border-[#0a7c86] bg-[#eef7f8]" : "border-[#e3e6ec] bg-white"}`}
            >
              {t.id ? (
                <button
                  type="button"
                  aria-label={listening === t.id ? "멈추기" : `${t.label} 들어 보기`}
                  onClick={() => listen(t.id)}
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25 ${listening === t.id ? "bg-[#0a7c86] text-white" : "bg-[#eceef3] text-[#2a2e38]"}`}
                >
                  {listening === t.id ? <Square className="h-3.5 w-3.5 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
                </button>
              ) : null}
              <button
                type="button"
                aria-pressed={on}
                disabled={disabled || locked}
                onClick={() => {
                  stopListening();
                  void choose({ bgmId: t.id });
                }}
                className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2 rounded-xl px-2 text-left text-[15px] font-semibold text-[#0e1016] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25"
              >
                <span className="min-w-0 break-keep">{t.label}</span>
                {on ? (
                  draft ? (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#0a7c86] motion-reduce:animate-none" aria-label="섞는 중" />
                  ) : (
                    <Check className="h-4 w-4 shrink-0 text-[#0a7c86]" />
                  )
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
      </div>
      ))}
      <ErrorNote message={error} />
    </StepCard>
  );
}
