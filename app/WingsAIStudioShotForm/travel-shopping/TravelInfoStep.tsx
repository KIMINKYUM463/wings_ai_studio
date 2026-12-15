"use client";

import { useRef, useState } from "react";
import { ArrowRight, Camera, ChevronDown, Link2, Loader2, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  importCoupangTravel,
  spreadPhotos,
} from "@/lib/travel-shorts/ai-client";
import { alignScenesToPhotos } from "@/lib/travel-shorts/scene-edit";
import {
  infoFromStay,
  stayConcept,
  type MapStay,
  type StayConcept,
} from "@/lib/travel-shorts/stay-map";
import {
  TRAVEL_MAX_PHOTOS,
  mergeImportedInfo,
  type TravelInfo,
  type TravelPhoto,
} from "@/lib/travel-shorts/types";
import {
  ErrorNote,
  NextButton,
  StepCard,
  btnGhost,
  btnPrimary,
  inputClass,
  textareaClass,
  usePhotoUrls,
  type TravelStepProps,
} from "./travel-ui";
import { StayAtlas } from "./StayAtlas";
import { StayPullScene } from "./StayPullScene";
import { COUPANG_BLOCKED } from "@/lib/travel-shorts/coupang-travel";
import { CoupangPaste } from "./CoupangPaste";

/** 링크에서 가져온 사진 (AI 영상으로 바꾼 건 비용이 든 것이라 남김) */
const isImported = (p: { id: string; video?: Blob }) =>
  p.id.startsWith("cp-") && !p.video;

const fieldLabel = "text-[16px] font-bold text-[#0e1016]";
const fieldHelp = "mt-1 text-[14px] leading-relaxed text-[#5c6170]";

const FIELDS = [
  { key: "placeName", label: "숙소 이름", placeholder: "예: 바다정원 풀빌라" },
  { key: "region", label: "지역", placeholder: "예: 제주 서귀포" },
  { key: "priceText", label: "가격", placeholder: "예: 1박 18만원대" },
  { key: "bookingUrl", label: "예약 링크 (제휴 링크)", placeholder: "https://" },
] as const;

/** "편의시설: 수영장" → 이름표와 내용. 저장은 원래 줄 그대로 */
function splitLine(line: string): { tag: string; prefix: string; text: string } {
  if (line.startsWith("다른 채널 릴스"))
    return { tag: "릴스 반응", prefix: "", text: line };
  const m = line.match(
    /^(쿠팡 평점 |(?:편의시설|어울리는 여행|실제 후기 한마디|후기 요약|소개): )/,
  );
  const prefix = m?.[1] ?? "";
  return {
    tag: prefix.replace(/:?\s$/, "") || "장점",
    prefix,
    text: line.slice(prefix.length),
  };
}

/** 장점을 한 줄씩 나눠 고치고 지움 */
function HighlightRows({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const lines = value ? value.split("\n") : [];
  const set = (i: number, line: string) =>
    onChange(lines.map((l, j) => (j === i ? line : l)).join("\n"));
  return (
    <div className="mt-3 overflow-hidden rounded-2xl border border-[#dfe3ea]">
      {lines.map((line, i) => {
        const { tag, prefix, text } = splitLine(line);
        return (
          <div
            key={i}
            className="grid grid-cols-[minmax(0,1fr)_44px] items-start border-b border-[#eceef3] focus-within:bg-[#f1f8f9] sm:grid-cols-[132px_minmax(0,1fr)_44px]"
          >
            <span className="col-span-2 px-4 pt-3.5 text-[14px] font-bold text-[#0a7c86] sm:col-span-1 sm:pb-3.5 sm:leading-[26px]">
              {tag}
            </span>
            <textarea
              aria-label={tag}
              value={text.trimStart()}
              placeholder="예: 공항에서 20분"
              rows={1}
              onChange={(e) =>
                set(i, prefix + e.target.value.replace(/\n/g, " "))
              }
              className="block w-full resize-none bg-transparent px-4 py-3 text-[16px] leading-[26px] text-[#0e1016] [field-sizing:content] focus:outline-none sm:px-0"
            />
            <button
              type="button"
              aria-label={`${tag} 지우기`}
              onClick={() => onChange(lines.filter((_, j) => j !== i).join("\n"))}
              className="grid h-[50px] w-11 place-items-center text-[#8a909c] hover:text-[#b42318] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0a7c86]/40"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
      <button
        type="button"
        onClick={() => onChange(lines.length ? `${value}\n` : " ")}
        className="flex h-12 w-full items-center gap-1.5 px-4 text-[15px] font-bold text-[#0a7c86] hover:bg-[#f1f8f9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0a7c86]/40"
      >
        <Plus className="h-4 w-4" aria-hidden />
        장점 추가
      </button>
    </div>
  );
}

function OptionCard({
  checked,
  onChange,
  title,
  help,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  title: string;
  help: string;
}) {
  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-5 transition-colors has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-[#0a7c86]/25 ${checked ? "border-[#0a7c86] bg-[#f1f8f9]" : "border-[#dfe3ea] bg-white"}`}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-5 w-5 shrink-0 accent-[#0a7c86]"
      />
      <span>
        <span className="block text-[16px] font-bold text-[#0e1016]">{title}</span>
        <span className={`${fieldHelp} block`}>{help}</span>
      </span>
    </label>
  );
}

export function TravelInfoStep({ project, update, onNext }: TravelStepProps) {
  const { info } = project;
  const photos = [...project.photos, ...(project.sparePhotos ?? [])];
  const patch = (next: Partial<TravelInfo>) =>
    update((p) => ({ ...p, info: { ...p.info, ...next } }));
  const name = info.placeName.trim();
  const started = Boolean(name || info.region.trim());
  const [mapOpen, setMapOpen] = useState(!name);
  const [link, setLink] = useState("");
  const [stage, setStage] = useState("");
  const [concept, setConcept] = useState<StayConcept>("hotel");
  const [pulled, setPulled] = useState<{ photos: TravelPhoto[]; total: number }>(
    { photos: [], total: 0 },
  );
  const [error, setError] = useState("");
  /** 쿠팡이 서버를 막은 링크 → 붙여넣기 안내 */
  const [blocked, setBlocked] = useState("");
  const result = useRef<HTMLDivElement>(null);
  const urls = usePhotoUrls(photos);

  /** 쿠팡트래블 상품 → 정보와 사진을 모두 가져옴 */
  const pull = async (url: string, html?: string) => {
    const id = project.id;
    setError("");
    if (!html) setBlocked("");
    setStage("쿠팡트래블에서 정보와 사진을 가져오는 중이에요");
    setPulled({ photos: [], total: 0 });
    try {
      const imported = await importCoupangTravel(
        url,
        (photo, total) =>
          setPulled((v) => ({ photos: [...v.photos, photo], total })),
        html,
        project.lite,
      );
      setBlocked("");
      // 마지막 사진이 자리에 내려앉을 때까지
      if (!project.lite) await new Promise((r) => setTimeout(r, 1300));
      update((p) => {
        if (p.id !== id) return p; // 가져오는 사이 다른 프로젝트를 연 경우
        const own = p.photos.filter((x) => !isImported(x));
        const chosen = spreadPhotos(imported.photos);
        const next = [...own, ...chosen].slice(0, TRAVEL_MAX_PHOTOS);
        return {
          ...p,
          info: mergeImportedInfo(p.info, imported.info),
          photos: next,
          // 사진 단계에서 AI 가 전체를 보고 다시 고름
          sparePhotos: [
            ...(p.sparePhotos ?? []).filter((x) => !isImported(x)),
            ...imported.photos.filter((x) => !next.includes(x)),
          ],
          arrangePending: true,
          variants: p.variants.map((v) =>
            alignScenesToPhotos(v, p.photos, next),
          ),
        };
      });
      setLink("");
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "숙소 정보를 불러오지 못했습니다.";
      if (message === COUPANG_BLOCKED) setBlocked(url.trim());
      else setError(message);
    } finally {
      setStage("");
    }
  };

  const pickStay = (stay: MapStay) => {
    setError("");
    setBlocked("");
    // 앞 숙소 사진이 새 숙소 영상에 섞이지 않게 먼저 비움
    update((p) => {
      const next = p.photos.filter((x) => !isImported(x));
      return {
        ...p,
        info: { ...p.info, ...infoFromStay(stay, p.info) },
        photos: next,
        sparePhotos: (p.sparePhotos ?? []).filter((x) => !isImported(x)),
        variants: p.variants.map((v) => alignScenesToPhotos(v, p.photos, next)),
      };
    });
    setConcept(stayConcept(stay));
    setMapOpen(false);
    requestAnimationFrame(() =>
      result.current?.scrollIntoView({ block: "center" }),
    );
    if (stay.coupangUrl) void pull(stay.coupangUrl);
    else
      setError(
        "이 숙소는 연결된 쿠팡트래블 상품이 없어요. 아래에 링크를 넣거나 내 사진을 올려 주세요.",
      );
  };

  const paste =
    blocked && !stage ? (
      <CoupangPaste
        url={blocked}
        onHtml={(html) => void pull(blocked, html)}
      />
    ) : null;

  return (
    <StepCard
      title="어떤 숙소로 만들까요?"
      description={
        project.lite
          ? "쿠팡트래블 숙소 링크를 넣으면 정보와 사진을 가져와요."
          : "숙소를 고르면 쿠팡트래블에서 정보와 사진을 모두 가져와요. 다음 단계에서 AI가 쓸 사진만 골라 배치해요."
      }
      actions={
        <Button
          type="button"
          disabled={Boolean(stage)}
          onClick={onNext}
          className={btnGhost}
        >
          <Camera className="mr-1.5 h-4 w-4" aria-hidden />
          직접 찍은 사진으로 하기
        </Button>
      }
    >
      {/* 고른 숙소: 가져오는 과정과 결과 */}
      {started ? (
        <div
          ref={result}
          className="mb-6 rounded-[20px] bg-[#f1f8f9] p-5 sm:p-6"
          aria-live="polite"
        >
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[22px] font-black leading-tight tracking-[-0.03em] text-[#0e1016]">
                {name || info.region}
              </p>
              <p className="mt-1 text-[14px] text-[#5c6170]">
                {[name && info.region, info.priceText, photos.length ? `사진 ${photos.length}장` : ""]
                  .filter(Boolean)
                  .join(", ")}
              </p>
            </div>
            {stage ? null : (
              <Button type="button" onClick={onNext} className={btnPrimary}>
                {project.arrangePending
                  ? "AI로 사진 배치하기"
                  : photos.length
                    ? "사진 확인하기"
                    : "사진 올리기"}
                <ArrowRight className="ml-1 h-4 w-4" aria-hidden />
              </Button>
            )}
          </div>

          {stage ? (
            <>
              <p className="mt-5 flex items-center gap-2 text-[15px] font-semibold text-[#0a7c86]">
                <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                {stage}
                {pulled.total
                  ? ` ${pulled.photos.length}/${pulled.total}장`
                  : ""}
              </p>
              {project.lite ? null : (
                <StayPullScene
                  concept={concept}
                  photos={pulled.photos}
                  total={pulled.total}
                />
              )}
            </>
          ) : photos.length ? (
            <ol className="mt-5 flex gap-2.5 overflow-x-auto pb-2">
              {photos.map((p, i) => (
                <li key={p.id} className="w-[150px] shrink-0">
                  <img
                    src={urls.get(p.id)}
                    alt={p.note || `사진 ${i + 1}`}
                    className="aspect-[16/10] w-full rounded-xl bg-[#d9ebed] object-cover"
                  />
                </li>
              ))}
            </ol>
          ) : null}
          <ErrorNote message={error} />
          {paste}
        </div>
      ) : null}

      {project.lite ? null : (
        <StayAtlas
          open={mapOpen}
          onToggle={() => setMapOpen((v) => !v)}
          picked={name}
          busy={Boolean(stage)}
          onPick={pickStay}
        />
      )}

      <div className="mb-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label htmlFor="info-import" className={fieldLabel}>
            쿠팡트래블 링크로 가져오기
          </Label>
          {name ? (
            <a
              href={`https://trip.coupang.com/tp/search?q=${encodeURIComponent(name)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[14px] font-semibold text-[#0a7c86] underline-offset-4 hover:underline"
            >
              쿠팡트래블에서 {name} 찾기
            </a>
          ) : null}
        </div>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <Input
            id="info-import"
            value={link}
            disabled={Boolean(stage)}
            onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) =>
              e.key === "Enter" && link.trim() && void pull(link)
            }
            className={`${inputClass} mt-0 shrink-0 sm:w-auto sm:flex-1`}
            placeholder="https://trip.coupang.com/..."
          />
          <Button
            type="button"
            disabled={Boolean(stage) || !link.trim()}
            onClick={() => void pull(link)}
            className={`${btnGhost} shrink-0`}
          >
            <Link2 className="mr-1.5 h-4 w-4" aria-hidden />
            가져오기
          </Button>
        </div>
        {started ? null : stage ? (
          <p className="mt-3 text-[14px] font-semibold text-[#0a7c86]" role="status">
            {stage}
          </p>
        ) : (
          <>
            <ErrorNote message={error} />
            {paste}
          </>
        )}
      </div>

      <details className="group rounded-2xl border border-[#e3e6ec]">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-5 py-4 text-[15px] font-bold text-[#0e1016] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25 [&::-webkit-details-marker]:hidden">
          {started ? "숙소 정보 고치기" : "숙소 정보 직접 쓰기"}
          <ChevronDown
            className="h-5 w-5 text-[#5c6170] transition-transform group-open:rotate-180 motion-reduce:transition-none"
            aria-hidden
          />
        </summary>
        <div className="space-y-8 border-t border-[#eceef3] p-5 sm:p-7">
          <div className="grid gap-x-6 gap-y-6 md:grid-cols-2">
            {FIELDS.map((f) => (
              <div key={f.key}>
                <Label htmlFor={`info-${f.key}`} className={fieldLabel}>
                  {f.label}
                </Label>
                <Input
                  id={`info-${f.key}`}
                  value={info[f.key]}
                  onChange={(e) => patch({ [f.key]: e.target.value })}
                  className={`${inputClass} h-12 text-[16px] font-medium md:text-[16px]`}
                  placeholder={f.placeholder}
                />
              </div>
            ))}
          </div>

          <div>
            <p className={fieldLabel}>대본에 쓸 내용</p>
            <p className={fieldHelp}>
              따로 돈을 내는 시설은 뒤에 (유료), 철마다 여는 곳은 (여름 운영)이라고
              적어 주세요.
            </p>
            <HighlightRows
              value={info.highlights}
              onChange={(highlights) => patch({ highlights })}
            />
          </div>

          <div>
            <Label htmlFor="info-ref" className={fieldLabel}>
              참고할 릴스 대본
            </Label>
            <p className={fieldHelp}>
              잘 터진 릴스의 말을 붙여 넣으면 같은 순서로, 문장은 새로 써요. 비워
              둬도 돼요.
            </p>
            <Textarea
              id="info-ref"
              value={info.refScript ?? ""}
              onChange={(e) => patch({ refScript: e.target.value })}
              className={`${textareaClass} text-[16px] md:text-[16px]`}
              rows={3}
            />
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <OptionCard
              checked={info.hideName}
              onChange={(hideName) => patch({ hideName })}
              title="숙소 이름과 지역 숨기기"
              help="“어딘지 궁금하면 댓글” 방식이에요. 대본, 제목, 해시태그에서 이름을 빼요."
            />
            <OptionCard
              checked={Boolean(info.visited)}
              onChange={(visited) => patch({ visited })}
              title="직접 다녀온 숙소예요"
              help="진짜 다녀왔을 때만 켜세요. 안 가 본 곳을 다녀온 것처럼 쓰면 광고 심의에 걸릴 수 있어요."
            />
          </div>
        </div>
      </details>

      <NextButton
        onClick={onNext}
        disabled={Boolean(stage)}
        label={started ? "다음 단계" : "숙소 없이 내 사진으로"}
        hint="사진을 다 가져오면 넘어갈 수 있어요."
      />
    </StepCard>
  );
}
