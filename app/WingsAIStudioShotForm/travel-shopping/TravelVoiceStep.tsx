"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Loader2, Mic2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import VoiceEnginePicker, { type Engine } from "@/components/wings-shopping-v2/VoiceEnginePicker";
import { fetchSupertonicHealth } from "@/lib/supertonic-runtime-client";
import { isDeployedSite } from "@/lib/wings-shopping-v2/browser-keys";
import { GEMINI_VOICES } from "@/lib/wings-shopping-v2/tts/gemini-voices";
import { VOICE_PREVIEW_BGM_OPTIONS } from "@/lib/shotform-factory-voice-preview-bgm";
import { FISH_VOICE_PREFIX } from "@/lib/fish-audio";
import { GEMINI_VOICE_PREFIX } from "@/lib/shotform-tts-providers";
import { buildTravelAudio, revokeIfBlob } from "@/lib/travel-shorts/audio";
import { withCalmAudio } from "@/lib/travel-shorts/scene-edit";
import {
  DEFAULT_TRAVEL_VOICE,
  TRAVEL_LENGTH_PRESETS,
  TRAVEL_NO_VOICE,
  selectedTravelScript,
  travelScriptKey,
  type TravelVoiceSettings,
} from "@/lib/travel-shorts/types";
import {
  ErrorNote,
  NextButton,
  StepCard,
  btnInk,
  chipClass,
  labelClass,
  panelClass,
  rangeClass,
  selectClass,
  type TravelStepProps,
} from "./travel-ui";
import { FishVoicePicker } from "./FishVoicePicker";
import "../wings-shopping-v2/wings-shopping-v2.css";

const LOCAL_VOICE = /^(supertonic|adam)-/;
const ENGINES: Engine[] = ["gemini", "typecast", "supertonic"];

/** 썰쇼핑숏폼 부품을 여행숏폼 색으로 */
const pickerTheme = { "--amber": "#0a7c86", background: "transparent", fontFamily: "inherit" } as CSSProperties;

export function TravelVoiceStep({ project, update, onNext }: TravelStepProps) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const { voice } = project;
  const [fish, setFish] = useState(() => voice.voiceId.startsWith(FISH_VOICE_PREFIX));
  const variant = selectedTravelScript(project);
  const stale = Boolean(
    project.audio && project.audio.scriptKey !== travelScriptKey(variant),
  );

  const audioUrl = useMemo(
    () => (project.audio ? URL.createObjectURL(project.audio.blob) : ""),
    [project.audio],
  );
  useEffect(() => () => revokeIfBlob(audioUrl), [audioUrl]);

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
    try {
      const audio = await buildTravelAudio(variant, voice, setBusy);
      update((p) => withCalmAudio(p, audio));
    } catch (e) {
      const off = voice.voiceId.startsWith("supertonic-") && !(await fetchSupertonicHealth()).online;
      setError(
        off
          ? "수퍼토닉3이 꺼져 있어요. 수퍼토닉3 목소리 창에서 「Supertonic 자동 연결」을 누른 뒤 다시 만들어 주세요."
          : e instanceof Error ? e.message : "음성 생성 실패",
      );
    } finally {
      setBusy("");
    }
  };

  const noVoice = voice.voiceId === TRAVEL_NO_VOICE;
  const gemini = voice.voiceId.startsWith(GEMINI_VOICE_PREFIX);

  return (
    <StepCard
      eyebrow="5단계 · 음성"
      title="목소리·배경음"
      description="장면마다 따로 읽은 뒤 이어 붙여서, 자막과 사진이 목소리에 딱 맞춰 넘어갑니다."
    >
      <div className="space-y-7">
        <div className="flex flex-wrap gap-2" role="group" aria-label="목소리 넣기">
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
            목소리 없이 자막과 배경음만
          </button>
        </div>

        {noVoice ? null : fish ? (
          <FishVoicePicker voice={voice} disabled={Boolean(busy)} onChange={patchVoice} />
        ) : (
          <div className="wings-shopping-v2" style={pickerTheme}>
            <VoiceEnginePicker
              // 예전 목소리가 제미나이로 바뀌면 선택 화면도 새로 그림 (고른 엔진을 처음에만 읽음)
              key={pickerKey}
              engines={ENGINES}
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
            {!voice.bgmId ? (
              <p className="mt-2 text-sm text-[#a86a00]">
                배경음을 고르지 않으면 소리 없는 영상이 돼요.
              </p>
            ) : null}
          </div>
        ) : null}

        <div className={`grid gap-6 md:grid-cols-2 ${panelClass}`}>
          <div>
            <Label htmlFor="voice-bgm" className={labelClass}>
              배경음
            </Label>
            <select
              id="voice-bgm"
              value={voice.bgmId}
              onChange={(e) => patchVoice({ bgmId: e.target.value })}
              className={selectClass}
            >
              <option value="">없음</option>
              {VOICE_PREVIEW_BGM_OPTIONS.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="voice-bgm-volume" className={labelClass}>
              배경음 크기{" "}
              <span className="tabular-nums text-[#0a7c86]">
                {voice.bgmVolume}
              </span>
            </Label>
            <input
              id="voice-bgm-volume"
              type="range"
              min={0}
              max={100}
              step={5}
              disabled={!voice.bgmId || noVoice}
              value={voice.bgmVolume}
              onChange={(e) =>
                patchVoice({ bgmVolume: Number(e.target.value) })
              }
              className={rangeClass}
            />
          </div>
        </div>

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
                ? "배경음으로 맞추기"
                : fish && !voice.voiceId.startsWith(FISH_VOICE_PREFIX)
                  ? "목소리를 먼저 골라 주세요"
                : project.audio
                  ? "음성 다시 만들기"
                  : "전체 음성 만들기"}
          </Button>
        </div>
      </div>

      {project.audio ? (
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
          <audio controls src={audioUrl} className="w-full" />
          <p className="mt-3 text-sm tabular-nums text-[#5c6170]">
            <span className="font-bold text-[#0e1016]">
              총 {project.audio.durationSec.toFixed(1)}초
            </span>{" "}
            · 장면별{" "}
            {project.audio.sceneTimes
              .map(([s, e]) => `${(e - s).toFixed(1)}s`)
              .join(" / ")}
          </p>
        </div>
      ) : null}

      <ErrorNote message={error} />
      <NextButton
        onClick={onNext}
        disabled={!project.audio || stale}
        label="미리보기로"
        hint={
          stale
            ? "대본이 바뀌었어요. 음성을 다시 만들어 주세요."
            : noVoice
              ? "「배경음으로 맞추기」를 먼저 눌러 주세요."
              : "전체 음성을 먼저 만들어 주세요."
        }
      />
    </StepCard>
  );
}
