"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Loader2, Pause, Play, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FISH_KEY_STORAGE, FISH_VOICE_PREFIX, fishListUrl, parseFishVoices, type FishVoice } from "@/lib/fish-audio";
import { TTS_SPEED_OPTIONS } from "@/lib/shotform-tts-speed";
import type { TravelVoiceSettings } from "@/lib/travel-shorts/types";
import { btnGhost, chipClass, inputClass, labelClass, selectClass } from "./travel-ui";

const GENDERS = [
  { id: "", label: "전체" },
  { id: "female", label: "여성" },
  { id: "male", label: "남성" },
] as const;

/** 피쉬 오디오 공개 목소리 전체에서 찾아 듣고 고르기 (목록은 키 없이도 보임, 음성 만들기에만 키가 필요) */
export function FishVoicePicker({
  voice,
  disabled,
  onChange,
}: {
  voice: TravelVoiceSettings;
  disabled?: boolean;
  onChange: (next: Partial<TravelVoiceSettings>) => void;
}) {
  const [key, setKey] = useState("");
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const [korean, setKorean] = useState(true);
  const [gender, setGender] = useState<"" | "female" | "male">("");
  const [licensed, setLicensed] = useState(false);
  const [page, setPage] = useState(1);
  const [voices, setVoices] = useState<FishVoice[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [playing, setPlaying] = useState("");
  const audio = useRef<HTMLAudioElement | null>(null);
  const selectedId = voice.voiceId.startsWith(FISH_VOICE_PREFIX) ? voice.voiceId.slice(FISH_VOICE_PREFIX.length) : "";

  useEffect(() => {
    setKey(localStorage.getItem(FISH_KEY_STORAGE) ?? "");
    return () => audio.current?.pause();
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setError("");
    fetch(fishListUrl({ search, korean, gender, licensed, page }), { signal: ctrl.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error();
        const next = parseFishVoices(await res.json());
        setVoices((prev) => (page === 1 ? next.voices : [...prev, ...next.voices.filter((v) => !prev.some((p) => p.id === v.id))]));
        setHasMore(next.hasMore);
        setLoading(false);
      })
      .catch(() => {
        if (ctrl.signal.aborted) return;
        setError("목소리 목록을 불러오지 못했어요.");
        setLoading(false);
      });
    return () => ctrl.abort();
  }, [search, korean, gender, licensed, page, retry]);

  /** 조건이 바뀌면 첫 쪽부터 */
  const filter = (apply: () => void) => {
    apply();
    setPage(1);
  };

  const saveKey = (value: string) => {
    const next = value.trim();
    setKey(next);
    if (next) localStorage.setItem(FISH_KEY_STORAGE, next);
    else localStorage.removeItem(FISH_KEY_STORAGE);
  };

  const listen = (v: FishVoice) => {
    audio.current?.pause();
    if (playing === v.id) return setPlaying("");
    const a = new Audio(v.sampleUrl);
    const stop = () => setPlaying((now) => (now === v.id ? "" : now));
    a.onended = stop;
    audio.current = a;
    setPlaying(v.id);
    a.play().catch(stop);
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_140px]">
        <div>
          <Label htmlFor="fish-key" className={labelClass}>
            피쉬 오디오 API 키
          </Label>
          <Input
            id="fish-key"
            type="password"
            autoComplete="off"
            value={key}
            onChange={(e) => saveKey(e.target.value)}
            placeholder="키를 붙여 넣으면 바로 저장돼요"
            aria-describedby="fish-key-help"
            className={inputClass}
          />
          <p id="fish-key-help" className="mt-1.5 text-[13px] leading-relaxed text-[#5c6170]">
            무료 모델로 만들어요.{" "}
            <a href="https://fish.audio/app/api-keys/" target="_blank" rel="noopener noreferrer" className="font-semibold text-[#0a7c86] underline">
              fish.audio에서 키 만들기
            </a>
            . 키는 이 브라우저에만 저장돼요.
          </p>
        </div>
        <div>
          <Label htmlFor="fish-speed" className={labelClass}>
            속도
          </Label>
          <select id="fish-speed" disabled={disabled} value={voice.speed} onChange={(e) => onChange({ speed: Number(e.target.value) })} className={selectClass}>
            {[...new Set([...TTS_SPEED_OPTIONS, voice.speed])].sort((a, b) => a - b).map((s) => (
              <option key={s} value={s}>
                {s}배
              </option>
            ))}
          </select>
        </div>
      </div>

      <form
        role="search"
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          filter(() => setSearch(text.trim()));
        }}
      >
        <Input aria-label="목소리 검색" value={text} onChange={(e) => setText(e.target.value)} placeholder="이름이나 느낌으로 찾기 (예: 차분한, 내레이션)" className={`${inputClass} !mt-0`} />
        <Button type="submit" variant="outline" className={btnGhost}>
          <Search className="mr-1.5 h-4 w-4" />
          찾기
        </Button>
      </form>

      <div className="flex flex-wrap gap-2" role="group" aria-label="목소리 거르기">
        {GENDERS.map((g) => (
          <button key={g.id} type="button" aria-pressed={gender === g.id} className={chipClass(gender === g.id)} onClick={() => filter(() => setGender(g.id))}>
            {g.label}
          </button>
        ))}
        <button type="button" aria-pressed={korean} className={chipClass(korean)} onClick={() => filter(() => setKorean(!korean))}>
          한국어만
        </button>
        <button type="button" aria-pressed={licensed} className={chipClass(licensed)} onClick={() => filter(() => setLicensed(!licensed))}>
          정식 허가만
        </button>
      </div>
      <p className="text-[13px] leading-relaxed text-[#5c6170]">
        사용자들이 올린 목소리라 연예인이나 캐릭터를 따라 한 것도 섞여 있어요. 광고 영상에는 「정식 허가」 목소리가 안전해요.
      </p>

      {selectedId ? (
        <p role="status" className="text-sm font-semibold text-[#0a7c86]">
          고른 목소리: {voice.voiceLabel ?? selectedId}
        </p>
      ) : null}

      <ul className="grid grid-cols-[minmax(0,1fr)] gap-2.5 sm:grid-cols-2 lg:grid-cols-3" aria-busy={loading}>
        {(page === 1 && loading ? [] : voices).map((v) => {
          const on = v.id === selectedId;
          return (
            <li key={v.id} className={`flex min-w-0 items-center gap-2 rounded-2xl border-2 bg-white p-3 ${on ? "border-[#0a7c86]" : "border-[#e3e6ec]"}`}>
              <button
                type="button"
                disabled={!v.sampleUrl}
                onClick={() => listen(v)}
                aria-label={v.sampleUrl ? `${v.title} ${playing === v.id ? "멈추기" : "들어 보기"}` : `${v.title} 샘플 없음`}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#eef7f8] text-[#0a7c86] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25 disabled:opacity-30"
              >
                {playing === v.id ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              </button>
              <button
                type="button"
                disabled={disabled}
                aria-pressed={on}
                title={v.description || undefined}
                onClick={() => onChange({ voiceId: `${FISH_VOICE_PREFIX}${v.id}`, voiceLabel: v.title, style: "" })}
                className="min-w-0 flex-1 rounded-lg py-1 text-left focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25"
              >
                <span className="flex items-center gap-1 text-[15px] font-bold text-[#0e1016]">
                  <span className="truncate">{v.title}</span>
                  {on ? <Check className="h-4 w-4 shrink-0 text-[#0a7c86]" /> : null}
                </span>
                <span className="block truncate text-[13px] text-[#5c6170]">
                  {[v.licensed ? "정식 허가" : "", v.tags.includes("female") ? "여성" : v.tags.includes("male") ? "남성" : "", v.description].filter(Boolean).join(", ") || "설명 없음"}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {loading ? (
        <p role="status" className="flex items-center gap-2 text-sm text-[#5c6170]">
          <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
          목소리를 불러오는 중
        </p>
      ) : error ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-[#b42318]">
          {error}
          <Button type="button" variant="outline" className={btnGhost} onClick={() => setRetry((n) => n + 1)}>
            다시 불러오기
          </Button>
        </div>
      ) : !voices.length ? (
        <p className="text-sm text-[#5c6170]">맞는 목소리가 없어요. 검색어를 줄이거나 「한국어만」을 꺼 보세요.</p>
      ) : hasMore ? (
        <Button type="button" variant="outline" className={btnGhost} onClick={() => setPage((p) => p + 1)}>
          목소리 더 보기
        </Button>
      ) : null}
    </div>
  );
}
