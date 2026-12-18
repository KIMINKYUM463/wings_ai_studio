# 쇼핑숏폼 v2 타임라인 편집 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** 장면 사이 깜빡임을 없애고, 문장별 구간 조정·컷 자르기·자막 직접 지우기(받기→Vmake→올리기)를 넣는다.
**Architecture:** 화면 배치 규칙은 `beat-plan.ts` 한 곳(미리보기·개별 저장·서버 렌더 공용). 데이터는 `Beat.clipOffset`, PATCH `clipTrim`/`clipSplit`/`beatOffset`, `mosaicMode: 'none'|'manual'`, 새 라우트 `clean-upload`.
**Tech Stack:** Next.js 14 route handlers, ffmpeg, React, node:test.
**Spec:** `docs/superpowers/specs/2026-12-19-wings-v2-timeline-edit-design.md`

## Global Constraints
- 사용자 문구 한국어 해요체. 기존 기능 삭제 금지.
- Vmake 프로젝트의 cleanKey 버전 문자열(`per-beat-2`, `per-beat-2-fill`)은 바꾸지 않는다(재과금 방지).
- 테스트: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test --experimental-strip-types tests/quality-gates/<file>.test.ts`

## Review Focus
- 장면이 목소리보다 짧고 다른 장면도 없을 때 → 멈추지 않고 길이를 정확히 채운다(합계 = durations[i]).
- clipOffset 이 장면 길이보다 크거나 음수 → 장면 안쪽으로 당겨진다.
- 나누기 위치가 장면 끝 0.5초 이내 → 거절(400, 한국어).
- 올린 영상 길이가 1초 넘게 다름 / 영상 아님 → 거절, 기존 clean 유지.
- 장면이 바뀐 뒤 렌더 → 올린 영상은 버리고 새로 만든다(cleanKey 불일치).

---

### Task 1: 장면 범위 안에서만 채우기 (beat-plan.ts)
**Files:** Modify `lib/wings-shopping-v2/beat-plan.ts`, Test `tests/quality-gates/wings-beat-plan.test.ts`
**Interfaces:** `planBeatParts(beats: { clipId: string|null; clipOffset?: number }[], clips, durations, footageOf): BeatPart[]` (signature compatible). Export `CUT_INSET = 0.05`.
- [ ] 테스트 추가: ① 장면 3–5, 원본 0–20, 문장 2.5 → 한 조각 3.05–5.55 아님; 조각이 [3.05, 4.95] 안 → 장면 2초 < 2.5 이므로 다른 단계로. (구체: 장면 a 3–6, 문장 2.5 → start 3.05, end 5.55) ② 원본에 장면 a(0–2)·b(2–6)만, 문장0=a 2.5초, 문장1=b 2초 → 문장0 조각이 a 범위를 넘지 않고 b 가 일찍 시작 ③ clipOffset 1 → start = c.start+1 ④ clipOffset 99 → 장면 안쪽 끝으로 당김 ⑤ 기존 "원본 끝에 걸리면 앞으로 당긴다" 는 다른 장면이 없을 때만(이어 쓰기 단계) 유지.
- [ ] 구현: strict 구간 = [c.start+inset, c.end−inset] (inset: c.start>0 이면 0.05, c.end<f.end−TAIL 이면 0.05). 순서: 자기 장면 → 다음 장면 일찍(그 장면 범위 안) → 앞 장면 이어(그 장면 범위 안) → 다른 장면 끼우기 → 예전 이어 쓰기(spill) → 되풀이.
- [ ] 테스트 통과, 감사 스크립트로 0.6초 미만 스침 0 확인, 커밋.

### Task 2: 전환 효과를 실제 컷에
**Files:** Modify `lib/wings-shopping-v2/motion/ass.ts`, `lib/wings-shopping-v2/templates/ass.ts`, `lib/wings-shopping-v2/pipeline.ts`, `components/wings-shopping-v2/ExportEditor.tsx`
**Interfaces:** `motionExtras(beats, seed = 0, cuts?: number[])` — cuts 가 있으면 transitions = cuts(>0.3)에. `extraMotionLines(beats, seed, video, cuts?)`.
- [ ] 테스트(`tests/quality-gates/wings-motion-cuts.test.ts`): cuts=[2.4] 이면 transitions 의 t 가 [2.4] 하나.
- [ ] 렌더·템플릿 ASS·미리보기에 switchTimes 전달. 커밋.

### Task 3: 데이터·서버 (offset, trim, split, mode)
**Files:** `lib/wings-shopping-v2/types.ts`, `app/api/wings-shopping-v2/projects/[id]/route.ts`, `lib/wings-shopping-v2/clip-edit.ts`(new), `pipeline.ts`(cleanKey, mosaicModeOf, 'none'/'manual'), `render/route.ts`, `studio-bridge.ts`, `auto-edit-export.ts`.
**Interfaces:** `trimClip(clips, clipId, start, end, srcDur): Clip[] | string`(오류면 한국어 문자열), `splitClip(clips, clipId, at, newId): Clip[] | string`, `MIN_CLIP_LEN = 0.5`. PATCH: `clipTrim {clipId,start,end}`, `clipSplit {clipId,at}`, `beatOffset {beatId, offset}`. `Beat.clipOffset?: number`. cleanKey 의 beatClips 에 offset 포함.
- [ ] 테스트(`tests/quality-gates/wings-clip-edit.test.ts`): trim 범위 밖·0.5초 미만 거절, split 결과 두 장면 길이 합 = 원래, 새 id, textBoxes 복사.
- [ ] 구현, beats PATCH 가 clipOffset 유지(장면을 바꾸면 0). 커밋.

### Task 4: 직접 지우기 올리기 라우트
**Files:** Create `app/api/wings-shopping-v2/projects/[id]/clean-upload/route.ts`; `pipeline.ts` 에 `replaceCleanVideo(id, file)`.
- [ ] clean 이 지금 프로젝트와 맞을 때만, 길이 차 ≤1초, ffmpeg 로 원래 크기·fps·길이(-t, tpad clone)로 맞춰 `clean/video.mp4` 교체, 원본은 `clean/original.mp4`, `clean.uploadedAt`. 커밋.

### Task 5: 화면
**Files:** `SourcesStep.tsx`(모드 2개 추가, ClipCard 「자르기」), `ClipTrimModal.tsx`(new), `ExportEditor.tsx`(머리에 모드 선택, manual 패널: 받기·올리기, 타임라인 「구간 조정」), `client.ts`(업로드 helper).
- [ ] 로컬에서 직접 눌러 확인, 커밋.

### Task 6: 검증
- [ ] tsc, 전체 quality-gates, 실제 프로젝트 3개 렌더(none 모드, 유료 API 없음) → 컷 경계 프레임 검사·contact sheet·소리 측정. 검수 에이전트 1회.
