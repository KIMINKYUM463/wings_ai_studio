"use client";

import { useState } from "react";
import { Link2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  classifyTravelPhotos,
  hasTravelAiKey,
  importCoupangTravel,
} from "@/lib/travel-shorts/ai-client";
import { alignScenesToPhotos } from "@/lib/travel-shorts/scene-edit";
import {
  TRAVEL_MAX_PHOTOS,
  TRAVEL_PLATFORMS,
  mergeImportedInfo,
  type TravelInfo,
} from "@/lib/travel-shorts/types";
import {
  ErrorNote,
  NextButton,
  StepCard,
  btnPrimary,
  chipClass,
  inputClass,
  labelClass,
  panelClass,
  textareaClass,
  type TravelStepProps,
} from "./travel-ui";
import { StayAtlas } from "./StayAtlas";

export function TravelInfoStep({ project, update, onNext }: TravelStepProps) {
  const { info } = project;
  const patch = (next: Partial<TravelInfo>) =>
    update((p) => ({ ...p, info: { ...p.info, ...next } }));
  const ready = Boolean(info.placeName.trim() || info.region.trim());
  const [link, setLink] = useState("");
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");

  /** 숙소 정보로 칸을 채우고, 사진은 AI 가 안 쓸 것을 빼고 순서까지 정해 빈 자리만큼 뒤에 붙임 */
  const importLink = async () => {
    setImporting(true);
    setError("");
    try {
      const imported = await importCoupangTravel(link);
      if (hasTravelAiKey())
        // 실패하면 가져온 순서 그대로. 사진 단계에서 다시 누를 수 있음
        imported.photos = await classifyTravelPhotos(imported.photos).catch(() => imported.photos);
      update((p) => {
        const photos = [...p.photos, ...imported.photos].slice(
          0,
          TRAVEL_MAX_PHOTOS,
        );
        return {
          ...p,
          info: mergeImportedInfo(p.info, imported.info),
          photos,
          variants: p.variants.map((v) => alignScenesToPhotos(v, p.photos, photos)),
        };
      });
      setLink("");
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "숙소 링크를 불러오지 못했습니다.",
      );
    } finally {
      setImporting(false);
    }
  };

  return (
    <StepCard
      eyebrow="1단계 · 숙소·상품"
      title="어떤 숙소·여행상품인가요?"
      description="입력한 내용만 대본에 씁니다. 모르는 칸은 비워 두면 AI가 지어내지 않아요."
    >
      <StayAtlas info={info} onPick={patch} defaultOpen={!info.placeName.trim()} />

      <div className="mb-8 rounded-2xl border border-[#0a7c86]/20 bg-[#eef7f8] p-5">
        <Label htmlFor="info-import" className={labelClass}>
          숙소 링크로 사진·정보 채우기
        </Label>
        {info.placeName.trim() ? (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px] text-[#5c6170]">
            <span>「{info.placeName.trim()}」 링크 찾기</span>
            {[
              ["쿠팡", `https://www.coupang.com/np/search?q=${encodeURIComponent(info.placeName.trim())}`],
              ["네이버", `https://search.naver.com/search.naver?query=${encodeURIComponent(`${info.placeName.trim()} 예약`)}`],
              ["구글", `https://www.google.com/search?q=${encodeURIComponent(`${info.placeName.trim()} 숙소 예약`)}`],
            ].map(([label, href]) => (
              <a
                key={label}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full border border-[#0a7c86]/25 bg-white px-2.5 py-1 font-semibold text-[#0a7c86] hover:border-[#0a7c86]"
              >
                {label} ↗
              </a>
            ))}
          </div>
        ) : null}
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <Input
            id="info-import"
            value={link}
            disabled={importing}
            onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) =>
              e.key === "Enter" && link.trim() && void importLink()
            }
            className={`${inputClass} mt-0 flex-1`}
            placeholder="쿠팡 트래블 · 마이리얼트립 숙소 링크"
          />
          <Button
            type="button"
            disabled={importing || !link.trim()}
            onClick={() => void importLink()}
            className={`${btnPrimary} shrink-0`}
          >
            {importing ? (
              <Loader2 className="mr-1.5 h-4 w-4 animate-spin motion-reduce:animate-none" />
            ) : (
              <Link2 className="mr-1.5 h-4 w-4" />
            )}
            불러오기
          </Button>
        </div>
        <p className="mt-2 text-sm text-[#5c6170]">
          숙소명·지역·평점·가격과 사진을 가져와요. 쿠팡은 편의시설과 실제 후기
          사진까지 가져와요. 가격은 날짜마다 달라서 확인 후 고쳐 주세요.
        </p>
        <ErrorNote message={error} />
      </div>

      <div className="grid gap-x-5 gap-y-5 md:grid-cols-2">
        <div>
          <Label className={labelClass}>숙소·상품 이름</Label>
          <Input
            value={info.placeName}
            onChange={(e) => patch({ placeName: e.target.value })}
            className={inputClass}
            placeholder="예: 바다정원 풀빌라"
          />
        </div>
        <div>
          <Label className={labelClass}>지역</Label>
          <Input
            value={info.region}
            onChange={(e) => patch({ region: e.target.value })}
            className={inputClass}
            placeholder="예: 제주 서귀포"
          />
        </div>
        <div>
          <Label className={labelClass}>가격 문구 (선택)</Label>
          <Input
            value={info.priceText}
            onChange={(e) => patch({ priceText: e.target.value })}
            className={inputClass}
            placeholder="예: 1박 18만원대"
          />
        </div>
        <div>
          <Label className={labelClass}>예약 링크 (선택 · 제휴 링크)</Label>
          <Input
            value={info.bookingUrl}
            onChange={(e) => patch({ bookingUrl: e.target.value })}
            className={inputClass}
            placeholder="https://"
          />
        </div>
      </div>

      <div className="mt-6">
        <p className={labelClass} id="info-platform">
          예약 플랫폼
        </p>
        <div
          className="mt-2 flex flex-wrap gap-2"
          role="group"
          aria-labelledby="info-platform"
        >
          {TRAVEL_PLATFORMS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => patch({ platform: p.id })}
              aria-pressed={info.platform === p.id}
              className={chipClass(info.platform === p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-6">
        <Label className={labelClass}>이 숙소의 장점 (한 줄에 하나 · 따로 돈 내는 건 뒤에 (유료), 철마다 여는 건 (여름 운영))</Label>
        <Textarea
          value={info.highlights}
          onChange={(e) => patch({ highlights: e.target.value })}
          className={textareaClass}
          rows={4}
          placeholder={"예:\n전 객실 개별 온수풀\n조식 포함\n공항에서 20분"}
        />
      </div>

      <div className="mt-6">
        <Label className={labelClass}>레퍼런스 대본 (선택)</Label>
        <Textarea
          value={info.refScript ?? ""}
          onChange={(e) => patch({ refScript: e.target.value })}
          className={textareaClass}
          rows={3}
          placeholder="이 숙소로 조회수가 가장 높았던 릴스의 나레이션을 붙여 넣으세요. 그 릴스가 앞세운 소구점 순서대로, 문장은 새로 써요."
        />
      </div>

      <label className="mt-4 flex cursor-pointer items-center gap-2.5 text-sm text-[#2a2e38]">
        <input
          type="checkbox"
          checked={Boolean(info.visited)}
          onChange={(e) => patch({ visited: e.target.checked })}
          className="h-5 w-5 shrink-0 accent-[#0a7c86]"
        />
        직접 다녀온 숙소예요 (진짜 다녀왔을 때만 켜세요. 안 가 본 곳을 다녀온 것처럼 쓰면 광고 심의에 걸릴 수 있어요)
      </label>

      <label
        className={`mt-6 flex cursor-pointer items-start gap-3 ${panelClass} has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-[#0a7c86]/25`}
      >
        <input
          type="checkbox"
          checked={info.hideName}
          onChange={(e) => patch({ hideName: e.target.checked })}
          className="mt-0.5 h-5 w-5 shrink-0 accent-[#0a7c86]"
        />
        <span>
          <span className="block text-[15px] font-semibold text-[#0e1016]">
            영상에서 숙소명·지역 숨기기
          </span>
          <span className="mt-1 block text-sm leading-relaxed text-[#5c6170]">
            &quot;어딘지 궁금하면 댓글&quot; 방식으로 댓글·DM 문의를 늘릴 때
            켜세요. 대본·제목·해시태그에서 이름과 지역을 뺍니다.
          </span>
        </span>
      </label>

      <NextButton
        onClick={onNext}
        disabled={!ready}
        hint="숙소 이름이나 지역 중 하나는 적어 주세요."
      />
    </StepCard>
  );
}
