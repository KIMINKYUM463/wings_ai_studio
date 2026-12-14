"use client";

/** "이 숙소로"를 누른 뒤의 화면: 3D 아이콘에서 실제로 받은 사진이 한 장씩 날아와 자리를 잡음 */

import { useEffect, useState } from "react";
import type { StayConcept } from "@/lib/travel-shorts/stay-map";
import type { TravelPhoto } from "@/lib/travel-shorts/types";
import { usePhotoUrls } from "./travel-ui";

const CSS = `
@keyframes sp-fly {
  0% { opacity: 0; transform: translate(var(--x), var(--y)) scale(.15) rotate(-24deg) }
  35% { opacity: 1 }
  80% { transform: translate(0, 0) scale(1.06) rotate(1deg) }
  100% { opacity: 1; transform: none }
}
@keyframes sp-bob { 0%, 100% { transform: translateY(0) rotate(-2deg) } 50% { transform: translateY(-12px) rotate(2deg) } }
@keyframes sp-ring { from { transform: scale(.55); opacity: .55 } to { transform: scale(1.35); opacity: 0 } }
@keyframes sp-slot { 0%, 100% { opacity: .35 } 50% { opacity: .8 } }
@media (prefers-reduced-motion: reduce) { .sp-move { animation: none !important; transition: none !important } }
`;

export function StayPullScene({
  concept,
  photos,
  total,
}: {
  concept: StayConcept;
  /** 지금까지 내려받은 사진 */
  photos: TravelPhoto[];
  /** 내려받을 사진 수 (아직 모르면 0) */
  total: number;
}) {
  const urls = usePhotoUrls(photos);
  const [icon, setIcon] = useState("");
  const slots = total || 8;
  const cols = slots > 24 ? 8 : slots > 8 ? 6 : 4;
  const rows = Math.ceil(slots / cols);

  useEffect(() => {
    let gone = false;
    import("./stay-icons-3d").then((m) => !gone && setIcon(m.stayIconImages()[concept])).catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [concept]);

  return (
    <div
      aria-hidden
      className="relative mt-4 overflow-hidden rounded-[20px] bg-[radial-gradient(90%_120%_at_12%_50%,#14848c_0%,#0a4652_45%,#06262f_100%)] p-4 sm:p-6"
    >
      <style>{CSS}</style>
      <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2.6fr)] sm:gap-6">
        <div className="relative mx-auto grid h-28 w-28 place-items-center sm:h-48 sm:w-48">
          {[0, 0.9, 1.8].map((delay) => (
            <span
              key={delay}
              className="sp-move absolute inset-0 rounded-full border border-[#9fe9e4]/60"
              style={{ animation: `sp-ring 2.7s ease-out ${delay}s infinite both` }}
            />
          ))}
          {icon ? (
            <img src={icon} alt="" className="sp-move relative h-full w-full" style={{ animation: "sp-bob 2.6s ease-in-out infinite" }} />
          ) : null}
        </div>

        <div className="relative" style={{ aspectRatio: `${cols * 16} / ${rows * 10.6}` }}>
          {Array.from({ length: slots }, (_, i) => {
            const col = i % cols;
            const row = Math.floor(i / cols);
            const photo = photos[i];
            return (
              <div
                key={i}
                className="absolute p-1"
                style={{ width: `${100 / cols}%`, height: `${100 / rows}%`, left: `${(col * 100) / cols}%`, top: `${(row * 100) / rows}%` }}
              >
                {photo ? (
                  <img
                    src={urls.get(photo.id)}
                    alt=""
                    className="sp-move h-full w-full rounded-lg bg-white/10 object-cover shadow-[0_14px_28px_-12px_rgba(0,0,0,0.8)] ring-2 ring-white/85 sm:rounded-xl"
                    style={{
                      ["--x" as string]: `${-(col * 100 + 130)}%`,
                      ["--y" as string]: `${((rows - 1) / 2 - row) * 100}%`,
                      animation: `sp-fly .9s cubic-bezier(.2,.8,.3,1) ${(i % 6) * 90}ms both`,
                    }}
                  />
                ) : (
                  <span
                    className="sp-move block h-full w-full rounded-lg border-2 border-dashed border-white/35 sm:rounded-xl"
                    style={{ animation: `sp-slot 1.5s ease-in-out ${i * 120}ms infinite` }}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
