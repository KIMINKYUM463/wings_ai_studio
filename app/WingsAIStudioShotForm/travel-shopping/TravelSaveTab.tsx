"use client";

import type { ReactNode } from "react";
import type { TravelPhoto } from "@/lib/travel-shorts/types";
import { downloadBlob } from "./travel-ui";

/** 여행쇼핑숏폼 「개별 저장」 탭: 영상·목소리·자막·썸네일·사진을 따로 내려받는다 */
export function TravelSaveTab({
  name,
  busy,
  exporting,
  cloud,
  audioBlob,
  photos,
  onCloud,
  onQuick,
  onThumbnail,
  onCarousel,
  srt,
  onError,
}: {
  name: string;
  /** 영상 저장이 진행 중이면 다른 영상 저장은 막는다 */
  busy: boolean;
  exporting: number | null;
  cloud: { label: string; ratio: number } | null;
  audioBlob: Blob | null;
  /** 영상에 쓰인 사진 (장면 순서) */
  photos: TravelPhoto[];
  onCloud: () => void;
  onQuick: () => void;
  onThumbnail: () => void;
  onCarousel: () => Promise<void>;
  srt: () => string;
  onError: (message: string) => void;
}) {
  const file = (suffix: string) => `${name || "travel"}_${suffix}`;
  const saveOriginals = async () => {
    try {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      photos.forEach((p, i) => {
        const n = String(i + 1).padStart(2, "0");
        zip.file(`${n}-사진.${extOf(p.blob, "jpg")}`, p.blob);
        if (p.video) zip.file(`${n}-영상.${extOf(p.video, "mp4")}`, p.video);
      });
      downloadBlob(await zip.generateAsync({ type: "blob" }), file(`원본_${photos.length}개.zip`));
    } catch (e) {
      onError(e instanceof Error ? e.message : "원본 저장 실패");
    }
  };
  const clips = photos.filter((p) => p.video).length;

  return (
    <section className="flex flex-col gap-6">
      <p className="text-sm text-[#5c6170]">필요한 것만 골라 내 컴퓨터에 저장하세요.</p>

      <Group title="영상">
        <Item
          title="고화질 영상 (MP4)"
          sub="올릴 영상은 이걸로 받으세요. 서버에서 만들어서 이 탭을 옮겨도 돼요."
          note={cloud ? `${cloud.label} ${Math.round(cloud.ratio * 100)}%` : undefined}
        >
          <Save label="고화질 영상 저장" disabled={busy} onClick={onCloud} />
        </Item>
        <Item
          title="빠른 저장"
          sub="이 컴퓨터에서 바로 녹화해요. 저장하는 동안 이 탭을 그대로 두세요."
          note={exporting !== null ? `저장 중 ${Math.round(exporting * 100)}%` : undefined}
        >
          <Save label="빠른 저장" disabled={busy} onClick={onQuick} />
        </Item>
      </Group>

      <Group title="목소리">
        <Item
          title="음성 (WAV)"
          sub="자막에 맞춘 나레이션 소리만 저장해요."
          note={audioBlob ? undefined : "5단계에서 목소리를 만들면 저장할 수 있어요."}
        >
          <Save
            label="음성 저장"
            disabled={!audioBlob}
            onClick={() => audioBlob && downloadBlob(audioBlob, file("음성.wav"))}
          />
        </Item>
      </Group>

      <Group title="자막">
        <Item title="자막 파일 (SRT)" sub="캡컷·프리미어 같은 편집 프로그램에서 불러올 수 있어요.">
          <Save
            label="자막 파일 저장"
            onClick={() => downloadBlob(new Blob(["\ufeff", srt()], { type: "application/x-subrip;charset=utf-8" }), file("자막.srt"))}
          />
        </Item>
      </Group>

      <Group title="썸네일·사진">
        <Item title="썸네일 (PNG)" sub="「썸네일」 탭에서 고른 표지를 1080×1920 이미지로 저장해요.">
          <Save label="썸네일 저장" onClick={onThumbnail} />
        </Item>
        <Item title="캐러셀 이미지 (ZIP)" sub="표지와 장면별 한 장씩, 자막이 들어간 이미지예요. 인스타 여러 장 게시물에 쓰세요.">
          <Save label="캐러셀 이미지 저장" onClick={() => void onCarousel()} />
        </Item>
        <Item
          title="원본 사진·영상 (ZIP)"
          sub={`영상에 쓴 사진 ${photos.length}장${clips ? `과 움직이는 영상 ${clips}개` : ""}를 자막 없이 그대로 저장해요.`}
        >
          <Save label="원본 사진·영상 저장" disabled={!photos.length} onClick={() => void saveOriginals()} />
        </Item>
      </Group>
    </section>
  );
}

function extOf(blob: Blob, fallback: string): string {
  const t = blob.type.split("/")[1]?.split(";")[0];
  return t === "jpeg" ? "jpg" : t === "quicktime" ? "mov" : t || fallback;
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="mb-2 text-[15px] font-bold text-[#0e1016]">{title}</h3>
      <div className="divide-y divide-[#e3e6ec] rounded-2xl border border-[#e3e6ec]">{children}</div>
    </div>
  );
}

function Item({ title, sub, note, children }: { title: string; sub: string; note?: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-4 px-4 py-3.5">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-[#0e1016]">{title}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-[#5c6170]">{sub}</p>
        {note ? <p className="mt-1 text-xs font-medium text-[#a86a00]">{note}</p> : null}
      </div>
      {children}
    </div>
  );
}

function Save({ label, disabled, onClick }: { label: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="h-9 shrink-0 rounded-xl border border-[#e3e6ec] bg-white px-4 text-sm font-semibold text-[#0a7c86] hover:border-[#0a7c86] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25 disabled:cursor-not-allowed disabled:opacity-40"
    >
      저장
    </button>
  );
}
