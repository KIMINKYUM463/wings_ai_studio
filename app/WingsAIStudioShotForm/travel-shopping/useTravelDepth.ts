"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { TravelDepth } from "@/lib/travel-shorts/depth-camera";
import { readPhotoDepth } from "@/lib/travel-shorts/depth-read";
import type { TravelPhoto } from "@/lib/travel-shorts/types";

/**
 * 입체 카메라용 깊이를 사진마다 한 번씩 뒤에서 읽어 프로젝트에 저장.
 * 실패하면 그 사진은 평평하게 움직이고, retry 로 다시 할 수 있음
 */
export function useTravelDepth(photos: TravelPhoto[], on: boolean, save: (id: string, depth: TravelDepth) => void) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const latest = useRef({ photos, save });
  latest.current = { photos, save };
  const running = useRef<Promise<void> | null>(null);
  const done = useRef(new Map<string, TravelDepth>());
  const missing = photos.filter((p) => !p.depth && !p.video).map((p) => p.id).join(",");

  const run = useCallback(() => {
    running.current ??= (async () => {
      setBusy(true);
      setError("");
      try {
        for (;;) {
          const next = latest.current.photos.find((p) => !p.depth && !p.video && !done.current.has(p.id));
          if (!next) break;
          const depth = await readPhotoDepth(next.blob);
          done.current.set(next.id, depth);
          latest.current.save(next.id, depth);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "깊이를 읽지 못했어요");
      } finally {
        running.current = null;
        setBusy(false);
      }
    })();
    return running.current;
  }, []);

  useEffect(() => {
    if (on && missing) void run();
  }, [on, missing, run]);

  return {
    busy,
    error,
    ready: photos.filter((p) => p.depth).length,
    retry: () => void run(),
    /** 저장하기 전에: 읽던 것을 마저 끝내고 깊이가 채워진 사진을 돌려줌 */
    settle: async (list: TravelPhoto[]) => {
      if (on) await running.current;
      return list.map((p) => (p.depth ? p : { ...p, depth: done.current.get(p.id) }));
    },
  };
}
