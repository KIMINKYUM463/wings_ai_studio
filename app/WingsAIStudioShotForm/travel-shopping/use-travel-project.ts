"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { saveTravelProject } from "@/lib/travel-shorts/store";
import type { TravelProject } from "@/lib/travel-shorts/types";

const AUTOSAVE_MS = 600;

/** 열어 둔 프로젝트와 자동 저장 (정식판·라이트판 공용) */
export function useTravelProject() {
  const [project, setProject] = useState<TravelProject | null>(null);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "error">(
    "saved",
  );
  const dirtyRef = useRef(false);

  /** 변경 후 잠깐 기다렸다가 저장 (타이핑마다 저장하지 않도록) */
  useEffect(() => {
    if (!project || !dirtyRef.current) return;
    setSaveState("saving");
    const timer = window.setTimeout(() => {
      saveTravelProject(project)
        .then(() => {
          dirtyRef.current = false;
          setSaveState("saved");
        })
        .catch(() => setSaveState("error"));
    }, AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
  }, [project]);

  const update = useCallback((fn: (prev: TravelProject) => TravelProject) => {
    dirtyRef.current = true;
    setProject((prev) =>
      prev ? { ...fn(prev), updatedAt: Date.now() } : prev,
    );
  }, []);

  return { project, setProject, saveState, dirtyRef, update };
}
