"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { TravelPhoto } from "@/lib/travel-shorts/types";

/**
 * 사진마다 한 번씩 뒤에서 읽어 프로젝트에 저장 (입체 카메라의 깊이, 물결의 물 자리, 선명하게 한 그림).
 * 실패하면 그 사진은 그 효과 없이 움직이고, retry 로 다시 할 수 있음
 */
export function usePhotoMaps<K extends "depth" | "water" | "sharp">(
  key: K,
  photos: TravelPhoto[],
  on: boolean,
  read: (photo: TravelPhoto) => Promise<NonNullable<TravelPhoto[K]>>,
  save: (id: string, map: NonNullable<TravelPhoto[K]>) => void,
  /** 읽을 사진인지 */
  wanted: (photo: TravelPhoto) => boolean = () => true
) {
  const needs = (p: TravelPhoto) => !p[key] && !p.video && wanted(p);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const latest = useRef({ photos, save, needs, read });
  latest.current = { photos, save, needs, read };
  const running = useRef<Promise<void> | null>(null);
  const done = useRef(new Map<string, NonNullable<TravelPhoto[K]>>());
  const missing = photos.filter(needs).map((p) => p.id).join(",");

  const run = useCallback(() => {
    running.current ??= (async () => {
      setBusy(true);
      setError("");
      try {
        for (;;) {
          const next = latest.current.photos.find((p) => latest.current.needs(p) && !done.current.has(p.id));
          if (!next) break;
          const map = await latest.current.read(next);
          done.current.set(next.id, map);
          latest.current.save(next.id, map);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "사진을 읽지 못했어요");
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
    /** 앞으로 읽을 것까지 포함한 장수 */
    left: photos.filter(needs).length,
    busy,
    error,
    ready: photos.filter((p) => p[key]).length,
    retry: () => void run(),
    /** 저장하기 전에: 읽던 것을 마저 끝내고 지도가 채워진 사진을 돌려줌 */
    settle: async (list: TravelPhoto[]) => {
      if (on) await running.current;
      return list.map((p) => (p[key] ? p : { ...p, [key]: done.current.get(p.id) }));
    },
  };
}
