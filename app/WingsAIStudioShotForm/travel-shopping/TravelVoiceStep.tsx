"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { Loader2, Mic2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import VoiceEnginePicker, { type Engine } from "@/components/wings-shopping-v2/VoiceEnginePicker";
import { fetchSupertonicHealth } from "@/lib/supertonic-runtime-client";
import { isDeployedSite } from "@/lib/wings-shopping-v2/browser-keys";
import { GEMINI_VOICES } from "@/lib/wings-shopping-v2/tts/gemini-voices";
import { FISH_VOICE_PREFIX } from "@/lib/fish-audio";
import { GEMINI_VOICE_PREFIX } from "@/lib/shotform-tts-providers";
import { buildTravelAudio, type VoiceProgress } from "@/lib/travel-shorts/audio";
import { calmScript, sortPhotosByScenes, withCalmAudio } from "@/lib/travel-shorts/scene-edit";
import {
  DEFAULT_TRAVEL_VOICE,
  TRAVEL_LENGTH_PRESETS,
  TRAVEL_NO_VOICE,
  selectedTravelScript,
  travelScriptKey,
  type TravelAudio,
  type TravelVoiceSettings,
} from "@/lib/travel-shorts/types";
import {
  BusyNote,
  ErrorNote,
  NextButton,
  StepCard,
  btnInk,
  chipClass,
  labelClass,
  useBlobUrl,
  type TravelStepProps,
} from "./travel-ui";
import { voicePersonaPhoto } from "@/components/wings-shopping-v2/VoiceFace";
import { VOICE_REVEAL_MS, VoiceMakeScene } from "./VoiceMakeScene";
import { SceneVoiceList } from "./SceneVoiceList";
import { FishVoicePicker } from "./FishVoicePicker";
import "../wings-shopping-v2/wings-shopping-v2.css";

const LOCAL_VOICE = /^(supertonic|adam)-/;
const ENGINES: Engine[] = ["gemini", "typecast", "supertonic"];
const LITE_ENGINES: Engine[] = ["gemini"];

/** 썰쇼핑숏폼 부품을 여행숏폼 색으로 */
const pickerTheme = { "--amber": "#0a7c86", background: "transparent", fontFamily: "inherit" } as CSSProperties;

export function TravelVoiceStep({ project, update, onNext }: TravelStepProps) {
  const [busy, setBusy] = useState("");
  const [progress, setProgress] = useState<VoiceProgress>({ reading: [], done: [] });
  /** 다 만든 목소리. 파형 장면을 보여 준 뒤 프로젝트에 저장 */
  const [made, setMade] = useState<TravelAudio | null>(null);
  const [error, setError] = useState("");
  const { voice } = project;
  const [fish, setFish] = useState(() => voice.voiceId.startsWith(FISH_VOICE_PREFIX));
  const variant = selectedTravelScript(project);
  const stale = Boolean(
    project.audio && project.audio.scriptKey !== travelScriptKey(variant),
  );

  const audioUrl = useBlobUrl(project.audio?.voiceBlob ?? project.audio?.blob);

  const patchVoice = (next: Partial<TravelVoiceSettings>) =>
    update((p) => ({ ...p, voice: { ...p.voice, ...next } }));

  // 예전 프로젝트의 기본값(수퍼토닉)·아담: 내 PC 프로그램이 꺼져 있으면 늘 실패하므로 열 때 한 번 기본 목소리로 바꿈
  const [pickerKey, setPickerKey] = useState(0);
  useEffect(() => {
    if (!isDeployedSite() || !LOCAL_VOICE.test(voice.voiceId)) return;
    let alive = true;
    void (async () => {
      if (voice.voiceId.startsWith("supertonic-") && (await fetchSupertonicHealth()).online) return;
      if (!alive) return;
      patchVoice({ voiceId: DEFAULT_TRAVEL_VOICE.voiceId, style: "" });
      setPickerKey((k) => k + 1);
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const generate = async () => {
    if (!variant) return;
    setError("");
    setProgress({ reading: [], done: [] });
    const script = noVoice ? variant : calmScript(variant, project.photos);
    if (script.scenes.length !== variant.scenes.length)
      update((p) => ({ ...p, variants: p.variants.map((v) => (v === variant ? script : v)), photos: sortPhotosByScenes(p.photos, script.scenes) }));
    try {
      const audio = await buildTravelAudio(script, voice, (label, now) => {
        setBusy(label);
        if (now) setProgress(now);
      });
      if (audio.voiceBlob && !project.lite) {
        setMade(audio);
        await new Promise((r) => setTimeout(r, VOICE_REVEAL_MS));
      }
      update((p) => withCalmAudio(p, audio));
    } catch (e) {
      const off = voice.voiceId.startsWith("supertonic-") && !(await fetchSupertonicHealth()).online;
      setError(
        off
          ? "수퍼토닉3이 꺼져 있어요. 수퍼토닉3 목소리 창에서 「Supertonic 자동 연결」을 누른 뒤 다시 만들어 주세요."
          : e instanceof Error ? e.message : "음성 생성 실패",
      );
    } finally {
      setMade(null);
      setBusy("");
    }
  };

  const noVoice = voice.voiceId === TRAVEL_NO_VOICE;
  const gemini = voice.voiceId.startsWith(GEMINI_VOICE_PREFIX);
  const persona = gemini ? GEMINI_VOICES.find((v) => v.id === voice.voiceId.slice(GEMINI_VOICE_PREFIX.length)) : undefined;
  const personaName = persona?.name.split(" (")[0];
  /** 목소리를 만드는 동안에는 고르는 화면 대신 만드는 장면 */
  const making = Boolean(busy) && !noVoice;

  return (
    <StepCard
      eyebrow="5단계 · 음성"
      title="목소리"
      description="장면마다 따로 읽은 뒤 이어 붙여서, 자막과 사진이 목소리에 딱 맞춰 넘어갑니다. 배경음악은 완성 단계에서 골라요."
    >
      {making && project.lite ? (
        <BusyNote text={busy} />
      ) : making && variant ? (
        <VoiceMakeScene
          variant={variant}
          photos={project.photos}
          name={personaName ?? voice.voiceLabel ?? "고른"}
          face={persona && personaName ? voicePersonaPhoto(personaName, persona.name.match(/\((.+)\)/)?.[1]) : undefined}
          reading={progress.reading}
          read={progress.done}
          status={busy}
          audio={made}
        />
      ) : null}
      <div className={making ? "hidden" : "space-y-7"}>
        <div className={project.lite ? "hidden" : "flex flex-wrap gap-2"} role="group" aria-label="목소리 넣기">
          <button
            type="button"
            aria-pressed={!noVoice && !fish}
            className={chipClass(!noVoice && !fish)}
            onClick={() => {
              setFish(false);
              if (noVoice || voice.voiceId.startsWith(FISH_VOICE_PREFIX)) patchVoice({ voiceId: DEFAULT_TRAVEL_VOICE.voiceId, style: "" });
            }}
          >
            AI 목소리로 읽기
          </button>
          <button
            type="button"
            aria-pressed={!noVoice && fish}
            className={chipClass(!noVoice && fish)}
            onClick={() => {
              setFish(true);
              if (noVoice) patchVoice({ voiceId: DEFAULT_TRAVEL_VOICE.voiceId, style: "" });
            }}
          >
            피쉬 오디오 무료 목소리
          </button>
          <button
            type="button"
            aria-pressed={noVoice}
            className={chipClass(noVoice)}
            onClick={() => patchVoice({ voiceId: TRAVEL_NO_VOICE })}
          >
            목소리 없이 자막과 배경음악만
          </button>
        </div>

        {noVoice ? null : fish ? (
          <FishVoicePicker voice={voice} disabled={Boolean(busy)} onChange={patchVoice} />
        ) : (
          <div className="wings-shopping-v2" style={pickerTheme}>
            <VoiceEnginePicker
              // 예전 목소리가 제미나이로 바뀌면 선택 화면도 새로 그림 (고른 엔진을 처음에만 읽음)
              key={pickerKey}
              engines={project.lite ? LITE_ENGINES : ENGINES}
              geminiVoices={GEMINI_VOICES}
              voice={{ voiceId: gemini ? voice.voiceId.slice(GEMINI_VOICE_PREFIX.length) : "", speed: voice.speed }}
              customVoice={gemini ? undefined : { voiceId: voice.voiceId, style: voice.style ?? "", speed: voice.speed }}
              disabled={Boolean(busy)}
              onGemini={(id, speed) =>
                patchVoice({ voiceId: id ? `${GEMINI_VOICE_PREFIX}${id}` : DEFAULT_TRAVEL_VOICE.voiceId, style: "", speed })
              }
              onCustom={(next) =>
                // 아직 목소리를 안 고르고 속도만 바꾼 경우엔 지금 목소리를 지킴
                patchVoice({ speed: next.speed, ...(next.voiceId ? { voiceId: next.voiceId, style: next.style } : {}) })
              }
            />
          </div>
        )}

        {noVoice ? (
          <div>
            <p className={labelClass} id="voice-length">
              영상 길이 (장면을 같은 길이로 나눠요)
            </p>
            <div
              className="mt-2 flex flex-wrap gap-2"
              role="group"
              aria-labelledby="voice-length"
            >
              {TRAVEL_LENGTH_PRESETS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => patchVoice({ lengthSec: sec })}
                  aria-pressed={(voice.lengthSec ?? 20) === sec}
                  className={chipClass((voice.lengthSec ?? 20) === sec)}
                >
                  {sec}초
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            disabled={Boolean(busy) || !variant || (fish && !noVoice && !voice.voiceId.startsWith(FISH_VOICE_PREFIX))}
            onClick={() => void generate()}
            className={btnInk}
          >
            {busy ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" />
            ) : (
              <Mic2 className="mr-2 h-4 w-4" />
            )}
            {busy
              ? busy
              : noVoice
                ? "이 길이로 맞추기"
                : fish && !voice.voiceId.startsWith(FISH_VOICE_PREFIX)
                  ? "목소리를 먼저 골라 주세요"
                : project.audio
                  ? "음성 다시 만들기"
                  : "전체 음성 만들기"}
          </Button>
        </div>
        {gemini ? (
          <p className="text-[14px] leading-relaxed text-[#5c6170]">
            제미나이는 장면을 하나씩 읽어서 시간이 걸릴 수 있어요. 구글이 잠깐 막으면 1분쯤 기다렸다가 알아서 이어서 만드니, 창을 닫지 말고 기다려 주세요.
          </p>
        ) : null}
      </div>

      {project.audio && !making ? (
        <div className="mt-7 rounded-2xl border border-[#0a7c86]/20 bg-[#eef7f8] p-5">
          {stale ? (
            <p
              role="status"
              className="mb-3 text-sm font-semibold text-[#a86a00]"
            >
              대본이나 사진 순서가 바뀌었어요. 음성을 다시 만들어야 자막과
              맞습니다.
            </p>
          ) : null}
          {noVoice ? null : <audio controls src={audioUrl} className="w-full" />}
          <p className="mt-3 text-sm tabular-nums text-[#5c6170]">
            <span className="font-bold text-[#0e1016]">
              총 {project.audio.durationSec.toFixed(1)}초
            </span>
          </p>
          {noVoice || !variant || project.lite ? null : <SceneVoiceList project={project} variant={variant} update={update} />}
        </div>
      ) : null}

      <ErrorNote message={error} />
      <NextButton
        onClick={onNext}
        disabled={!project.audio || stale}
        label="미리보기로"
        hint={
          busy
            ? "목소리를 만들고 있어요."
            : stale
            ? "대본이 바뀌었어요. 음성을 다시 만들어 주세요."
            : noVoice
              ? "「이 길이로 맞추기」를 먼저 눌러 주세요."
              : "전체 음성을 먼저 만들어 주세요."
        }
      />
    </StepCard>
  );
}
