"use client";

import { useState } from "react";
import { Check, Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { SCRIPT_FRAME_GUIDES } from "@/lib/travel-shorts/may/script";
import { btnGhost, btnPrimary, labelClass } from "./travel-ui";

export type ScriptStructure<T extends string> = {
  id: T;
  label: string;
  description: string;
  example: string;
  /** 목소리 대본만 시간대별 구조가 있음 (배경음만 영상은 첫 문장 방식만) */
  guide?: (typeof SCRIPT_FRAME_GUIDES)[keyof typeof SCRIPT_FRAME_GUIDES];
};

const MAX_PICKS = 3;
const BEAT_COLORS = ["#0e1016", "#0a7c86", "#58aab1", "#b9dadd"];
const focusRing = "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25";
const slotName = (i: number) => `${String.fromCharCode(65 + i)}안`;

/** "2~11초" → 9 */
const beatSeconds = (time: string) => {
  const [from = 0, to = 1] = (time.match(/\d+/g) ?? []).map(Number);
  return to - from;
};

function BeatBar({ guide }: { guide: NonNullable<ScriptStructure<string>["guide"]> }) {
  return (
    <span className="flex gap-0.5" aria-hidden>
      {guide.beats.map((b, i) => (
        <span key={b.time} className="min-w-0" style={{ flexGrow: beatSeconds(b.time), flexBasis: 0 }}>
          <span className="block h-1.5 rounded-full" style={{ background: BEAT_COLORS[i] }} />
        </span>
      ))}
    </span>
  );
}

/** A·B·C안 칸마다 대본 구조를 하나씩 — 칸을 누르면 팝업에서 흐름과 예시를 보고 고름 */
export function ScriptStructurePicker<T extends string>({
  structures,
  picks,
  onChange,
  title,
  hint,
}: {
  structures: ScriptStructure<T>[];
  picks: T[];
  onChange: (next: T[]) => void;
  title: string;
  hint: string;
}) {
  const [slot, setSlot] = useState(0);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<T>(structures[0]!.id);
  const byId = (id: T) => structures.find((s) => s.id === id) ?? structures[0]!;
  const current = byId(draft);
  const adding = slot >= picks.length;

  const openSlot = (i: number) => {
    setSlot(i);
    setDraft(picks[i] ?? structures.find((s) => !picks.includes(s.id))!.id);
    setOpen(true);
  };
  const confirm = () => {
    onChange(adding ? [...picks, draft] : picks.map((p, i) => (i === slot ? draft : p)));
    setOpen(false);
  };

  return (
    <div className="mb-8">
      <p className={labelClass}>{title}</p>
      <p className="mt-1 text-sm text-[#5c6170]">{hint}</p>
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-3">
        {picks.map((id, i) => {
          const s = byId(id);
          return (
            <button
              key={id}
              type="button"
              aria-haspopup="dialog"
              onClick={() => openSlot(i)}
              className={`flex min-w-0 flex-col rounded-2xl border border-[#dfe3ea] bg-white p-4 text-left transition-colors hover:border-[#0a7c86] motion-reduce:transition-none ${focusRing}`}
            >
              <span className="flex items-center justify-between text-[13px] font-semibold">
                <span className="text-[#5c6170]">{slotName(i)}</span>
                <span className="flex items-center gap-1 text-[#0a7c86]">
                  <RefreshCw className="h-3.5 w-3.5" />
                  바꾸기
                </span>
              </span>
              <span className="mt-2 text-lg font-black tracking-[-0.02em] text-[#0e1016]">{s.label}</span>
              <span className="mb-4 mt-1 line-clamp-2 text-sm leading-relaxed text-[#5c6170]">
                &ldquo;{s.guide?.beats[0]?.line ?? s.example}&rdquo;
              </span>
              {s.guide ? (
                <span className="mt-auto block">
                  <BeatBar guide={s.guide} />
                  <span className="mt-1.5 block text-xs text-[#5c6170]">{s.guide.beats.map((b) => b.role).join(", ")}</span>
                </span>
              ) : null}
            </button>
          );
        })}
        {picks.length < MAX_PICKS ? (
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => openSlot(picks.length)}
            className={`flex min-h-24 items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-[#d5d9e1] text-sm font-semibold text-[#3b3f4a] hover:border-[#0a7c86] hover:text-[#0a7c86] ${focusRing}`}
          >
            <Plus className="h-4 w-4" />
            {slotName(picks.length)} 추가
          </button>
        ) : null}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[88dvh] flex-col gap-0 overflow-hidden rounded-[20px] border-[#e3e6ec] bg-white p-0 text-[#0e1016] sm:max-w-4xl">
          <div className="border-b border-[#e3e6ec] px-5 py-4 pr-12 sm:px-6">
            <DialogTitle className="text-xl font-black tracking-[-0.02em]">{slotName(slot)} 대본 구조 고르기</DialogTitle>
            <DialogDescription className="mt-1 text-sm text-[#5c6170]">
              왼쪽에서 구조를 누르면 어떤 순서로 말하는지 예시로 보여요.
            </DialogDescription>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto md:grid md:grid-cols-[260px_minmax(0,1fr)] md:overflow-hidden">
            <div
              role="group"
              aria-label="대본 구조 목록"
              className="flex flex-wrap gap-2 border-b border-[#e3e6ec] p-4 md:flex-col md:flex-nowrap md:gap-1 md:overflow-y-auto md:border-b-0 md:border-r md:p-3"
            >
              {structures.map((s) => {
                const usedAt = picks.indexOf(s.id);
                const taken = usedAt >= 0 && usedAt !== slot;
                const active = s.id === draft;
                return (
                  <button
                    key={s.id}
                    type="button"
                    disabled={taken}
                    aria-pressed={active}
                    onClick={() => setDraft(s.id)}
                    className={`shrink-0 rounded-xl border px-3 py-2 text-left disabled:opacity-50 md:py-2.5 ${focusRing} ${
                      active ? "border-[#0a7c86] bg-[#eef7f8]" : "border-[#e3e6ec] hover:bg-[#f5f6fa] md:border-transparent"
                    }`}
                  >
                    <span className="flex items-center justify-between gap-2 text-[15px] font-bold">
                      {s.label}
                      {taken ? <span className="text-xs font-semibold text-[#5c6170]">{slotName(usedAt)}</span> : null}
                      {active ? <Check className="hidden h-4 w-4 text-[#0a7c86] md:block" /> : null}
                    </span>
                    <span className="mt-0.5 hidden text-[13px] leading-snug text-[#5c6170] md:block">{s.description}</span>
                  </button>
                );
              })}
            </div>

            <div className="p-5 md:overflow-y-auto sm:p-6" aria-live="polite">
              <h3 className="text-[22px] font-black tracking-[-0.02em]">{current.label}</h3>
              <p className="mt-1 text-[15px] leading-relaxed text-[#3b3f4a]">{current.guide?.formula ?? current.description}</p>
              {current.guide ? (
                <>
                  <div className="mt-5">
                    <BeatBar guide={current.guide} />
                  </div>
                  <ol className="mt-4 space-y-4">
                    {current.guide.beats.map((b, i) => (
                      <li key={b.time} className="grid grid-cols-[68px_minmax(0,1fr)] gap-3">
                        <div>
                          <p className="flex items-center gap-1.5 text-sm font-bold">
                            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: BEAT_COLORS[i] }} />
                            {b.role}
                          </p>
                          <p className="mt-0.5 text-xs tabular-nums text-[#5c6170]">{b.time}</p>
                        </div>
                        <div>
                          <p className="text-base font-semibold leading-snug">{b.line}</p>
                          <p className="mt-1 text-[13px] leading-relaxed text-[#5c6170]">{b.why}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                  <dl className="mt-6 space-y-3 border-t border-[#e3e6ec] pt-4 text-sm leading-relaxed">
                    <div>
                      <dt className="font-bold">잘 맞는 숙소</dt>
                      <dd className="text-[#3b3f4a]">{current.guide.bestFor}</dd>
                    </div>
                    <div>
                      <dt className="font-bold">주의할 점</dt>
                      <dd className="text-[#3b3f4a]">{current.guide.caution}</dd>
                    </div>
                  </dl>
                </>
              ) : (
                <div className="mt-5 rounded-2xl bg-[#f5f6fa] p-5">
                  <p className="text-sm text-[#5c6170]">첫 장면 예시</p>
                  <p className="mt-1 text-lg font-bold leading-snug">{current.example}</p>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[#e3e6ec] px-5 py-3.5 sm:px-6">
            {!adding && picks.length > 1 ? (
              <Button
                type="button"
                variant="outline"
                className={`mr-auto ${btnGhost}`}
                onClick={() => {
                  onChange(picks.filter((_, i) => i !== slot));
                  setOpen(false);
                }}
              >
                {slotName(slot)} 빼기
              </Button>
            ) : null}
            <Button type="button" className={btnPrimary} onClick={confirm}>
              이 구조로 쓰기
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
