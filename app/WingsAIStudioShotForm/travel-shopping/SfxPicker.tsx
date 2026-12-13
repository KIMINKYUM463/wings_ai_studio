"use client";

import { useEffect, useRef, useState } from "react";
import { Play, Search, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { STORY_SHOPPING_SFX_CATALOG } from "@/lib/story-shopping-sfx-catalog";
import { prepareTravelSfx } from "@/lib/travel-shorts/render";
import { NO_SFX, librarySfxClip, type SfxCue } from "@/lib/travel-shorts/sfx-plan";
import { btnGhost, btnPrimary, chipClass, inputClass } from "./travel-ui";

/** 여행 영상에 잘 맞는 것 먼저 (나머지는 전체·검색에서) */
const PICKS = [
  ["304", "휙 (부드럽게)"],
  ["213", "휙 (장면 전환 1)"],
  ["214", "휙 (장면 전환 2)"],
  ["289", "슥 넘기기"],
  ["303", "휘이익 (올라가는)"],
  ["042", "뿅"],
  ["223", "뽁"],
  ["279", "팝"],
  ["067", "뾰옥 (물방울)"],
  ["084", "찰칵 (카메라)"],
  ["278", "종이 넘기기"],
  ["266", "띠링 (귀여운 종)"],
  ["286", "반짝반짝"],
  ["271", "요정 가루"],
  ["175", "딩"],
  ["258", "톡 (작은 종)"],
  ["293", "말풍선"],
  ["298", "톡톡 (자막)"],
  ["273", "쿵 (부드럽게)"],
  ["055", "둥 (큰북)"],
  ["160", "천사 소리"],
  ["211", "짜잔"],
].map(([id, label]) => ({ id: id!, label: label! }));
/** 영어 이름은 추천에 붙인 한국어 이름으로 보여 줌 */
const LIBRARY = STORY_SHOPPING_SFX_CATALOG.map((s) => ({ id: s.id, label: PICKS.find((p) => p.id === s.id)?.label ?? s.label, name: s.label }));

export const sfxLabel = (id?: string) =>
  !id ? "자동" : id === NO_SFX ? "없음" : (LIBRARY.find((s) => s.id === id)?.label ?? "자동");

/** 효과음 하나 들어 보기. 새로 누르면 앞의 소리는 멈춤 */
export function useSfxPlayer() {
  const [playing, setPlaying] = useState("");
  const ctxRef = useRef<AudioContext | null>(null);
  const nodeRef = useRef<AudioBufferSourceNode | null>(null);
  const wanted = useRef("");

  const stop = () => {
    wanted.current = "";
    try {
      nodeRef.current?.stop();
    } catch {
      // 이미 끝남
    }
    nodeRef.current = null;
    setPlaying("");
  };
  useEffect(
    () => () => {
      wanted.current = "";
      void ctxRef.current?.close();
    },
    [],
  );

  const play = async (key: string, clip: Omit<SfxCue, "at"> | null) => {
    stop();
    if (!clip) return;
    wanted.current = key;
    setPlaying(key);
    const ctx = (ctxRef.current ??= new AudioContext());
    await ctx.resume();
    const start = await prepareTravelSfx(ctx, ctx.destination, [{ ...clip, at: 0 }]);
    if (wanted.current !== key) return;
    const [node] = start(ctx.currentTime);
    if (!node) return setPlaying("");
    nodeRef.current = node;
    node.onended = () => {
      if (nodeRef.current === node) setPlaying("");
    };
  };
  return { playing, play, stop };
}

/** 장면 효과음 고르기 — 누르면 바로 들려주고, 「이 효과음 넣기」로 정함 */
export function SfxPicker({
  scene,
  value,
  onPick,
  onClose,
}: {
  /** 1부터. null 이면 닫힘 */
  scene: number | null;
  value?: string;
  onPick: (id: string | undefined) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<string | undefined>(value);
  const [tab, setTab] = useState<"picks" | "all">("picks");
  const [query, setQuery] = useState("");
  const { playing, play, stop } = useSfxPlayer();

  useEffect(() => {
    setDraft(value);
    setQuery("");
    if (scene === null) stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene]);
  const q = query.trim().toLowerCase().replace(/\s/g, "");
  const list = q
    ? LIBRARY.filter((s) => `${s.id}${s.label}${s.name}`.toLowerCase().replace(/\s/g, "").includes(q))
    : tab === "picks"
      ? PICKS
      : LIBRARY;

  return (
    <Dialog open={scene !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex h-[min(720px,88dvh)] flex-col gap-0 overflow-hidden rounded-[20px] border-[#e3e6ec] bg-white p-0 text-[#0e1016] sm:max-w-xl">
        <div className="border-b border-[#e3e6ec] px-5 pb-4 pt-4">
          <DialogTitle className="pr-8 text-xl font-black tracking-[-0.02em]">{scene}번 장면 효과음</DialogTitle>
          <DialogDescription className="mt-1 text-sm text-[#5c6170]">
            누르면 바로 들려요. 크기는 목소리보다 작게 자동으로 맞춰요.
          </DialogDescription>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-[14px] h-4 w-4 text-[#5c6170]" aria-hidden />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="효과음 찾기"
              placeholder="이름으로 찾기 (휙, 뿅, 띵, 웃음)"
              className={`${inputClass} pl-10`}
            />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" aria-pressed={!q && tab === "picks"} className={chipClass(!q && tab === "picks")} onClick={() => { setTab("picks"); setQuery(""); }}>
              여행 추천 {PICKS.length}
            </button>
            <button type="button" aria-pressed={!q && tab === "all"} className={chipClass(!q && tab === "all")} onClick={() => { setTab("all"); setQuery(""); }}>
              전체 {LIBRARY.length}
            </button>
          </div>
        </div>

        <ul className="min-h-0 flex-1 overflow-y-auto p-2" aria-label="효과음 목록">
          {list.map((s) => {
            const on = draft === s.id;
            const sounding = playing === s.id;
            return (
              <li key={s.id}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    setDraft(s.id);
                    if (sounding) stop();
                    else void play(s.id, librarySfxClip(s.id));
                  }}
                  className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25 ${on ? "bg-[#eef7f8]" : "hover:bg-[#f5f6fa]"}`}
                >
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${sounding ? "bg-[#0a7c86] text-white" : "bg-[#eceef3] text-[#2a2e38]"}`}>
                    {sounding ? <Square className="h-3 w-3 fill-current" /> : <Play className="h-3.5 w-3.5 fill-current" />}
                  </span>
                  <span className={`min-w-0 flex-1 text-[15px] ${on ? "font-bold text-[#0a7c86]" : "font-medium"}`}>{s.label}</span>
                  <span className="text-xs tabular-nums text-[#5c6170]">{(librarySfxClip(s.id)?.dur ?? 0).toFixed(1)}초</span>
                </button>
              </li>
            );
          })}
          {!list.length ? <li className="px-3 py-10 text-center text-sm text-[#5c6170]">찾는 효과음이 없어요. 다른 말로 찾아보세요.</li> : null}
        </ul>

        <div className="flex flex-wrap items-center gap-2 border-t border-[#e3e6ec] px-5 py-3.5">
          <Button type="button" variant="outline" className={btnGhost} onClick={() => onPick(undefined)}>
            자동
          </Button>
          <Button type="button" variant="outline" className={btnGhost} onClick={() => onPick(NO_SFX)}>
            없음
          </Button>
          <Button type="button" className={`ml-auto ${btnPrimary}`} disabled={!draft || draft === NO_SFX} onClick={() => onPick(draft)}>
            이 효과음 넣기
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
