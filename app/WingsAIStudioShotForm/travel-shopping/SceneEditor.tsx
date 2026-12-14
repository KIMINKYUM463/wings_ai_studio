"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Loader2, Music2, Plus, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { buildTravelAudio } from "@/lib/travel-shorts/audio";
import { drawTravelFrame, type TravelFrameInput } from "@/lib/travel-shorts/render";
import {
  addScene,
  calmScenes,
  clipIds,
  moveScene,
  patchScene,
  removeScene,
  restoreScenes,
  sortPhotosByScenes,
} from "@/lib/travel-shorts/scene-edit";
import {
  DEFAULT_TRAVEL_STYLE,
  TRAVEL_MOTIONS,
  TRAVEL_NO_VOICE,
  TRAVEL_SCENE_SECS,
  onlyCaptionsChanged,
  travelScriptKey,
  type TravelMotion,
  type TravelProject,
  type TravelScriptVariant,
} from "@/lib/travel-shorts/types";
import { sfxLabel } from "./SfxPicker";
import {
  ErrorNote,
  StepCard,
  btnGhost,
  btnInk,
  inputClass,
  labelClass,
  selectClass,
  textareaClass,
  usePhotoUrls,
  type TravelStepProps,
} from "./travel-ui";

/** 영상의 한 순간을 작은 그림으로. 영상 클립은 빼고 사진으로 그림 (큰 미리보기의 재생 위치를 건드리지 않게) */
export function FrameThumb({
  input,
  at,
  fontTick,
  label,
  className,
  scale = 1,
}: {
  input: TravelFrameInput;
  at: number;
  fontTick: number;
  label: string;
  className: string;
  /** 크게 보여 줄 때 또렷하게 */
  scale?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (ctx) drawTravelFrame(ctx, { ...input, videos: undefined }, at);
  }, [input, at, fontTick]);
  return (
    <canvas ref={ref} width={270 * scale} height={480 * scale} role="img" aria-label={label} className={className} />
  );
}

const iconBtn =
  "flex h-11 w-11 items-center justify-center rounded-xl border border-[#e3e6ec] bg-white text-[#0e1016] hover:border-[#c9ced8] disabled:opacity-30 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25";

/** 완성 단계의 간단 편집: 자막·순서·길이·카메라·좌우 위치·빼기·넣기 */
export function SceneEditor({
  project,
  variant,
  frameInput,
  fontTick,
  disabled,
  update,
  onSeek,
  current,
  playing,
  onSfx,
}: {
  project: TravelProject;
  variant: TravelScriptVariant;
  frameInput: TravelFrameInput;
  fontTick: number;
  disabled: boolean;
  update: TravelStepProps["update"];
  /** 큰 미리보기를 이 시각으로. stay = 글을 고치는 중이라 화면은 움직이지 않음 */
  onSeek: (sec: number, stay?: boolean) => void;
  /** 재생 막대가 있는 장면 (이 장면만 펼쳐서 고침) */
  current: number;
  playing: boolean;
  /** 이 장면의 효과음 고르는 창 열기 */
  onSfx: (scene: number) => void;
}) {
  const [undo, setUndo] = useState<Array<{ variant: TravelScriptVariant; audio?: TravelProject["audio"] }>>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const urls = usePhotoUrls(project.photos);
  const { scenes } = frameInput.timeline;
  const needsAudio = project.audio?.scriptKey !== travelScriptKey(variant);
  const sfxOn = (project.style ?? DEFAULT_TRAVEL_STYLE).sfx;
  const noVoice = project.voice.voiceId === TRAVEL_NO_VOICE;
  const calm = project.audio && !needsAudio && !noVoice ? calmScenes(variant, project.audio, clipIds(project.photos)) : null;
  const unused = project.photos.filter((p) => !variant.scenes.some((s) => s.photoId === p.id));
  const locked = disabled || Boolean(busy);

  const write = (fn: (v: TravelScriptVariant) => TravelScriptVariant) =>
    update((p) => {
      const at = p.variants[p.selectedVariant] ? p.selectedVariant : 0;
      const next = fn(p.variants[at]!);
      return {
        ...p,
        variants: p.variants.map((v, i) => (i === at ? next : v)),
        photos: sortPhotosByScenes(p.photos, next.scenes),
      };
    });
  const edit = (fn: (v: TravelScriptVariant) => TravelScriptVariant) => {
    setUndo((u) => [...u.slice(-19), { variant }]);
    write(fn);
  };
  // 대본 안을 바꾸고 오면 예전 안의 기록으로 되돌아가지 않게
  useEffect(() => setUndo([]), [project.selectedVariant]);

  // 타임라인에서 고른 장면이 목록 밖이면 목록 안에서만 스크롤 (페이지는 안 움직임)
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const row = list.current?.children[current] as HTMLElement | undefined;
    const box = row?.closest<HTMLElement>("[data-tab-scroll]");
    if (!row || !box || box.scrollHeight <= box.clientHeight) return;
    const r = row.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    if (r.top < b.top || r.bottom > b.bottom) box.scrollTop += r.top - b.top - 12;
  }, [current, playing]);

  const rebuildAudio = async () => {
    setError("");
    setBusy("준비 중");
    try {
      const audio = await buildTravelAudio(variant, project.voice, setBusy);
      update((p) => ({ ...p, audio }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "소리를 다시 만들지 못했어요.");
    } finally {
      setBusy("");
    }
  };

  return (
    <StepCard
      title="장면 편집"
      description="장면을 누르면 미리보기가 그 장면으로 가고, 길이와 움직임, 효과음이 펼쳐져요."
      actions={
        <Button
          type="button"
          variant="outline"
          className={btnGhost}
          disabled={!undo.length || locked}
          onClick={() => {
            const before = undo[undo.length - 1]!;
            setUndo((u) => u.slice(0, -1));
            // 장면을 합친 것은 글도 바뀌었으니 합치기 전 대본과 소리를 통째로 되돌림
            write((now) => (before.audio ? { ...before.variant, headline: now.headline } : restoreScenes(now, before.variant)));
            if (before.audio) update((p) => ({ ...p, audio: before.audio! }));
          }}
        >
          <Undo2 className="mr-2 h-4 w-4" />
          되돌리기
        </Button>
      }
    >
      {needsAudio ? (
        <div className="mb-5 rounded-xl border border-[#f0dcae] bg-[#fdf8ec] px-4 py-3" role="status">
          <p className="text-sm text-[#7a5410]">
            {project.audio
              ? "편집한 내용과 소리가 어긋나 있어요. 저장하기 전에 맞춰 주세요."
              : "아직 소리가 없어요. 편집을 마친 뒤 만들어 주세요."}
            {noVoice ? "" : " 유료 목소리를 골랐다면 만들 때마다 사용량이 들어요."}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" className={btnInk} disabled={locked} onClick={() => void rebuildAudio()}>
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" /> : null}
              {busy || `${noVoice ? "배경음악" : "목소리"} ${project.audio ? "다시 " : ""}만들기`}
            </Button>
            {onlyCaptionsChanged(project.audio, variant) ? (
              <Button
                type="button"
                variant="outline"
                className={btnGhost}
                disabled={locked}
                onClick={() =>
                  update((p) => (p.audio ? { ...p, audio: { ...p.audio, scriptKey: travelScriptKey(variant) } } : p))
                }
              >
                소리는 그대로, 자막만 바꾸기
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      {calm && calm.variant.scenes.length < variant.scenes.length ? (
        <div className="mb-5 rounded-xl border border-[#cfe5e7] bg-[#eef7f8] px-4 py-3" role="status">
          <p className="text-[15px] leading-relaxed text-[#0e1016]">
            사진이 빨리 넘어가요. 가장 짧은 장면이 {Math.min(...scenes.map(([a, b]) => b - a)).toFixed(1)}초예요.
            목소리는 그대로 두고 짧은 장면만 합칠 수 있어요.
          </p>
          <Button
            type="button"
            className={`${btnInk} mt-3`}
            disabled={locked}
            onClick={() => {
              setUndo((u) => [...u.slice(-19), { variant, audio: project.audio }]);
              write(() => calm.variant);
              update((p) => ({ ...p, audio: calm.audio }));
            }}
          >
            사진 {calm.variant.scenes.length}장으로 천천히 넘기기
          </Button>
        </div>
      ) : null}
      <ErrorNote message={error} />

      <ol ref={list} className="space-y-2.5">
        {variant.scenes.map((scene, i) => {
          const [start, end] = scenes[i] ?? [0, 0];
          const photo = project.photos.find((p) => p.id === scene.photoId);
          const bmp = frameInput.images.get(scene.photoId);
          const at = start + Math.min(0.5, (end - start) * 0.6);
          const n = i + 1;
          const on = i === current;
          const open = on && !playing;
          return (
            <li key={scene.photoId} className={`rounded-2xl border p-3 ${on ? "border-[#0a7c86] bg-[#f6fbfb]" : "border-[#e3e6ec] hover:border-[#c9ced8]"}`}>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => onSeek(at)}
                  className="relative w-[72px] shrink-0 self-start overflow-hidden rounded-xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25"
                  aria-label={`${n}번 장면을 미리보기에서 보기`}
                >
                  <FrameThumb input={frameInput} at={at} fontTick={fontTick} label="" className="block w-full" />
                  <span className="absolute left-1 top-1 rounded-md bg-[#0e1016]/75 px-1.5 text-xs font-bold text-white">
                    {n}
                  </span>
                </button>
                <div className="min-w-0 flex-1">
                  <p className="mb-1.5 flex items-center gap-2 text-[13px] tabular-nums text-[#5c6170]">
                    <span className="shrink-0">
                      {start.toFixed(1)}~{end.toFixed(1)}초
                    </span>
                    {sfxOn && scene.sfx && !open ? (
                      <span className="flex min-w-0 items-center gap-1">
                        <Music2 className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{sfxLabel(scene.sfx)}</span>
                      </span>
                    ) : null}
                  </p>
                  <Textarea
                    value={scene.line}
                    rows={2}
                    disabled={locked}
                    onFocus={() => {
                      if (!on) onSeek(at, true);
                    }}
                    onChange={(e) => write((v) => patchScene(v, i, { line: e.target.value }))}
                    aria-label={`${n}번 장면 자막`}
                    placeholder="자막을 적어 주세요"
                    className={`${textareaClass} mt-0 resize-none`}
                  />
                  {open ? (
                  <div className="mt-2 flex gap-2">
                    <button type="button" className={iconBtn} disabled={locked || i === 0} aria-label={`${n}번 장면 앞으로`} onClick={() => edit((v) => moveScene(v, i, -1))}>
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button type="button" className={iconBtn} disabled={locked || i === variant.scenes.length - 1} aria-label={`${n}번 장면 뒤로`} onClick={() => edit((v) => moveScene(v, i, 1))}>
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button type="button" className={`${iconBtn} ml-auto text-[#a3271c]`} disabled={locked || variant.scenes.length < 2} aria-label={`${n}번 장면 빼기`} onClick={() => edit((v) => removeScene(v, i))}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  ) : null}
                </div>
              </div>
              {open ? (
              <>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <label className={labelClass}>
                  길이 (지금 {(end - start).toFixed(1)}초)
                  <select
                    className={selectClass}
                    disabled={locked}
                    value={scene.sec ?? ""}
                    onChange={(e) => edit((v) => patchScene(v, i, { sec: Number(e.target.value) || undefined }))}
                  >
                    <option value="">자동</option>
                    {TRAVEL_SCENE_SECS.map((s) => (
                      <option key={s} value={s}>
                        {s}초
                      </option>
                    ))}
                  </select>
                </label>
                <label className={labelClass}>
                  카메라 움직임
                  <select
                    className={selectClass}
                    disabled={locked}
                    value={scene.motion}
                    onChange={(e) => edit((v) => patchScene(v, i, { motion: e.target.value as TravelMotion }))}
                  >
                    {TRAVEL_MOTIONS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <button
                type="button"
                aria-haspopup="dialog"
                disabled={locked}
                onClick={() => onSfx(i)}
                className="mt-3 flex h-11 w-full items-center gap-2 rounded-xl border border-[#e3e6ec] px-3 text-left text-[15px] hover:border-[#0a7c86] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25"
              >
                <Music2 className="h-4 w-4 shrink-0 text-[#0a7c86]" />
                <span className="shrink-0 font-semibold">효과음</span>
                <span className="min-w-0 flex-1 truncate text-[#5c6170]">{sfxOn ? sfxLabel(scene.sfx) : "꺼짐"}</span>
                <span className="shrink-0 text-sm font-semibold text-[#0a7c86]">바꾸기</span>
              </button>
              <label className={`mt-3 block ${labelClass}`}>
                작은 안내 (자막 위에 나와요)
                <Input
                  value={scene.badge ?? ""}
                  maxLength={20}
                  disabled={locked}
                  onChange={(e) => write((v) => patchScene(v, i, { badge: e.target.value || undefined }))}
                  placeholder="예: 여름 시즌 운영"
                  className={inputClass}
                />
              </label>
              {photo && bmp && bmp.width / bmp.height > 0.6 ? (
                <label className={`mt-3 block ${labelClass}`}>
                  사진에서 보여줄 곳 (왼쪽 ↔ 오른쪽)
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={photo.focusX ?? 0.5}
                    disabled={locked}
                    onChange={(e) => {
                      const focusX = Number(e.target.value);
                      update((p) => ({
                        ...p,
                        photos: p.photos.map((ph) => (ph.id === photo.id ? { ...ph, focusX, focusByUser: true } : ph)),
                      }));
                    }}
                    className="mt-1 h-11 w-full accent-[#0a7c86]"
                  />
                </label>
              ) : null}
              </>
              ) : null}
            </li>
          );
        })}
      </ol>
      {!noVoice ? (
        <p className="mt-3 text-[13px] text-[#5c6170]">고른 길이보다 목소리가 길면 목소리가 끝날 때까지 보여줘요.</p>
      ) : null}

      {unused.length ? (
        <div className="mt-5">
          <p className={labelClass}>안 쓰는 사진 (누르면 맨 뒤에 장면으로 들어가요)</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {unused.map((p, i) => (
              <button
                key={p.id}
                type="button"
                disabled={locked}
                onClick={() => edit((v) => addScene(v, p.id))}
                aria-label={`안 쓰는 사진 ${i + 1} 넣기`}
                className="relative h-20 w-[60px] overflow-hidden rounded-xl border border-[#e3e6ec] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25"
              >
                {urls.get(p.id) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={urls.get(p.id)} alt="" className="h-full w-full object-cover" />
                ) : null}
                <span className="absolute inset-x-0 bottom-0 flex justify-center bg-[#0e1016]/70 py-0.5 text-white">
                  <Plus className="h-4 w-4" />
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </StepCard>
  );
}
