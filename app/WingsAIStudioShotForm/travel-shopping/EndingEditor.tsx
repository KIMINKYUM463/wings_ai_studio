"use client";

import { Button } from "@/components/ui/button";
import { travelEnding } from "@/lib/travel-shorts/render";
import type { TravelProject } from "@/lib/travel-shorts/types";
import { btnGhost, chipClass, inputClass, labelClass, type TravelStepProps } from "./travel-ui";

const PRESETS: Array<{ label: string; text: string | undefined }> = [
  { label: "스타일 기본", text: undefined },
  { label: "댓글로 받기", text: "댓글에 '??' 남겨주시면 숙소정보 보내드릴게요" },
  { label: "프로필 링크", text: "숙소 정보는 프로필 링크에서 확인하세요" },
  { label: "저장 유도", text: "저장해 두고 다음 여행 때 꺼내 보세요" },
  { label: "안 띄움", text: "" },
];

/** 마지막 장면에 뜨는 안내 문구를 고르거나 직접 씀 */
export function EndingEditor({ project, update }: Pick<TravelStepProps, "update"> & { project: TravelProject }) {
  const { ending } = project;
  const keyword = project.publish?.commentKeyword ?? "";
  const set = (next: string | undefined) => update((p) => ({ ...p, ending: next }));
  const shown = travelEnding(ending, keyword);
  const last = project.variants[project.selectedVariant]?.scenes.at(-1);
  const spoken = Boolean(shown && last?.line.includes(shown));
  return (
    <div>
      <p className={labelClass} id="ending-title">
        마무리 문구
      </p>
      <p className="mt-1 text-[15px] leading-relaxed text-[#5c6170]">마지막 장면 아래에 떠요. 아래에서 고른 뒤 마음대로 고쳐 쓰세요.</p>
      <div className="mt-2 flex flex-wrap gap-2" role="group" aria-labelledby="ending-title">
        {PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            aria-pressed={ending === p.text}
            className={chipClass(ending === p.text)}
            onClick={() => set(p.text)}
          >
            {p.label}
          </button>
        ))}
      </div>
      {ending ? (
        <>
          <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_140px]">
            <label className={labelClass}>
              문구 (?? 자리에 키워드가 들어가요)
              <input value={ending} maxLength={50} onChange={(e) => set(e.target.value)} className={`${inputClass} w-full border`} />
            </label>
            <label className={labelClass}>
              댓글 키워드
              <input
                value={keyword}
                maxLength={8}
                placeholder="링크"
                disabled={!project.publish}
                onChange={(e) =>
                  update((p) => (p.publish ? { ...p, publish: { ...p.publish, commentKeyword: e.target.value } } : p))
                }
                className={`${inputClass} w-full border`}
              />
            </label>
          </div>
          <p className="mt-2 text-[15px] font-semibold text-[#0e1016]">{shown}</p>
          {last ? (
            <Button
              type="button"
              variant="outline"
              className={`${btnGhost} mt-2`}
              disabled={spoken}
              onClick={() =>
                update((p) => ({
                  ...p,
                  variants: p.variants.map((v, i) =>
                    i === p.selectedVariant
                      ? { ...v, scenes: v.scenes.map((s) => (s === v.scenes.at(-1) ? { ...s, line: `${s.line.trim()}\n${shown}` } : s)) }
                      : v,
                  ),
                }))
              }
            >
              {spoken ? "마지막 대사에 들어가 있어요" : "마지막 대사로도 말하기"}
            </Button>
          ) : null}
          {spoken ? (
            <p className="mt-1.5 text-sm text-[#5c6170]">목소리를 다시 만들면 소리로도 나와요. 같은 말이 두 번 보이지 않게 아래 안내판은 빠져요.</p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
