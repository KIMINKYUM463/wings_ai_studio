"use client";

import { ExternalLink } from "lucide-react";

const key =
  "rounded-md border border-[#c9ced8] bg-white px-1.5 py-0.5 text-[13px] font-bold text-[#0e1016]";

/** 쿠팡이 서버 접속을 막았을 때: 사용자가 연 숙소 페이지의 소스를 붙여넣어 가져옴 */
export function CoupangPaste({
  url,
  onHtml,
}: {
  url: string;
  onHtml: (html: string) => void;
}) {
  return (
    <div
      role="alert"
      className="mt-4 rounded-2xl border border-[#dfe3ea] bg-white p-5 text-left text-[15px] leading-relaxed text-[#2a2e38]"
    >
      <p className="text-[17px] font-bold text-[#0e1016]">
        쿠팡이 자동 접속을 막았어요. 복사해서 붙여넣으면 가져올 수 있어요
      </p>
      <ol className="mt-3 list-decimal space-y-2.5 pl-5">
        <li>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              // 붙여넣을 화면이 그대로 남게 따로 창을 띄움. 팝업이 막혀 있으면 보통 링크처럼 새 탭으로
              const win = window.open("", "_blank", "popup,width=1280,height=900");
              if (!win) return;
              e.preventDefault();
              win.opener = null;
              win.location.href = url;
            }}
            className="inline-flex items-center gap-1 font-bold text-[#0a7c86] underline underline-offset-4"
          >
            숙소 페이지 열기
            <ExternalLink className="h-4 w-4" aria-hidden />
          </a>
        </li>
        <li>
          열린 페이지에서 <kbd className={key}>Ctrl + U</kbd> 를 누르면 글자로 된
          새 창이 열려요. 거기서 <kbd className={key}>Ctrl + A</kbd>,{" "}
          <kbd className={key}>Ctrl + C</kbd> 를 차례로 누르세요.
        </li>
        <li>
          <label htmlFor="coupang-paste">
            여기로 돌아와 아래 칸을 누르고 <kbd className={key}>Ctrl + V</kbd> 를
            누르세요. 바로 가져오기 시작해요.
          </label>
          <textarea
            id="coupang-paste"
            rows={2}
            value=""
            onChange={() => {}}
            onPaste={(e) => {
              e.preventDefault();
              const html = e.clipboardData.getData("text/plain");
              if (html.trim()) onHtml(html);
            }}
            placeholder="여기에 붙여넣기"
            className="mt-2 block w-full resize-none rounded-xl border border-[#c9ced8] bg-white px-4 py-3 text-[16px] text-[#0e1016] placeholder:text-[#5c6170] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0a7c86]/25"
          />
        </li>
      </ol>
      <p className="mt-3 text-[14px] text-[#5c6170]">
        휴대폰에서는 이 방법을 쓸 수 없어요. 사진을 직접 올려 만들거나 PC에서
        가져와 주세요.
      </p>
    </div>
  );
}
