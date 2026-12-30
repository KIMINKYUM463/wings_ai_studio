"use client";

/** 숙소 사진은 참고로만 쓰고 화면을 AI 로 새로 그리기: Replicate(유료·자동) 또는 Flow(무료·직접). 원본과 같으면 바로 장면에 쓰임 */

import { useEffect, useState } from "react";
import { Copy, Download, ExternalLink, Loader2, Maximize2, Sparkles, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { REDRAW_MODELS, REDRAW_QUALITIES, canUpgrade, mustRedraw, redrawWon, undoRedraw, withRedraw, type RedrawQuality } from "@/lib/travel-shorts/redraw";
import { pictureOf, type TravelPhoto } from "@/lib/travel-shorts/types";
import { ErrorNote, btnGhost, btnInk, btnPrimary, panelClass, useBlobUrl } from "./travel-ui";
import { FLOW_URL, flowKind, type TravelRedraw } from "./use-travel-redraw";
import type { SharpPhotos } from "./use-sharp-photos";

export type Size = [number, number];

/** 사진마다 가로·세로 (파일이 바뀐 것만 다시 잼) */
export function usePhotoSizes(photos: TravelPhoto[]): Map<Blob, Size> {
  const [sizes, setSizes] = useState(new Map<Blob, Size>());
  useEffect(() => {
    let gone = false;
    const missing = photos.map(pictureOf).concat(photos.map((p) => p.blob)).filter((b, i, all) => !sizes.has(b) && all.indexOf(b) === i);
    if (!missing.length) return;
    void Promise.all(
      missing.map(async (b): Promise<[Blob, Size]> => {
        const bmp = await createImageBitmap(b).catch(() => null);
        const size: Size = [bmp?.width ?? 0, bmp?.height ?? 0];
        bmp?.close();
        return [b, size];
      }),
    ).then((found) => !gone && setSizes((now) => new Map([...now, ...found])));
    return () => {
      gone = true;
    };
  }, [photos, sizes]);
  return sizes;
}

function Picture({ blob, label, size }: { blob: Blob; label: string; size?: Size }) {
  const url = useBlobUrl(blob);
  return (
    <figure className="min-w-0 max-w-[180px] flex-1">
      <div className="flex aspect-[9/16] items-center justify-center overflow-hidden rounded-xl bg-[#0e1016]">
        {url ? <img src={url} alt={label} className="h-full w-full object-contain" /> : null}
      </div>
      <figcaption className="mt-1.5 text-center text-[13px] text-[#5c6170]">
        {label}
        {size?.[0] ? ` · ${size[0]}×${size[1]}` : ""}
      </figcaption>
    </figure>
  );
}

/** Flow 에서 직접 만들 때 쓰는 지시문. 확장 프로그램 없이 복사해서 붙여 넣음 */
function FlowGuide({ photo, index, name, redraw }: { photo: TravelPhoto; index: number; name: string; redraw: TravelRedraw }) {
  const [copied, setCopied] = useState("");
  const video = flowKind(photo) === "video";
  const prompt = redraw.flowPrompt(photo);
  const copy = () =>
    navigator.clipboard.writeText(prompt).then(
      () => setCopied("복사했어요"),
      () => setCopied("복사하지 못했어요. 아래 글을 직접 골라 복사해 주세요."),
    );
  return (
    <details className="rounded-xl border border-[#e3e6ec] bg-[#f9fafc] px-3 py-2.5">
      <summary className="cursor-pointer text-[14px] font-bold text-[#0e1016] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25">
        Flow에서 {video ? "영상 만들기" : "그리기"}
      </summary>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-[13px] leading-relaxed text-[#5c6170]">
        <li>
          아래에서 「{video ? "새 그림 저장" : "참고 사진 저장"}」과 「프롬프트 복사」를 누르고 Flow를 열어요
        </li>
        <li>
          Flow 아래쪽 입력 칸의 <b>+</b> → <b>미디어 업로드</b>로 저장한 사진을 올리고 <b>프롬프트에 추가</b>를 눌러요
        </li>
        <li>
          입력 칸에 복사한 글을 붙여 넣고(Ctrl+V) <b>→</b> 를 눌러요. 만들지 묻는 창이 나오면 내용을 보고 승인해요
        </li>
        <li>완성된 {video ? "영상을" : "그림을"} 내려받아 이 사진의 「결과 올리기」로 넣어요</li>
      </ol>
      <textarea
        readOnly
        rows={5}
        value={prompt}
        aria-label={`${name} Flow 프롬프트`}
        onFocus={(e) => e.target.select()}
        className="mt-2 w-full resize-y rounded-lg border border-[#e3e6ec] bg-white p-2.5 text-[13px] leading-relaxed text-[#0e1016] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25"
      />
      <div className="mt-2 flex flex-wrap gap-2">
        <Button type="button" className={btnInk} aria-label={`${name} 프롬프트 복사`} onClick={() => void copy()}>
          <Copy className="mr-1.5 h-4 w-4" aria-hidden />
          프롬프트 복사
        </Button>
        <Button type="button" variant="outline" className={btnGhost} aria-label={`${name} ${video ? "새 그림" : "참고 사진"} 저장`} onClick={() => void redraw.savePicture(photo, index)}>
          <Download className="mr-1.5 h-4 w-4" aria-hidden />
          {video ? "새 그림 저장" : "참고 사진 저장"}
        </Button>
        <a href={FLOW_URL} target="_blank" rel="noopener noreferrer" className={`${btnGhost} inline-flex items-center`}>
          <ExternalLink className="mr-1.5 h-4 w-4" aria-hidden />
          Flow 열기
        </a>
      </div>
      <p role="status" className="mt-1.5 text-[13px] font-semibold text-[#0a7c86] empty:hidden">
        {copied}
      </p>
    </details>
  );
}

/** Flow 를 처음 쓰는 사람용. 버튼 이름은 2026-12-30 에 실제 화면에서 확인 */
function FlowFirstTime() {
  return (
    <details className="mt-4 rounded-xl border border-[#e3e6ec] bg-white px-4 py-3">
      <summary className="cursor-pointer text-[15px] font-bold text-[#0e1016] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25">
        Flow를 처음 쓰세요? 세로 화면 설정부터 해 주세요 (한 번만)
      </summary>
      <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-[14px] leading-relaxed text-[#5c6170]">
        <li>
          <a href={FLOW_URL} target="_blank" rel="noopener noreferrer" className="font-bold text-[#0a7c86] underline underline-offset-4">
            Flow
          </a>
          에 구글 계정으로 로그인하고 <b>새 프로젝트</b>를 눌러요
        </li>
        <li>
          아래쪽 입력 칸 오른쪽의 <b>표준 ⚙</b> 를 눌러요
        </li>
        <li>
          <b>이미지 기본값</b>에서 가로세로 비율 <b>9:16</b>, 출력 수 <b>x1</b>, 해상도 <b>2K</b>를 골라요. 처음에는 가로(16:9)로 되어 있어요
        </li>
        <li>
          <b>동영상 기본값</b>에서도 비율을 <b>9:16</b>으로 바꿔요
        </li>
      </ol>
      <p className="mt-2 text-[13px] leading-relaxed text-[#5c6170]">그다음은 사진마다 있는 「Flow에서 그리기」 순서대로 하면 돼요. Flow에서 쓰는 크레딧은 내 구글 요금제에 따라 달라요.</p>
    </details>
  );
}

export function TravelRedrawPanel({
  photos,
  sizes,
  redraw,
  sharp,
  quality,
  onQuality,
  clipping,
  onPatch,
}: {
  photos: TravelPhoto[];
  sizes: Map<Blob, Size>;
  redraw: TravelRedraw;
  /** 새 그림을 고화질로 키우기 */
  sharp?: SharpPhotos;
  quality: RedrawQuality;
  onQuality: (quality: RedrawQuality) => void;
  /** AI 영상으로 만드는 중인 사진 id */
  clipping: string[];
  onPatch: (id: string, patch: Partial<TravelPhoto>) => void;
}) {
  const [all, setAll] = useState(false);
  const won = (n: number) => `약 ${redrawWon(n, quality)}원`;
  const stills = photos.filter((p) => !p.video && (!clipping.includes(p.id) || redraw.working.includes(p.id)));
  const isRaw = (p: TravelPhoto) => {
    const [w, h] = sizes.get(p.blob) ?? [0, 0];
    return w > 0 && mustRedraw(p, w, h);
  };
  const raw = stills.filter(isRaw);
  const todo = raw.filter((p) => !p.heldRedraw && !redraw.working.includes(p.id));
  const shown = stills.filter((p) => all || isRaw(p) || p.original || p.heldRedraw || redraw.working.includes(p.id));
  const hidden = stills.length - shown.length;
  /** 새로 그렸는데 화면보다 작은 그림 */
  const isSmall = (p: TravelPhoto) => Boolean(sharp && p.original && !p.heldRedraw && !p.sharp?.size && canUpgrade(...(sizes.get(p.blob) ?? [0, 0])));
  const small = stills.filter((p) => isSmall(p) && !sharp?.upgrading.includes(p.blob) && !redraw.working.includes(p.id));

  return (
    <section aria-labelledby="ai-redraw" className={`mt-6 ${panelClass}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 max-w-2xl">
          <h3 id="ai-redraw" className="text-[16px] font-bold text-[#0e1016]">
            AI로 새로 그리기
          </h3>
          <p className="mt-1 text-[14px] leading-relaxed text-[#5c6170]">
            쿠팡 사진은 참고로만 쓰고, 세로 고화질 화면을 새로 그려서 장면에 넣어요. 원본에 없는 것이 보이면 쓰지 않고 따로 빼 둬요.
            {raw.length ? ` 아직 그리지 않은 사진이 ${raw.length}장 있어요.` : ""} 자동은 내 Replicate 계정에서 결제되고, Flow에서는 프롬프트를 복사해 직접 만들 수 있어요.
          </p>
          <p className="mt-1 text-[13px] leading-relaxed text-[#5c6170]">
            자동으로 그리는 중에 창을 닫았다면 1시간 안에 이 프로젝트를 다시 열어 주세요. 완성된 그림은 1시간만 보관돼요.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {small.length > 1 ? (
            <Button type="button" variant="outline" className={btnGhost} onClick={() => void sharp?.upgrade(small)}>
              <Maximize2 className="mr-2 h-4 w-4" aria-hidden />
              새 그림 {small.length}장 고화질로 (무료)
            </Button>
          ) : null}
          {todo.length ? (
            <Button type="button" className={btnInk} onClick={() => void redraw.auto(todo)}>
              <Sparkles className="mr-2 h-4 w-4" aria-hidden />
              {todo.length}장 모두 자동으로 ({won(todo.length)})
            </Button>
          ) : null}
        </div>
      </div>

      <div role="radiogroup" aria-label="그림 방식" className="mt-4 grid gap-2 sm:grid-cols-3">
        {REDRAW_QUALITIES.map((q) => (
          <label
            key={q}
            className={`flex cursor-pointer flex-col rounded-xl border p-3 has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-[#0a7c86]/40 ${
              quality === q ? "border-[#0a7c86] bg-[#eef7f8] ring-1 ring-[#0a7c86]" : "border-[#e3e6ec] bg-white hover:border-[#0a7c86]"
            }`}
          >
            <span className="flex items-center gap-2 text-[15px] font-bold text-[#0e1016]">
              <input type="radio" name="redraw-quality" checked={quality === q} onChange={() => onQuality(q)} className="h-4 w-4 accent-[#0a7c86] focus-visible:outline-none" />
              {REDRAW_MODELS[q].name}
              <span className="ml-auto text-[12px] font-medium tabular-nums text-[#5c6170]">1장 약 {redrawWon(1, q)}원</span>
            </span>
            <span className="mt-1 text-[13px] leading-snug text-[#5c6170]">{REDRAW_MODELS[q].good}</span>
          </label>
        ))}
      </div>

      <FlowFirstTime />

      {shown.length ? (
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((p) => {
            const index = photos.indexOf(p);
            const name = `${index + 1}번 사진`;
            const drawn = Boolean(p.original || p.heldRedraw);
            const upgrading = Boolean(sharp?.upgrading.includes(p.blob));
            return (
              <li key={p.id} className="flex flex-col gap-3 rounded-2xl border border-[#e3e6ec] bg-white p-4">
                <p className="truncate text-[14px] font-bold text-[#0e1016]">
                  {name}
                  {p.note ? <span className="font-normal text-[#5c6170]"> · {p.note}</span> : null}
                </p>
                <div className="flex gap-3">
                  <Picture
                    blob={p.original?.blob ?? p.blob}
                    label="원본"
                    size={p.original ? undefined : sizes.get(p.blob)}
                  />
                  {p.heldRedraw ? <Picture blob={p.heldRedraw} label="빼 둔 그림" /> : p.original ? <Picture blob={pictureOf(p)} label={p.sharp?.size ? "고화질" : "새 그림"} size={sizes.get(pictureOf(p))} /> : null}
                </div>
                {p.heldRedraw ? (
                  <p className="rounded-xl bg-[#fff3d6] px-3 py-2 text-[13px] leading-relaxed text-[#6b4700]">
                    <b className="block">새 그림을 쓰지 않았어요</b>
                    {p.redrawNote}
                  </p>
                ) : null}
                {upgrading ? (
                  <p role="status" className="flex items-center gap-2 text-[14px] font-bold text-[#0a7c86]">
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />
                    고화질로 키우는 중이에요. 컴퓨터에 따라 몇 분 걸릴 수 있어요.
                  </p>
                ) : isSmall(p) && !redraw.working.includes(p.id) ? (
                  <Button type="button" variant="outline" className={btnGhost} aria-label={`${name} 고화질로 키우기`} onClick={() => void sharp?.upgrade([p])}>
                    <Maximize2 className="mr-1.5 h-4 w-4" aria-hidden />
                    고화질로 키우기 (무료)
                  </Button>
                ) : p.original && p.sharp?.size && !p.heldRedraw ? (
                  <button
                    type="button"
                    aria-label={`${name} 키우기 전 그림으로`}
                    className="self-start text-sm font-semibold text-[#5c6170] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25"
                    onClick={() => onPatch(p.id, { sharp: new Blob() })}
                  >
                    키우기 전 그림으로
                  </button>
                ) : null}
                {redraw.working.includes(p.id) ? null : <FlowGuide photo={p} index={index} name={name} redraw={redraw} />}
                {redraw.working.includes(p.id) ? (
                  <p role="status" className="flex items-center gap-2 text-[14px] font-bold text-[#0a7c86]">
                    <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />
                    새로 그리는 중이에요
                  </p>
                ) : (
                  <div className="mt-auto flex flex-wrap gap-2">
                    <Button
                      type="button"
                      className={btnPrimary}
                      aria-label={`${name} ${drawn ? "새로 만들기" : "자동으로 그리기"}`}
                      onClick={() => void redraw.auto([p])}
                    >
                      <Sparkles className="mr-1.5 h-4 w-4" aria-hidden />
                      {drawn ? "새로 만들기" : "자동으로 그리기"} ({won(1)})
                    </Button>
                    <label
                      className={`${btnGhost} inline-flex cursor-pointer items-center has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-[#0a7c86]/25`}
                    >
                      <Upload className="mr-1.5 h-4 w-4" aria-hidden />
                      결과 올리기
                      <input
                        type="file"
                        accept="image/*,video/mp4,video/quicktime,video/webm"
                        aria-label={`${name} 결과 올리기`}
                        className="sr-only"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          if (file) void redraw.receive(p.id, file);
                        }}
                      />
                    </label>
                    {p.heldRedraw ? (
                      <Button type="button" variant="outline" className={btnGhost} aria-label={`${name} 빼 둔 그림 그래도 쓰기`} onClick={() => onPatch(p.id, withRedraw(p, p.heldRedraw!))}>
                        그래도 쓰기
                      </Button>
                    ) : null}
                    {p.original ? (
                      <button
                        type="button"
                        className="h-11 px-2 text-sm font-semibold text-[#5c6170] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25"
                        onClick={() => onPatch(p.id, undoRedraw(p))}
                      >
                        원래 사진으로
                      </button>
                    ) : null}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}

      {hidden > 0 || all ? (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className="mt-4 text-sm font-semibold text-[#0a7c86] underline-offset-4 hover:underline"
        >
          {all ? "그릴 사진만 보기" : `다른 사진 ${hidden}장도 보기`}
        </button>
      ) : null}
      <ErrorNote message={redraw.error || sharp?.upgradeError || ""} />
    </section>
  );
}
