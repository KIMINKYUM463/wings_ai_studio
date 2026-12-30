"use client";

import { useState } from "react";
import { Loader2, PenLine, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  generateTravelScripts,
  motionsForPhotos,
} from "@/lib/travel-shorts/ai-client";
import { applyCta, currentCta } from "@/lib/travel-shorts/cta";
import { SCRIPT_FRAMES, SCRIPT_FRAME_GUIDES, SCRIPT_FRAME_INFO, claimsVisit, defaultFrames, type ScriptFrame } from "@/lib/travel-shorts/may/script";
import {
  STAY_PROOF_PATTERN,
  TRAVEL_NO_VOICE,
  TRAVEL_ANGLE_LABELS,
  TRAVEL_HOOK_ANGLES,
  recommendHookAngles,
  type TravelAngle,
  type TravelScriptVariant,
} from "@/lib/travel-shorts/types";
import { CtaPicker } from "./CtaPicker";
import { ScriptStructurePicker } from "./ScriptStructurePicker";
import { SCRIPT_REVEAL_MS, ScriptWriteScene } from "./ScriptWriteScene";
import { LITE_FRAMES } from "@/lib/travel-shorts/lite";
import { keepClips, sortPhotosByScenes } from "@/lib/travel-shorts/scene-edit";
import {
  BusyNote,
  ErrorNote,
  NextButton,
  StepCard,
  btnGhost,
  btnInk,
  inputClass,
  labelClass,
  textareaClass,
  usePhotoUrls,
  type TravelStepProps,
} from "./travel-ui";

const LINE_LIMIT = 16;

function longestRow(line: string): number {
  return Math.max(0, ...line.split("\n").map((r) => r.trim().length));
}

export function TravelScriptStep({ project, update, onNext }: TravelStepProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  /** 쓰는 중에 먼저 도착한 문장 */
  const [drafts, setDrafts] = useState<TravelScriptVariant[] | null>(null);
  const urls = usePhotoUrls(project.photos);
  const variant = project.variants[project.selectedVariant] ?? null;
  const hasProof = STAY_PROOF_PATTERN.test(project.info.highlights);
  // 이미 만든 대본이 있으면 그 훅들로 (다시 쓰기도 같은 훅으로)
  const [angles, setAngles] = useState<TravelAngle[]>(() =>
    project.variants.length
      ? project.variants.map((v) => v.angle)
      : recommendHookAngles(project.info),
  );
  // 목소리 영상은 maystudio 대본 유형으로 (배경음만 영상은 짧은 자막이라 훅 접근 그대로)
  const voiceMode = project.voice.voiceId !== TRAVEL_NO_VOICE;
  const hasRef = Boolean(project.info.refScript?.trim());
  const { lite } = project;
  const [frames, setFrames] = useState<ScriptFrame[]>(() => {
    const saved = project.variants.map((v) => v.frame).filter((f): f is ScriptFrame => SCRIPT_FRAMES.includes(f as ScriptFrame));
    if (lite) return [LITE_FRAMES.find((f) => f === saved[0]) ?? LITE_FRAMES[0]!];
    return saved.length ? saved : defaultFrames(hasRef);
  });

  const foreign = Boolean(project.style?.lang);

  const generate = async () => {
    const cta = currentCta(project);
    setBusy(true);
    setError("");
    setDrafts(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
    try {
      let shownAt = 0;
      const generated = await generateTravelScripts(project, angles, voiceMode ? frames : undefined, (next) => {
        shownAt = performance.now();
        setDrafts(next);
      });
      // 써지는 장면이 중간에 끊기지 않게
      if (!lite) await new Promise((r) => setTimeout(r, Math.max(0, shownAt + SCRIPT_REVEAL_MS - performance.now())));
      update((p) => {
        const next = { ...p, ...generated, photos: keepClips(generated.photos, p.photos), selectedVariant: 0 };
        return foreign ? next : applyCta(next, cta);
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "대본 생성에 실패했습니다.");
    } finally {
      setBusy(false);
    }
  };

  const startBlank = () => {
    const motions = motionsForPhotos(project.photos);
    const blank: TravelScriptVariant = {
      angle: "secret",
      headline: ["", ""],
      scenes: project.photos.map((p, i) => ({
        photoId: p.id,
        line: "",
        motion: motions[i]!,
      })),
    };
    update((p) => ({
      ...p,
      variants: [blank],
      selectedVariant: 0,
      publish: p.publish ?? {
        titles: [],
        caption: "",
        hashtags: [],
        commentKeyword: "링크",
      },
    }));
  };

  const patchVariant = (fn: (v: TravelScriptVariant) => TravelScriptVariant) =>
    update((p) => ({
      ...p,
      variants: p.variants.map((v, i) => (i === p.selectedVariant ? fn(v) : v)),
    }));

  const ready = Boolean(variant?.scenes.every((s) => s.line.trim()));

  return (
    <StepCard
      eyebrow="3단계 · 대본"
      title={lite ? "대본 만들기" : "대본 고르기"}
      description={
        lite
          ? "세 가지 중 마음에 드는 방식을 고르고 만들기를 누르세요."
          : "대본 구조와 마지막에 부탁할 말을 고르고 만들기를 누르면, 구조마다 대본을 하나씩 써요."
      }
      actions={
        <>
          {lite ? null : (
            <Button
              type="button"
              variant="outline"
              className={btnGhost}
              onClick={startBlank}
              disabled={busy}
            >
              <PenLine className="mr-2 h-4 w-4" />
              직접 쓰기
            </Button>
          )}
          <Button
            type="button"
            disabled={busy || project.photos.length < 2}
            onClick={() => void generate()}
            className={btnInk}
          >
            {busy ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" />
            ) : (
              <Sparkles className="mr-2 h-4 w-4" />
            )}
            {lite
              ? project.variants.length
                ? "이 방식으로 다시 쓰기"
                : "대본 만들기"
              : project.variants.length
              ? `${voiceMode ? frames.length : angles.length}가지 다시 쓰기`
              : `AI 대본 ${voiceMode ? frames.length : angles.length}가지 만들기`}
          </Button>
        </>
      }
    >
      <ErrorNote message={error} />

      {lite ? (
        busy ? (
          <BusyNote text="사진을 보고 대본을 쓰고 있어요" />
        ) : (
          <div className="mb-7 grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="대본 방식">
            {LITE_FRAMES.map((id) => (
              <label
                key={id}
                className={`relative cursor-pointer rounded-2xl border-2 p-4 has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-[#0a7c86]/25 ${
                  frames[0] === id ? "border-[#0a7c86] bg-[#eef7f8]" : "border-[#e3e6ec] bg-white hover:border-[#c9ced8]"
                }`}
              >
                <input type="radio" name="lite-frame" className="sr-only" checked={frames[0] === id} onChange={() => setFrames([id])} />
                <span className="block text-[17px] font-bold text-[#0e1016]">{SCRIPT_FRAME_INFO[id].label}</span>
                <span className="mt-1 block break-keep text-[14px] text-[#5c6170]">{SCRIPT_FRAME_INFO[id].description}</span>
                <span className="mt-3 block break-keep text-[15px] font-semibold leading-snug text-[#0a5f67]">“{SCRIPT_FRAME_INFO[id].example}”</span>
              </label>
            ))}
          </div>
        )
      ) : busy ? (
        <ScriptWriteScene
          photos={project.photos}
          drafts={drafts}
          sheets={
            voiceMode
              ? frames.map((id) => ({ label: SCRIPT_FRAME_INFO[id].label, beats: SCRIPT_FRAME_GUIDES[id]?.beats.map((b) => b.role) ?? [] }))
              : angles.map((id) => ({ label: TRAVEL_ANGLE_LABELS[id], beats: [] }))
          }
        />
      ) : voiceMode ? (
        <ScriptStructurePicker
          title="대본 구조"
          hint={
            hasRef
              ? "칸을 눌러 구조를 바꿔 보세요. 1단계에 넣은 레퍼런스 대본의 순서도 따라가요."
              : "칸을 눌러 구조를 바꿔 보세요. 구조마다 대본을 하나씩 쓰고, 사진이 많을수록 길게 써요."
          }
          structures={SCRIPT_FRAMES.map((id) => ({ id, ...SCRIPT_FRAME_INFO[id], guide: SCRIPT_FRAME_GUIDES[id] }))}
          picks={frames}
          onChange={setFrames}
        />
      ) : (
        <ScriptStructurePicker
          title="첫 장면 문구 방식"
          hint={
            hasProof
              ? "칸을 눌러 바꿔 보세요. 지도에서 고른 숙소의 실제 반응 기록도 근거로 써요."
              : "칸을 눌러 바꿔 보세요. 방식마다 자막 대본을 하나씩 써요."
          }
          structures={TRAVEL_HOOK_ANGLES.filter((a) => a.id !== "proof" || hasProof)}
          picks={angles}
          onChange={setAngles}
        />
      )}

      {busy || foreign || lite ? null : <CtaPicker project={project} update={update} />}

      {busy ? null : !variant ? (
          <div className="rounded-2xl border-2 border-dashed border-[#d5d9e1] px-6 py-14 text-center">
            <p className="text-base font-bold text-[#0e1016]">
              아직 대본이 없어요
            </p>
            <p className="mt-1.5 text-sm text-[#5c6170]">
              사진 설명과 입력한 장점을 바탕으로 장면마다 한 줄씩 대본을 씁니다.
              {lite ? null : "직접 써도 돼요."}
            </p>
          </div>
      ) : (
        <>
          {project.variants.length > 1 ? (
            <>
            <p className={`mb-3 ${labelClass}`}>만든 대본 중 하나를 골라 다듬으세요</p>
            <div
              className="mb-7 grid gap-3 sm:grid-cols-3"
              role="group"
              aria-label="대본 버전"
            >
              {project.variants.map((v, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => update((p) => ({ ...p, selectedVariant: i, photos: sortPhotosByScenes(p.photos, p.variants[i]!.scenes) }))}
                  aria-pressed={i === project.selectedVariant}
                  className={`min-w-0 rounded-2xl border-2 px-4 py-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25 motion-reduce:transition-none ${
                    i === project.selectedVariant
                      ? "border-[#0a7c86] bg-[#eef7f8]"
                      : "border-[#e3e6ec] bg-white hover:border-[#c9ced8]"
                  }`}
                >
                  <span className="block text-xs font-bold tracking-[0.04em] text-[#0a7c86]">
                    {String.fromCharCode(65 + i)}안 ·{" "}
                    {v.frame && v.frame in SCRIPT_FRAME_INFO
                      ? SCRIPT_FRAME_INFO[v.frame as ScriptFrame].label
                      : TRAVEL_ANGLE_LABELS[v.angle]}
                  </span>
                  <span className="mt-1 line-clamp-2 block text-[15px] font-semibold leading-snug text-[#0e1016]">
                    {v.scenes[0]?.line.replace(/\n/g, " ") || "(첫 줄 없음)"}
                  </span>
                </button>
              ))}
            </div>
            </>
          ) : null}

          <div className="grid gap-5 md:grid-cols-2">
            {[0, 1].map((row) => (
              <div key={row}>
                <Label className={labelClass}>
                  상단 고정 문구 {row + 1}줄 {row === 1 ? "(강조 색)" : ""}
                </Label>
                <Input
                  value={variant.headline[row]}
                  maxLength={20}
                  onChange={(e) =>
                    patchVariant((v) => {
                      const headline: [string, string] = [...v.headline];
                      headline[row] = e.target.value;
                      return { ...v, headline };
                    })
                  }
                  className={inputClass}
                  placeholder={
                    row === 0 ? "예: 여기 진짜 국내 맞아?" : "예: 1박에 이 뷰"
                  }
                />
              </div>
            ))}
          </div>

          <div className="mt-7 space-y-3">
            {variant.scenes.map((scene, i) => {
              const over = !voiceMode && longestRow(scene.line) > LINE_LIMIT;
              return (
                <div
                  key={scene.photoId}
                  className="flex gap-4 rounded-2xl border border-[#e3e6ec] p-4 focus-within:border-[#0a7c86]"
                >
                  <div className="relative h-28 w-[63px] shrink-0 overflow-hidden rounded-xl bg-[#eceef3]">
                    {urls.get(scene.photoId) ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={urls.get(scene.photoId)}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : null}
                    <span className="absolute left-1 top-1 rounded-md bg-[#0e1016]/75 px-1.5 text-xs font-bold text-white">
                      {i + 1}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <Textarea
                      value={scene.line}
                      rows={2}
                      onChange={(e) =>
                        patchVariant((v) => ({
                          ...v,
                          scenes: v.scenes.map((s, j) =>
                            j === i ? { ...s, line: e.target.value } : s,
                          ),
                        }))
                      }
                      aria-label={`${i + 1}번 장면 대본`}
                      className={`${textareaClass} mt-0 resize-none`}
                      placeholder={
                        i === 0
                          ? "첫 장면 — 궁금하게 만드는 한마디"
                          : i === variant.scenes.length - 1
                            ? "마지막 장면 — 댓글로 링크 받기 유도"
                            : "이 사진에서 보여줄 포인트"
                      }
                    />
                    <p
                      className={`mt-1.5 text-xs ${over ? "font-semibold text-[#a86a00]" : "text-[#7c818f]"}`}
                    >
                      {voiceMode
                        ? "읽는 문장 · 화면 자막은 말 끊는 자리에서 자동으로 나눠요"
                        : `줄바꿈 = 자막 한 줄 · 한 줄 ${LINE_LIMIT}자 이내 권장${over ? " (조금 길어요)" : ""}`}
                    </p>
                    {!project.info.visited && claimsVisit(scene.line) ? (
                      <p className="mt-1.5 rounded-lg bg-[#fff4e0] px-3 py-2 text-sm font-semibold leading-relaxed text-[#8a5300]" role="status">
                        직접 다녀온 것처럼 들려요. 안 가 본 숙소면 광고 심의에 걸릴 수 있으니 &apos;~하기 좋아요&apos;처럼 추천하는 말로 바꿔 주세요.
                      </p>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      <NextButton
        onClick={onNext}
        disabled={busy || !ready}
        hint="모든 장면에 대본을 한 줄 이상 적어 주세요."
      />
    </StepCard>
  );
}
