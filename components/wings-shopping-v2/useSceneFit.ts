'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, patchProject } from '@/lib/wings-shopping-v2/client';
import { fitLongScenes, shortBeats } from '@/lib/wings-shopping-v2/scene-fit';
import type { Project } from '@/lib/wings-shopping-v2/types';

const pickedKey = (projectId: string) => `wings-v2-picked-scenes:${projectId}`;

function pickedScenes(projectId: string): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(pickedKey(projectId)) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

/** 사람이 직접 장면을 고른 문장으로 적어 둔다 → 자동으로 바꾸지 않는다 */
export function markScenePicked(projectId: string, beatId?: string) {
  if (!beatId) return;
  try {
    localStorage.setItem(pickedKey(projectId), JSON.stringify([...pickedScenes(projectId).add(beatId)]));
  } catch { /* 저장 공간을 못 쓰면 표시 없이 진행 */ }
}

export type SceneFit = {
  running: boolean;
  /** 마지막으로 맞춘 결과 */
  message: string | null;
  /** 한 번 맞춰 봤는데도 남은 짧은 장면은 사람이 골라야 한다 */
  tried: boolean;
  run: () => Promise<void>;
};

/** 음성이 만들어지면 음성보다 짧은 장면을 어울리는 긴 장면으로 바꾼다 (자동 1회 + 버튼) */
export function useSceneFit(project: Project | null, setProject: (p: Project) => void): SceneFit {
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const busy = useRef(false);
  const id = project?.id;

  const run = useCallback(async () => {
    if (!id || busy.current) return;
    busy.current = true;
    setRunning(true);
    setMessage(null);
    try {
      const url = `/api/wings-shopping-v2/projects/${id}`;
      const before = await api<Project>(url);
      if (!shortBeats(before.script?.beats ?? [], before.clips).length) return;
      const { recs } = await api<{ recs: Record<string, { clipId: string }[]> }>(`${url}/clip-recs`);
      // 추천을 기다리는 동안 고친 내용을 덮지 않게 최신 대본으로 다시 계산한다
      const p = await api<Project>(url);
      const beats = p.script?.beats ?? [];
      const changes = fitLongScenes(beats, p.clips, recs, pickedScenes(id), { sameSource: p.mode === 'review' });
      const next = changes.size
        ? await patchProject(id, { beats: beats.map((b) => ({ id: b.id, text: b.text, clipId: changes.get(b.id) ?? b.clipId, role: b.role, item: b.item ?? '' })) })
        : p;
      setProject(next);
      setTried(true);
      if (changes.size) setMessage(`${changes.size}개 문장을 대본에 어울리면서 목소리보다 긴 장면으로 바꿨어요.`);
    } catch (e) {
      setMessage(`긴 장면을 찾지 못했어요: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      busy.current = false;
      setRunning(false);
    }
  }, [id, setProject]);

  const tts = project?.jobs.tts?.state;
  const seen = useRef<{ id?: string; tts?: string }>({});
  useEffect(() => {
    if (!id) return;
    const prev = seen.current;
    seen.current = { id, tts };
    if (prev.id === id && prev.tts !== 'done' && tts === 'done') void run();
  }, [id, tts, run]);

  return { running, message, tried, run };
}
