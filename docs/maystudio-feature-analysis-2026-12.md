# maystudio 기능 분석과 우리 여행 숏폼 비교 (2026-12-13)

- 대상: `C:/Users/a/Downloads/maystudio/maystudio`. 로컬 체크아웃은 건드리지 않고 `origin/main`(커밋 197개, 2026-11-03~12-12)을 `git show`로만 읽었다. 웹사이트판은 `origin/web-on-main` 브랜치에만 있다(main보다 커밋 50개 앞섬).
- 비교 대상: 우리 `app/WingsAIStudioShotForm/travel-shopping/*`, `lib/travel-shorts/*`, `app/api/shotform/travel-shorts/route.ts`.
- 경로 표기: maystudio 파일은 `ms:` 접두어, 우리 파일은 접두어 없이 적는다. 코드에서 확인하지 못한 내용은 **(추정)**이라고 적었다.

---

## 1. 개요

### 1.1 maystudio란
「MayAIStudio · 여행•숙소 쇼핑숏폼 팩토리」(ms:README.md). 쿠팡 트래블이나 여기어때 숙소 링크를 넣으면 인스타 릴스용 결과물을 만든다. 결과물은 MP4(1080×1920, 30fps), 커버 JPG, 4:5 캐러셀, 캡션, 해시태그, 고정 댓글, DM 문구다. 메이 강사님 수업용 도구다. 코드 주석 곳곳에 「메이 12/10 …」 같은 요구사항 기록이 남아 있다. 커밋은 12/10~12/12 사흘에 166개가 몰려 있다.

### 1.2 수강생이 보는 흐름 (ms:src/components/editor/Editor.tsx `STEPS`)
1. **첫 화면** (ms:src/components/dashboard/Dashboard.tsx): 휴대폰 안에서 최신 완성 릴스가 재생된다. 아래에 「새 숏폼 만들기」와 내 프로젝트 목록이 있다.
2. **숙소 고르기** (ms:StayPicker.tsx): 탭은 「반응 랭킹」, 「숙소 지도」, 「🔥 오늘 터진 릴스」 세 개다. 쿠팡 링크가 있는 숙소만 고를 수 있다. 고르면 이름, 레퍼런스 대본, 쿠팡 링크가 채워지고 바로 가져오기가 실행된다.
3. **숙소 정보** (ms:ProductStep.tsx `part="info"`): 쿠팡이나 여기어때 주소로 가져온다. 사진, 객실, 가격, 편의시설, 평점, 베스트 후기 사진이 들어온다. 객실과 가격은 Flow 도우미 확장이 있어야 들어온다.
4. **훅·대본** (ms:ScriptStep.tsx): 「대본 유형(틀)」을 고르면 AI가 대본을 쓴다. 다음 작업이 함께 자동으로 돈다.
   - 사진을 보고 장면에 배치
   - 사진마다 영상 프롬프트 작성
   - 커버 문구 2줄
   - 캡션, 댓글 키워드, DM 문구
5. **장면 사진** (ms:ScriptStep `part="photos"` + ProductStep `part="photos"`): 다음을 한 화면에서 한다.
   - 사진 카드: 최종 칸에 넣기, 예비 사진으로 교체
   - 계절 이미지 만들기
   - AI 영상: Google Flow 또는 Replicate
   - 검수 표시와 다시 만들기
6. **스타일·음성** (ms:StyleStep.tsx, VoicePickerDialog, ChannelDecorDialog): 다음을 정한다.
   - 자막 모양과 글꼴, 채널 로고, 워터마크
   - BGM과 효과음
   - 목소리: Typecast, Gemini, ElevenLabs, Fish, OpenAI
7. **영상 편집** 팝업 (ms:VideoEditorDialog.tsx): 탭은 「장면」, 「썸네일」, 「업로드 문구」, 「내보내기」다. 타임라인에서 자막을 나누거나 합칠 수 있다. 컷마다 「여기부터」, 「여기까지」 바가 있다. 렌더 전 점검 목록이 있고, 렌더가 끝나면 MP4, 커버, 캐러셀을 받는다.

### 1.3 구조
- **Next.js 16 + React 19 + Remotion 4 + zod 4 + sharp** (ms:package.json). DB는 없다. 모든 데이터는 `data/`(또는 `MAYSTUDIO_DATA_DIR`) 아래 JSON과 파일에 원자적으로 쓴다(ms:src/lib/server/store.ts `writeJsonAtomic`). API 키도 `data/settings.json`에 둔다.
- **컴퓨터판**: 강사 PC에서 `npm run start -p 3000`을 띄우고 Cloudflare 터널로 `mayaistudio.com`에 연다(ms:start-studio.bat, start-live.bat). 인터넷에서 들어오면 Basic 비밀번호를 묻는다. 그래도 `/links`, `/go/*`, `/api/files/*`는 공개다(ms:src/proxy.ts). 개발 서버는 3001번에서 `data-dev` 복사본으로 돈다(ms:start-dev.bat).
- **렌더**: API가 `scripts/render.ts`를 별도 node 프로세스로 띄운다(ms:src/lib/server/render-job.ts, detached). 이 프로세스가 Remotion `renderMedia`(h264, crf 20)와 `renderStill`(썸네일, 캐러셀)을 실행한다. 20분이 지나도 끝나지 않으면 죽은 것으로 본다.
- **웹사이트판** (`origin/web-on-main`, `NEXT_PUBLIC_MAYSTUDIO_WEB=1`):
  - Vercel에 올리고, 서비스워커가 `/api` 요청을 가로챈다. 브라우저 안에서 원래 Next 라우트 코드를 그대로 실행한다(ms:src/web/WebBackend.tsx, src/web/router.ts).
  - `node:fs`, `path`, `sharp`, `render-job`, `audio-trim`은 브라우저용 구현으로 바꿔 끼운다(ms:next.config.ts `resolveAlias`).
  - 저장은 수강생이 고른 폴더(File System Access API)에 한다. 고를 수 없으면 브라우저 안 저장소에 한다.
  - 렌더는 `@remotion/web-renderer`의 `renderMediaOnWeb`로 수강생 브라우저에서 한다(ms:src/web/render-job.ts).
  - 브라우저에서 직접 부를 수 없는 AI API(Replicate 등)는 Supabase Edge Function `relay`를 거친다. 수강생 키는 `x-target-*` 헤더로 실어 보내고 저장하지 않는다(ms:supabase/functions/relay/index.ts). ElevenLabs는 브라우저에서 직접 부른다.
- **Flow 도우미 크롬 확장** (ms:extensions/may-flow-helper, v0.6.4): Google Flow 화면을 자동 조작하고, 쿠팡과 여기어때 페이지를 대신 읽는다. 자세한 내용은 6장에 있다.
- **사용량 기록**: `instrumentation.ts`가 `globalThis.fetch`를 감싸서 Gemini 토큰, ElevenLabs·Fish 글자 수, Replicate 호출 수를 `data/usage.jsonl`에 남긴다. 키는 기록하지 않는다.
- **테스트**: vitest 24개 파일(ms:tests/*.test.ts). 대본 생성기, 캡션, 사진 고르기, 자막 나누기, 사진-장면 매칭 등이 있다.

### 1.4 다이어그램 (a) 사용자 흐름

```mermaid
flowchart TD
  A[첫 화면 · 새 숏폼 만들기] --> B{숙소 고르기}
  B -->|반응 랭킹 / 숙소 지도 / 오늘 터진 릴스| C[쿠팡 링크·레퍼런스 대본 자동 입력]
  B -->|링크 직접 입력| C2[쿠팡·여기어때 주소]
  C --> D[숙소 정보 가져오기]
  C2 --> D
  D -->|Flow 도우미 있음| D1[객실·가격·방 사진까지]
  D -->|도우미 없음| D2[사진·기본 정보만]
  D1 --> E[AI 사진 고르기·분류 · 최대 20장 + 예비 60장]
  D2 --> E
  E --> F{AI 키 있음?}
  F -->|없음| F0[「Gemini 키를 넣어 주세요」 · 대본 저장 안 함]
  F -->|있음| G[대본 유형 고르기 → AI 대본·사진 배치·영상 프롬프트·커버·캡션]
  G --> H[장면 사진: 최종 칸·예비 교체]
  H --> I{계절 이미지?}
  I -->|예| I1[Gemini Nano Banana 2.1 또는 Replicate]
  I -->|아니오| J
  I1 --> J{AI 영상 엔진}
  J -->|Google Flow · 구독 크레딧| J1[Flow 도우미 · 사진 1장씩 자동]
  J -->|Replicate · 건당 결제| J2[Wan / Seedance / Kling]
  J -->|안 함| K
  J1 --> R[검수: 좋음·이미지 다시·영상만 다시·빼기]
  J2 --> R
  R -->|다시 표시| J
  R --> K[스타일·음성]
  K --> L[영상 편집 팝업: 장면·썸네일·업로드 문구]
  L --> M[렌더 전 점검 → 렌더]
  M --> N[MP4 · 커버 JPG · 4:5 캐러셀 · 캡션·해시태그·고정 댓글·DM]
```

### 1.5 다이어그램 (b) 시스템 구조

```mermaid
flowchart LR
  subgraph Browser[수강생 브라우저]
    UI[Next 화면 · Editor]
    EXT[Flow 도우미 확장]
    SW[웹사이트판: 서비스워커 + WebBackend]
    FOLDER[(웹사이트판: 고른 폴더 / 브라우저 저장소)]
    WR[웹사이트판: Remotion web-renderer]
  end
  subgraph Local[컴퓨터판: 강사 PC :3000 + Cloudflare 터널]
    API[/api 라우트 32개/]
    DATA[(data/ JSON·사진·영상)]
    RJ[scripts/render.ts · Remotion renderMedia]
  end
  UI -- fetch /api --> API
  UI -. 웹사이트판 /api .-> SW --> FOLDER
  SW --> WR --> FOLDER
  SW -- AI 호출 --> RELAY[Supabase relay]
  API --> DATA
  API -- spawn --> RJ --> DATA
  UI <-- postMessage --> EXT
  EXT -- 자동 조작 --> FLOW[Google Flow]
  EXT -- 뒤 탭으로 읽기 --> CP[쿠팡·여기어때]
  API --> GEM[Gemini 대본·분류·TTS·계절 이미지]
  API --> TTS[ElevenLabs·Typecast·Fish·OpenAI]
  API --> REP[Replicate 영상·이미지]
  RELAY --> REP
  RELAY --> GEM
  API --> MAP[메이 숙소지도 서버 · MAYMAP_STUDIO_KEY]
  API --> META[Meta Business Discovery · 릴스 수집]
  API --> OV[Openverse·관광공사 무료 풍경]
```

### 1.6 다이어그램 (c) 사진 한 장의 데이터 흐름

```mermaid
flowchart TD
  P0[숙소 페이지 사진 URL] -->|importer: 원본 크기로 받기| P1[assets/*.jpg]
  P1 -->|photo-pick: AI가 이름·그룹·점수 매김, 비슷한 사진 제외| P2{상위 20장?}
  P2 -->|아니오| SP[spareAssets 예비 사진]
  P2 -->|예| P3[asset: label·group·place·score순]
  P3 -->|face-blur: 기본 꺼짐 12/12| P3
  P3 -->|photo-focus: 주인공 위치 focusX| P4[가로 사진의 9:16 자르기 중심]
  P4 -->|season-asset: 9:16 자르기 → 계절 다시 그리기| P5[file=계절 이미지, preSeasonFile=원본]
  P3 -->|shot-match: 사진을 보고 대본 장면에 배치| SC[scene.assetId / extraAssetIds]
  SC -->|photo-prompts: 장면 대사 + 사진 → 영어 움직임 1줄| P6[asset.videoPrompt]
  P5 --> P7{영상 엔진}
  P6 --> P7
  P7 -->|Flow: 9:16 잘라 dataURL로 확장에 전달| P8[clip 라우트에 mp4 업로드]
  P7 -->|Replicate: crop916 후 i2v, 16fps면 ffmpeg 30fps 보간| P8
  P8 --> P9[asset.videoFile -d4.03 길이 표기 · clipStart/EndSec]
  P9 -->|검수 review: image/video/drop + 고칠 점| P7
  P9 --> R[Remotion TravelShort: 컷 속도 1~2배, 자막 구절과 함께 바뀜]
  R --> OUT[out/*.mp4 · thumbnail.jpg · carousel]
```

---

## 2. 기능 목록 (단계별)

### 숙소 고르기·가져오기
| 기능 | 설명 | 파일 |
|---|---|---|
| 반응 랭킹·숙소 지도 | 메이 숙소지도 서버에서 오늘 목록을 받아 30분 동안 보관한다. 실패하면 코드에 들어 있는 목록을 쓴다. 쿠팡 링크가 없는 숙소는 고를 수 없다 | ms:src/lib/server/stay-map-live.ts, src/components/StayRanking.tsx, src/lib/data/stay-map.json |
| 오늘 터진 릴스 | Meta Business Discovery로 다른 채널 릴스의 조회수를 수집한다(1~24시간 주기). 24시간 안에 10만 조회 또는 댓글 1천이면 「떡상」으로 본다 | ms:src/lib/server/reel-collector.ts, src/lib/reels.ts |
| 레퍼런스 대본 자동 매칭 | 쿠팡 상품 번호나 숙소 이름으로 지도의 숙소를 찾아 그 숙소의 조회 1등 릴스 대본을 `refScript`에 넣는다 | ms:stay-map-live.ts `findStayForListing`, app/api/projects/[id]/script/route.ts |
| 쿠팡·여기어때 가져오기 | 쿠팡은 서버 파서로 읽고, 객실과 가격은 확장이 사용자 브라우저에서 읽는다. 날짜가 없으면 1주 뒤 평일 1박, 성인 2명으로 조회한다. 매진이면 11, 15, 22일 뒤로 다시 조회한다 | ms:src/lib/import-parser.ts, src/lib/server/importer.ts, extensions/.../background.js `fetchPage` |
| 객실 고르기 | 레퍼런스 대본과 방마다의 첫 사진을 AI가 보고, 레퍼런스가 보여 준 방을 고른다. 판단이 안 되면 가장 비싼 방을 쓴다 | ms:src/lib/server/room-pick.ts |
| 베스트 후기 사진·실제 후기 카드 | 후기 사진은 「후기」 라벨로 가져온다. 후기 한 줄은 고치지 않고 「⭐ 실제 후기」 카드로 쓴다 | ms:src/lib/review-quote.ts, src/remotion/motion.tsx |

### 사진 처리
| 기능 | 설명 | 파일 |
|---|---|---|
| AI 사진 고르기 | 사진을 전부 받아 AI가 이름(8자), 그룹(water·signature·room·other), 점수(1~5), 실내·실외를 매긴다. 객실 자리를 먼저 잡고 수영장은 4장, 같은 이름은 3장까지만 둔다. 최대 20장이고 나머지는 예비 사진(최대 60장)으로 둔다 | ms:src/lib/server/photo-pick.ts, photo-classify.ts, src/lib/photo-groups.ts |
| 로고·간판 사진 제외 | 상호가 읽히는 사진은 무조건 other, 1점으로 매겨 영상에서 뺀다 | ms:photo-classify.ts 프롬프트 |
| 9:16 자르기 중심 | AI가 사진 이름의 주인공(탕, 침대 등)이 있는 가로 위치(focusX)를 고른다. sharp의 attention 자르기는 쓰지 않는다 | ms:src/lib/server/photo-focus.ts |
| 얼굴 모자이크 | OpenCV YuNet을 쓰고 안 되면 Gemini로 찾는다. 원본을 남겨서 취소할 수 있다. **12/12부터 자동 실행은 꺼져 있다** | ms:src/lib/server/face-blur.ts, scripts/detect-faces.py |
| 무료 풍경 컷 | 대사에 맞춰 Openverse(CC0·BY·BY-SA)나 관광공사 공공누리 1유형 사진을 1~2장 넣고, 캡션에 출처를 적는다. 기본은 꺼져 있다 | ms:src/lib/server/scenery.ts |
| 사진→장면 배치 | 사진 이름이 아니라 사진 내용을 AI가 보고 장면마다 사진을 나눈다. 같은 자리의 사진이 이웃 장면에 나오지 않게 한다 | ms:src/lib/server/shot-match.ts |

### AI 이미지·영상
| 기능 | 설명 | 파일 |
|---|---|---|
| 계절 이미지 | 사진을 9:16으로 자른 뒤 계절만 다시 그린다. Gemini Nano Banana 2.1(약 $0.034)을 먼저 쓰고 안 되면 Replicate nano-banana를 쓴다. 실내 사진은 창밖만 바꾼다 | ms:src/lib/server/season-asset.ts, src/lib/script/season-prompts.ts |
| 사람 모드 | 사진마다 none(장소만), pov(엄마 휴대폰 1인칭, 손과 폰 없음), family(설정한 가족 사진 속 사람을 넣음) 중 하나를 고른다 | ms:season-prompts.ts `peopleLines`, settings `familyPhotoFile` |
| 사진별 영상 프롬프트 | 대사와 사진을 보고 AI가 영어 움직임 문장을 1줄 쓴다. 카메라 움직임은 7종에서 고르고, push-in은 전체의 1/3까지만 쓰며, 같은 움직임을 연달아 쓰지 않는다 | ms:src/lib/server/photo-prompts.ts, src/lib/script/video-prompts.ts |
| Replicate i2v | 모델은 Wan 2.2 Fast(기본, $0.05), Seedance 1 Lite, Kling 2.5 Turbo 중 고른다. 언제나 9:16으로 자른 사진을 넣는다. 16fps로 나오면 ffmpeg minterpolate로 30fps 보간을 한다(무료) | ms:src/lib/replicate-models.ts, src/lib/server/animate-asset.ts, video-smooth.ts |
| Google Flow | 확장으로 이미지(Nano Banana Pro)나 3초 무음 영상을 만든다(6장) | ms:src/lib/client/flow-helper.ts, ProductStep.tsx `sendToFlow` |
| 직접 올리기 짝맞춤 | 사진과 mp4를 함께 끌어다 놓으면 이름이 같은 것끼리 한 카드로 묶는다(Flow 결과를 수동으로 내보냈을 때) | ms:src/lib/media-pair.ts |

### 대본
| 기능 | 설명 | 파일 |
|---|---|---|
| 대본 유형(틀) 10종 | 레퍼런스형, 조건형, 가격형, 공짜형, 해결형, 독점형, 해외비교형, 기록형, 지인추천형, 사연형. 팝업에서 0~25초 예시와 공식을 보여 준다 | ms:src/lib/script/script-frames.ts, ScriptFrameDialog.tsx |
| 대본 AI | 대본은 가장 좋은 모델로 쓴다(Gemini 3.1 Pro 또는 Claude Opus). 키가 있는 곳으로 자동으로 바꾼다. 키가 없으면 템플릿 대본을 저장하지 않는다 | ms:src/lib/server/llm.ts, src/lib/settings-view.ts, may-prompt.ts |
| 대본 규칙 프롬프트 | 메이 대본 노트 v2를 옮긴 것. 화자, 구조, 사실 규칙이 들어 있다(3장) | ms:src/lib/script/claude-style-prompt.ts |
| 템플릿 대본 | 키 없이도 쓰는 6비트 생성기: 훅, 소구점, 로망, 덤, 심지어, 마무리. 조사도 자동으로 맞춘다 | ms:generator.ts, review.ts, hooks.ts, romance.ts, josa.ts |
| 훅 스타일 15종 | 예전 방식. 지금은 「그 구조만」 쓰라는 요청에 따라 틀(대본 유형)로 바뀌었다 | ms:hook-styles.ts, may-prompt-data.ts |

### 목소리·TTS
| 기능 | 설명 | 파일 |
|---|---|---|
| 5개 제공자 | Typecast(8명), Gemini(30명), ElevenLabs, Fish Audio(무료 모델 s3-pro-free), OpenAI | ms:src/lib/types.ts, src/lib/server/tts.ts |
| ElevenLabs 한 번에 읽기 | eleven_v3로 대본 전체를 한 번에 읽고 문장 경계에서 자른다. 글자 단위 시간으로 단어 시작(`wordStarts`)을 저장한다 | ms:tts.ts |
| 무음 정리 | 문장 앞뒤 무음을 자르고, 문장 안의 0.25초 넘는 쉼은 줄인다. 문장 사이 쉼은 슬라이더로 조절한다(기본 0.08초) | ms:src/lib/server/audio-trim.ts, style `sentenceGapSec` |
| 목소리 고르기 팝업 | 제공자 사이드바, 「무료」 배지, 들어보기(처음 한 번 생성 후 저장) | ms:VoicePickerDialog.tsx, app/api/voice-sample |

### 편집기·타임라인·자막
| 기능 | 설명 | 파일 |
|---|---|---|
| 타임라인 | 자막, 영상, 소리 트랙과 눈금, 재생 위치, 클릭 이동이 있다 | ms:src/components/editor/Timeline.tsx |
| 자막 나누기·합치기 | 자막 칸을 눌러 앞뒤 자막과 합치거나 단어 사이에서 나눈다. 장면마다 `subtitleSplits`로 저장한다 | ms:Timeline.tsx, types.ts |
| 자막 자동 구절 | 2~3단어, 4~9자로 끊는다. 「먹을 / 수」, 「딱 / 좋은」, 「가족 / 여행」처럼 붙어야 하는 말은 끊지 않는다(비용 최소 분할) | ms:src/lib/script/subtitles.ts |
| 자막 모양 | serif, bold, may(KonKon 96px, 검정 후광, 흐린 [광고]). 글꼴 8종 추가 | ms:src/remotion/theme.ts, fonts.ts |
| 컷 잘라 쓰기 | 클립마다 「여기부터」와 「여기까지」를 정한다. 클립 뒤가 이상해지기 전까지만 쓰고 마지막 프레임에서 멈춘다 | ms:VideoEditorDialog.tsx, `clipStartSec/clipEndSec` |
| AI 클립 속도 | 클립 길이를 파일명에 적어 두고(`-d4.03`), 컷 안에서 1~2배로 빨리 틀어 카메라 움직임이 끝까지 다 보이게 한다 | ms:src/lib/server/assets.ts, SceneView.tsx |
| 모션·효과음 | 플래시, 📍 지역 태그, 숫자 강조, 진행바, 「저장 필수」 스티커, 휙·쿵·띵 효과음. 기본은 꺼져 있다 | ms:src/remotion/motion.tsx |

### 커버·캡션·댓글·DM
| 기능 | 설명 | 파일 |
|---|---|---|
| 커버 문구 AI | 2줄(1줄 4~9자, 2줄 4~10자). 권위, 반전, 거리·조건, 장면 예시를 보고 쓴다. 지명은 쓰지 않는다 | ms:src/lib/server/cover-text.ts |
| 커버 디자인 | 자동, 굵은 한 방, 메이 썸네일(색 한 줄 + 흰 한 줄, 콘콘·야체·페이퍼로지), 매거진. 영상 0.03초에 커버를 넣는다(기본 켬) | ms:src/remotion/covers.tsx, VideoEditorDialog.tsx |
| 4:5 캐러셀 | 커버 1장, 이야기 2~3줄 장, 사진만 있는 장 | ms:TravelShort.tsx `CarouselSlide`, scripts/render.ts |
| 캡션 | 💙 훅, 두 문장 요약, ✔ 3줄, 마무리 2줄, 📌⚠️❤️ 고정 3줄, 사진 출처 순서. 해시태그 7개는 따로 둔다 | ms:src/lib/server/caption-text.ts |
| 댓글 키워드·고정 댓글·DM | 키워드는 대본의 핵심 소구점에서 2자 이하로 고른다. 맞는 말이 없으면 「아무 댓글」로 한다. DM은 메이 문구에 쿠팡 파트너스 고지와 `{링크}`를 붙인다 | ms:src/lib/script/keyword.ts, copy.ts |
| 링크 페이지·클릭 추적 | `/links`에 「프로필링크 N번」 목록이 있다. `/go/[id]`로 클릭을 센다 | ms:src/app/links/page.tsx, src/app/go/[id]/route.ts |

### 검수·내보내기·설정
| 기능 | 설명 | 파일 |
|---|---|---|
| 사진 카드 검수 | 좋음, 이미지 다시, 영상만 다시, 빼기 중 하나를 표시한다. 고칠 점 칩(손·폰 빼기, 흔들림 없이 등)을 고르고 한국어 메모를 쓴다. 메모는 영어로 바꿔 프롬프트 뒤에 붙인다. 「다시 만듦 vN」 배지가 뜬다 | ms:src/lib/script/review-fixes.ts, src/lib/server/review-translate.ts, app/api/projects/[id]/review |
| 렌더 전 점검 | 대본, 로고, 프로필링크 번호, 제휴 링크, 영상 속 광고 표시, 캡션 고지, 나레이션 | ms:src/components/editor/ExportStep.tsx |
| 내 설정을 기본값으로 | 지금의 모양과 목소리를 새 프로젝트 기본값으로 저장한다 | ms:types.ts `projectDefaults`, DefaultsCard.tsx |
| 설정·키 | Gemini, OpenAI, Anthropic, ElevenLabs, Typecast, Fish, Replicate, Meta 키. 같은 키를 두 번 붙여 넣으면 하나로 줄인다. 키는 마스킹한다 | ms:src/components/settings/SettingsForm.tsx, settings-view.ts |
| 우리 가족 설정 | 가족 사진(브라우저에서 JPG로 바꿈), 가족 구성, 엄마 소매. 소매를 비우면 계절에 맞춘다 | ms:app/api/settings/family, season-prompts.ts |
| 백업·자동 시작 | OneDrive로 매일 백업, 로그인할 때 서버와 터널 자동 시작 | ms:scripts/backup.ps1, install-tasks.ps1 |

---

## 3. 코드에 들어 있는 핵심 규칙

**대본** (ms:src/lib/script/claude-style-prompt.ts, may-prompt.ts)
- 「직접 다녀온 숙소」가 예일 때만 경험담 말투(「~더라고요」)를 쓴다. 아니면 친구에게 추천하는 말투로 쓴다. 듣는 사람을 높이는 「-시-」나 안내문 말투는 쓰지 않는다(12/12).
- 4~6문장, 공백과 부호를 빼고 110~125자. 「~는데 / ~어서 / ~니까」로 2~3마디를 한 호흡에 잇는다. 마침표는 꼭 찍는다. 마침표가 없으면 「~요·~죠·~니다」에서 문장을 나눈다.
- 첫 문장은 핵심 소구점 하나, 20자 이내, 가능하면 숫자. 막연한 「감성·힐링」, 질문만 던지기, 시설 4개 이상 나열은 금지다.
- 레퍼런스 대본이 있으면 그 소구점을 같은 순서로 모두 넣는다. 다만 15음절 넘게 같은 문장은 금지다. 레퍼런스의 들인 돈과 규모 숫자(「1700억을 들여」)는 첫 문장에 그대로 쓴다.
- 가격은 싸게 느껴질 때만 쓴다(1인 5만 원 이하, 1박 10만 원대 이하). 가격형 틀이면 가장 싼 객실을 「○만 원대」로 첫 문장에 넣는다. 1인 가격을 직접 계산하지 않는다.
- 평점, 지명(도·시·군·관광지), 상호, 이용 안내, 단점 체감은 쓰지 않는다. 「(유료)」인 것을 「포함·무료」처럼 말하지 않는다. 「무료」는 두 번까지 쓴다.

**사진 고르기** (ms:photo-pick.ts, photo-groups.ts)
- 레시피는 7컷(물놀이 3, 시그니처 2, 객실 2, 물놀이가 먼저)이다. 고를 때는 객실 자리를 먼저 잡는다. 수영장은 4장, 같은 이름은 3장, 객실 사진은 6장, 로비·복도는 2장까지다. 컵과 수저 같은 클로즈업은 뺀다.
- 사진이 모자라면 같은 사진을 연달아 쓰지 않는다. 새 사진이 60%보다 적으면 컷 길이를 1.4초로 늘린다(ms:docs/research/overnight-report-2026-11-19.md).

**AI 이미지·영상 프롬프트** (ms:season-prompts.ts, video-prompts.ts, photo-prompts.ts)
- 장소를 그대로 둔다: 건물, 지붕, 가구, 지형을 바꾸거나 새로 그리지 않는다. 시간대와 조명도 같게, 글자와 로고도 넣지 않는다.
- 실내는 창밖만 계절로 바꾼다. 눈이나 비가 실내로 떨어지면 안 된다.
- 1인칭 컷에는 폰, 손, 팔, 소매를 넣지 않는다(12/12).
- 공용 탕(온천, 사우나)에는 가족을 넣지 않는다.
- 영상은 짐벌처럼 흔들림 없이 찍고 컷이 바뀌지 않게 한다. 커튼은 움직이지 않는다. 떨어지는 잎, 꽃잎, 입자는 넣지 않는다. 카메라를 고정하는 건 김, 물, 불, 파도처럼 스스로 움직이는 것이 있을 때뿐이다.

**캡션** (ms:caption-text.ts, copy.ts)
- 해시태그는 정확히 7개를 이 순서로 쓴다: 계절+대상+여행, 핵심 시설, 대상+숙소, 둘째 시설, 셋째 시설, 도 단위 권역+여행, 계절+숙소 유형. 시·군 이름과 숙소 이름 태그는 코드에서 지운다.
- 「힐링」은 「휴식」으로, 「힐링하」는 「쉬」로 바꾼다. 「감성」은 지운다. 유료 항목을 포함처럼 쓴 캡션이 나오면 최대 3번 다시 쓴다.
- 고정 줄: 「📌 숙소 정보가 궁금하신 분들은 아무 댓글이나…」, 「⚠️팔로우를 하셔야 DM 오류가 없더라구요 😂」, 「❤️ 프로필링크 N번」.

**영상 규칙**: 숙소 이름(`showName`)과 지역(`showPlace`)은 기본으로 숨긴다. 커버는 첫 프레임에 넣는다. 광고 표시는 켠다. 지역 업로드는 한 달 앞 계절을 기준으로 한다(ms:generator.ts).

---

## 4. 비교표

| 기능 | maystudio | 우리(travel-shorts) | 차이 / 가져올 가치 |
|---|---|---|---|
| 실행 형태 | 로컬 Next 서버 + 터널. 웹사이트판은 브라우저 안 서버 | Vercel 웹앱, IndexedDB 저장(`lib/travel-shorts/store.ts`) | 우리가 배포는 더 간단하다 · 하 |
| 렌더 | Remotion(서버, 또는 브라우저 web-renderer) | 캔버스 `drawTravelFrame` 하나를 미리보기, 녹화, 클라우드 ffmpeg가 같이 씀(`render.ts`, `server-render.ts`) | 구조는 동등하다 · 하 |
| 숙소 고르기 | 랭킹, 지도, 오늘 터진 릴스(실시간 서버) | StayAtlas 2D·3D, 461곳 JSON 사본(`stay-map.ts`) | 우리 데이터는 고정 사본이다. 실시간 갱신이 없다 · 중 |
| 레퍼런스 대본 | 조회 1등 릴스 대본을 자동으로 넣고 대본 AI가 구조를 따른다 | 없음(조회수만 「반응 증명형」 훅 근거로 씀) | **상** |
| 가져오기 | 쿠팡과 여기어때. 확장이 객실, 가격, 방별 사진을 읽는다 | 쿠팡 서버 파서와 일반 JSON-LD·OG(`coupang-travel.ts`, `generic-travel.ts`) | 객실과 가격 정확도 · 중 |
| 사진 고르기 | 전체를 받아 AI 점수를 매기고 상한을 둔다. 예비 60장 | 역할 분류와 7장 공식(`classifyTravelPhotos`, `SEVEN_CUT_SLOTS`) | 예비 사진, 상한 규칙 · 중 |
| 사진→장면 배치 | AI가 사진을 보고 장면별로 나눈다(`shot-match.ts`) | 사진 순서대로 정렬(`alignScenesToPhotos`) | 중 |
| 9:16 자르기 | AI가 주인공 위치를 정한다(focusX) | 가운데 기준으로 채움(`render.ts` cover 계산) | 탕이나 침대가 잘리는 문제 · **상**(작은 작업) |
| 계절 이미지 | Nano Banana로 계절을 다시 그림. 실내 규칙과 사람 모드 | 없음(route.ts에 계절 단어만 있음) | 중 |
| AI 영상 | Replicate 3종 + Flow, 30fps 보간, 9:16 자른 입력 | Replicate seedance-1-pro-fast(`animate.ts`) | 보간과 9:16 입력은 상, Flow는 하(6.6 참고) |
| 사진별 영상 프롬프트 | AI가 대사와 사진을 보고 쓴다. 7가지 움직임, 연속 중복 금지, 가드 문장 | 사진마다 AI 모션 한 줄이 있음(`TravelPhoto` 모션 필드) | 가드 문장과 움직임 다양화 규칙 · 중 |
| 검수·다시 만들기 | 카드에 4가지 표시, 고칠 점 칩, 한→영 메모, vN | 없음 | **상** |
| 대본 | 틀 10종 + 긴 규칙 프롬프트, 최상위 모델, 110~125자 | 훅 17종 중 3안, OpenAI 다음 Gemini(`route.ts`) | 사실·지명·유료 규칙을 이식 · **상** |
| TTS | 5개 제공자, ElevenLabs 한 번 읽기 + 단어 시간, 무음 정리 | 수퍼토닉3(로컬), ElevenLabs, 아담(로컬), 배경음만. 장면별 합치기, 사이 0.12초(`audio.ts`, `TravelVoiceStep.tsx`) | 무음 정리와 단어 싱크 · 중 |
| 자막 | 비용 최소 분할 + 타임라인에서 나누기·합치기 | 짧은 조각 자막, 편집 UI 없음 | 중 |
| 컷 잘라 쓰기 | 여기부터·여기까지, 속도 1~2배 | 없음 | 중 |
| 커버·캐러셀 | 4종 + AI 2줄 문구, 첫 프레임 커버 | 커버 8종, 캐러셀 ZIP(`TravelPreviewStep.tsx`) | 우리 디자인 수가 더 많다. AI 커버 문구만 · 중 |
| 캡션·키워드·DM | 고정 형식, 해시태그 7개 순서, 키워드 자동 | DM 캡션 공식, 고정 댓글, DM, 키워드 칸(수동) | 키워드 자동, 해시태그 순서, 유료 검사 · 중 |
| 점검표 | 렌더 전 점검 7가지 | 업로드 전 체크리스트 있음 | 동등 · 하 |
| 사용량 기록 | fetch를 감싸 jsonl에 기록 | 없음 | 하 |
| 얼굴 모자이크 | 있음(기본 꺼짐) | 없음 | 하 |

---

## 5. 우리 쪽으로 가져올 것 Top 7 (효과 대비 작업량 순)

1. **9:16 자르기 중심(focusX)**: 효과 상, 작업 소. 사진 분류 단계에서 AI가 주인공의 가로 위치(0~1)를 함께 돌려주게 한다. `render.ts`의 cover 계산과 `animate.ts`에 넣기 전 자르기에 이 값을 쓴다.
   - 볼 파일: ms:src/lib/server/photo-focus.ts, season-asset.ts `crop916`, src/lib/client/flow-helper.ts `verticalPhotoDataUrl`
   - 넣을 곳: `lib/travel-shorts/types.ts`(TravelPhoto에 focusX), `ai-client.ts classifyTravelPhotos`, `render.ts`, `server-render.ts`(두 곳 함께, CLAUDE.md 규칙)
2. **대본 사실 규칙 이식**: 효과 상, 작업 소. 지명·상호 금지, 유료 항목 표현, 가격 조건, 다녀온 숙소 말투, 110~125자, 「-시-」 금지 규칙을 우리 대본 프롬프트에 넣는다. 캡션은 유료 검사와 「힐링」 치환을 넣는다.
   - 볼 파일: ms:src/lib/script/claude-style-prompt.ts, src/lib/server/caption-text.ts, copy.ts `withoutPlaceTags`
   - 넣을 곳: `app/api/shotform/travel-shorts/route.ts`
3. **Replicate 입력 9:16 + 30fps 보간 + 클립 속도 맞춤**: 효과 상, 작업 소~중. 가로 사진이 가로 영상으로 돌아오는 문제를 막고, 16fps 끊김을 없앤다.
   - 볼 파일: ms:src/lib/server/animate-asset.ts, video-smooth.ts, assets.ts(`-d` 길이 표기)
   - 넣을 곳: `lib/travel-shorts/animate.ts`
   - 보간은 브라우저에서 못 하므로 `server-render.ts`의 ffmpeg(클라우드 PC)로 한다(추정).
4. **레퍼런스 대본**: 효과 상, 작업 중. 숙소지도의 조회 1등 릴스 대본(`topReel.tx`)을 정보 단계에 채우고, 대본 프롬프트에 「레퍼런스 소구점을 같은 순서로, 15음절 넘게 같은 문장 금지」를 넣는다.
   - 볼 파일: ms:stay-map-live.ts `findStayForListing`, may-prompt.ts, scripts/extract-stay-map.py
   - 넣을 곳: `lib/travel-shorts/stay-map.ts infoFromStay`, `types.ts TravelInfo`, `route.ts`
   - 지금 우리 JSON에 대본(tx) 칸이 있는지는 확인하지 않았다. 다시 뽑아야 할 수 있다.
5. **사진 카드 검수와 다시 만들기**: 효과 상, 작업 중. 좋음, 영상 다시, 빼기 표시와 고칠 점 칩을 고르면 영어 지시를 붙여 Replicate로 다시 만든다.
   - 볼 파일: ms:src/lib/script/review-fixes.ts, review-translate.ts, app/api/projects/[id]/review/route.ts, ProductStep.tsx `redoReviewed`
   - 넣을 곳: `TravelPhotosStep.tsx`, `animate.ts`
6. **사진을 보고 장면 배치 + 사진별 영상 프롬프트 규칙**: 효과 중, 작업 중. 대본이 나온 뒤 사진 내용으로 장면을 다시 나누고, 움직임 7종, 연속 중복 금지, 가드 문장을 적용한다.
   - 볼 파일: ms:shot-match.ts, photo-prompts.ts, video-prompts.ts `PHOTO_GUARD`
   - 넣을 곳: `ai-client.ts`(`alignScenesToPhotos` 대체), `animate.ts`
7. **TTS 무음 정리와 단어 싱크 자막**: 효과 중, 작업 중~대.
   - 볼 파일: ms:src/lib/server/audio-trim.ts(웹판은 ms:src/web/audio-trim.ts가 브라우저 구현), tts.ts(ElevenLabs 한 번 읽기), subtitles.ts
   - 넣을 곳: `lib/travel-shorts/audio.ts`, `render.ts` 자막 조각 시간
   - 브라우저 판이 따로 있으니 그대로 옮기기 쉽다.

넣지 않은 것: 계절 이미지는 중간 가치다. 실내·실외 판정과 사람 모드까지 같이 가져와야 해서 작업이 크다. Flow 연동은 6.6에 따로 적었다.

---

## 6. Google Flow 연동 (Flow 도우미 크롬 확장)

### 6.1 파일 구조 (ms:extensions/may-flow-helper, manifest v3, 0.6.4)
- **권한**: `sidePanel`, `scripting`, **`debugger`**, `storage`, `tabs`, `unlimitedStorage`.
- **호스트 권한**: flow.google.com, *.google.com, googleusercontent, googleapis, gstatic, labs.google, 앱 주소(localhost:3000/3001, mayaistudio.com, maystudio-web.vercel.app), coupang, coupangcdn, yeogi.
- `background.js`(서비스 워커, 556줄)가 하는 일:
  - 작업 대기열(`chrome.storage.local.batch`)과 로그(`storage.session.logs`, 80줄) 관리
  - Flow 탭 열기
  - 디버거(CDP)로 진짜 입력 보내기: `Input.dispatchMouseEvent`, `insertText`, `dispatchKeyEvent`
  - CDP `Network.loadNetworkResource`로 영상 받기
  - 다운로드 가로채기 갈고리를 페이지 MAIN world에 주입
  - 쿠팡·여기어때 뒤 탭 읽기
- `content-flow.js`(833줄): Flow 페이지에서 실제로 조작하는 스크립트. 화면 구조에 공개 규격이 없어서 모든 탐색이 글자와 위치로 추측하는 방식이다.
- `content-app.js`(87줄): 앱 페이지와 확장 사이의 다리. `window.postMessage`(source `wings-app` ↔ `wings-flow-helper`)를 쓴다. 확장을 새로고침하면 마지막에 들어온 스크립트 하나만 응답한다(토큰 사용).
- `sidepanel.*`: 작업 목록(대기, 올림, 만드는 중, 완료, 실패)과 버튼(「영상 만들기 시작」, 「Flow 열기」, 「초기화」, 「진단 복사」).

### 6.2 앱과 확장 연결
- **앱 쪽**(ms:src/lib/client/flow-helper.ts):
  - `helperPresent`, `helperVersion`: ping을 보내고 hello를 받아 확인한다.
  - `sendFlowBatch(jobs)`: `flow-batch`를 보내고 `job-accepted`나 `job-error`를 받는다. 15초 안에 답이 없으면 실패다.
  - `onFlowResults`: `image-result`나 `video-result`(ArrayBuffer)를 받으면 `/api/projects/:id/assets/:assetId/flow-image` 또는 `/clip`에 업로드해서 사진 카드에 붙인다(ms:ProductStep.tsx).
- **jobId**는 `"<image|video>:<assetId>:<시각>"` 형식이다. background는 앞의 두 부분이 같은 작업이 이미 대기 중이면 또 넣지 않는다(0.5.7).
- **작업 상태**: queued → uploaded(fileName) → running(sentAt, baseline) → done 또는 failed. storage에 저장하므로 탭을 새로고침해도 이어서 한다. 도우미를 새로 켜면 남아 있던 「만드는 중」만 풀어 준다(0.4.9).
- **결과 전달 경로**: content-flow → background → 앱 탭(content-app) → 페이지. 결과는 base64 조각(768KB 단위)으로 보내고 마지막에 합쳐 ArrayBuffer로 넘긴다. 각 조각에는 `clipUrl`과 `label`이 붙어서, 앱 화면이 새로고침됐어도 결과가 맞는 카드에 붙는다.

### 6.3 자동 클릭 순서 (`runJob`)
1. **(가족 이미지 작업만)** 가족 사진을 먼저 올린다. 그래서 장소 사진이 「가장 최근 업로드」가 된다.
2. **사진 올리기**: 아래 순서로 시도하고, 다 실패하면 3초 뒤 한 번 더 한다.
   1. 이미 있는 `input[type=file]`
   2. 「업로드」 메뉴
   3. 화면에 끌어다 놓기
   4. 입력칸에 끌어다 놓기
   5. 「+ / 소재 추가」 버튼

   성공 판정은 「20%」 같은 진행 숫자를 봤거나, 사진 수가 늘었거나, 처음 보는 사진 주소가 생겼을 때다(0.6.3).
3. **프롬프트 입력**: 디버거 클릭으로 커서를 둔 뒤 `Input.insertText`로 넣는다. 안 되면 paste 이벤트, 그다음 beforeinput, 마지막으로 execCommand 순서로 시도한다. 커서가 입력칸 밖에 있을 때는 Ctrl+A나 지우기를 보내지 않는다(Flow 사진이 휴지통으로 가는 사고 방지).
   - 이미지 요청 영어 문장: 「Edit only the most recently uploaded image … exactly 1 image in vertical 9:16 portrait with Nano Banana Pro. Do not make a video. Do not ask me any questions …」
   - 영상 요청 영어 문장: 「… as the starting frame … exactly 1 video in vertical 9:16 portrait, 3 seconds long, with no sound …」(0.5.6)
4. **보내기**: 입력칸에 가장 가까운 「생성 시작 arrow_forward」 버튼을 누른다. 이름으로 못 찾으면 입력칸 오른쪽 아래 버튼을 누르고, 그래도 없으면 Enter를 보낸다. 실패하면 사용자가 직접 →를 누를 수 있게 1분 기다린다.
5. **크레딧 승인**: 「프로젝트에서 항상 승인」을 먼저 찾고, 없으면 「승인」을 누른다. 버튼이 아니라 일반 칸이어서 글자로 찾는다(0.6.1).
   - 누르기 전에 디버거를 먼저 붙인다. 디버거 띠가 뜨면 화면이 밀려서 「거부」가 눌린 적이 있다(0.5.9).
   - 0.4초 동안 움직이지 않을 때까지 기다린 뒤, 누르는 순간 위치를 다시 잰다.
   - 확대 배율은 곱하지 않는다(0.6.2).
   - 질문이 떠 있는 동안에는 Esc나 닫기를 누르지 않는다(0.6.0).
   - reCAPTCHA가 보이면 10초씩 기다리고 사람에게 맡긴다.
6. **결과 감지**(3초마다 확인):
   - 영상: 보내기 전 기준 목록(baseline)에 없던 새 `<video>`를 찾는다. 없으면 「동영상 열기」 썸네일에 마우스를 올려 보고, 30초마다 한 번은 눌러서 연다.
   - 이미지: googleusercontent나 `flow.google.com/asb/` 주소의 200px 넘는 새 이미지를 찾는다(0.5.0, 0.4.8). 세로 이미지를 우선한다.
   - 다른 작업이 이미 가져간 결과 주소(`claimed`)는 건너뛴다.
7. **받기**:
   - 이미지: 결과를 열고 「미디어 다운로드 → 1K 원본」을 누른다. 2K·4K는 크레딧이 들 수 있어서 1K만 쓴다(0.5.3). MAIN world의 `URL.createObjectURL`과 `a.click`을 갈고리로 걸어 1번만 가로챈다. Downloads 폴더에는 남지 않는다(0.5.1).
   - 이미지 가로채기에 실패하면 `asb` 주소 뒤에 `=s0`, `=w2160-h3840` 등을 붙여 가장 큰 그림을 받는다(0.5.8).
   - 영상: 페이지 fetch, 확장 fetch, CDP `Network.loadNetworkResource`(로그인 쿠키 포함) 순으로 시도한다. 50KB보다 작으면 실패로 본다.
8. **앱으로 보내기**: 조각으로 보내고 done 표시를 한 뒤 뷰어를 닫고 다음 사진으로 간다.

### 6.4 실패와 재시도
- **타임아웃**: 요청 후 8분(`JOB_TIMEOUT_MS`)이다. 0.5.5에서 6분으로 바꿨다가 같은 날 8분으로 되돌렸다. 확장 README에는 아직 「12분」이라고 적혀 있어서 코드와 다르다.
  - 결과 썸네일이 없으면 실패로 표시하고, 업로드 기록(sentAt, fileName)을 지운 뒤 다음 사진으로 넘어간다.
  - 결과가 있는데 못 가져왔으면 **전체를 멈춘다**. 크레딧을 더 쓰지 않으려는 것이다.
- **「문제가 발생했습니다 / Something went wrong」**: 「계속」이나 「다시 시도」를 2번까지 누르고, 그래도 안 되면 이 사진만 실패로 넘긴다(0.5.4).
  - 0.6.4에서 고친 점: 입력칸 안내문, 경고문, 「다시 시도」 버튼 글자가 대화의 마지막 3줄을 차지해서 실패 문구를 못 읽었다. 이 줄들을 걸러 내서 바로 반응하게 했다.
- **크레딧 부족**(「need N credits」, 「크레딧이 부족」): 남은 작업을 모두 실패로 표시하고, 크레딧 있는 계정으로 바꾸라고 알린다(0.4.6).
- **Flow가 질문만 하고 1분 넘게 진행이 없으면**: 사람에게 답해 달라고 한 번 알린다.
- **다음 「시작」 때**: 실패한 작업 중 sentAt이 있으면 running으로 되돌려 결과 찾기만 한다. fileName만 있으면 uploaded로 되돌려 요청부터 한다. 둘 다 없으면 queued로 되돌려 업로드부터 한다(background.js `panelAction`).
- **진단 복사**: 버튼 120개 이름, 영상 주소, 마지막 화면 글자 1,500자, 미디어 요청 URL을 클립보드에 담는다. 수강생이 개발자에게 보낸다.

### 6.5 버전 이력 (git log origin/main, 모두 12/10~12/12)
| 버전 | 바뀐 것 |
|---|---|
| 0.4.6 | 크레딧이 떨어지면 멈추고 설명 |
| 0.4.7 | 가족 이미지 작업: 가족 사진을 먼저 올리고 두 사진 이름을 요청에 적음 |
| 0.4.8 | 대화창에 작게 뜬 이미지 결과를 찾아 원본 크기로 받기 |
| 0.4.9 | 도우미를 새로 켜면 「만드는 중」을 풀어 「시작」으로 이어 가기 |
| 0.5.0 | `flow.google.com/asb/` 주소도 결과로 인정 |
| 0.5.1 | 다운로드 메뉴 1K 원본으로 받기(한 번만 가로챔) |
| 0.5.2 → 0.5.3 | 2K로 받다가 크레딧 걱정으로 1K로 되돌림. 영상 프롬프트에 부드럽고 고정된 카메라 |
| 0.5.4 | 「문제가 발생했습니다」면 「계속」 2번 시도 후 건너뜀 |
| 0.5.5 | 결과 없음 타임아웃(6분 → 8분), 다음 「시작」에 실패한 것만 처음부터 |
| 0.5.6 | 영상 요청은 3초, 무음 |
| 0.5.7 | 같은 사진과 종류는 대기열에 두 번 넣지 않음 |
| 0.5.8 | 이미지는 286px 미리보기 대신 큰 크기로, 다운로드 가로채기 보강 |
| 0.5.9 | 디버거 띠로 화면이 밀려 「거부」가 눌리던 문제: 먼저 붙이고 위치를 잼 |
| 0.6.0 | 크레딧 질문 중에는 Esc·닫기 금지, 거부류 버튼 제외 |
| 0.6.1 | 승인 선택지를 글자로 찾고 누르는 순간 위치를 다시 잼 |
| 0.6.2 | 확대된 화면에서 클릭이 아래로 밀리던 문제: 배율을 곱하지 않음 |
| 0.6.3 | 두 번째 사진부터 「올리지 못했어요」 문제: 새 주소로 판정, 입력칸 놓기·소재 추가 예비 경로 |
| 0.6.4 | 실패 문구를 바로 알아보고 「다시 시도」 |

- 사이트에서 받는 zip(`public/may-flow-helper.zip`)이 0.5.7에 머물러 있던 것을 12/12에 0.6.3으로 맞췄다.
- 「새 버전이 있어요」 알림은 `HELPER_NOTICE_VERSION`보다 낮은 버전에만 뜬다. 지금 이 값은 "0.0.0"이라 알림이 꺼져 있다(ms:src/lib/flow-helper-release.ts, HelperUpdateBanner.tsx).
- 확장을 짧은 기간에 18번 고쳤다. Flow 화면이 바뀌면 깨지기 쉽다는 뜻이다.

### 6.6 앱 쪽 버튼 (ms:ProductStep.tsx)
- 「대본에 쓰인 사진 선택 (N장)」: 대본 장면에 들어간 사진만 한 번에 고른다. 그다음 아래 버튼을 누른다.
- 「선택한 사진 N장 Google Flow로 영상 만들기」: 입력 사진은 `verticalPhotoDataUrl`로 focusX 기준 9:16으로 잘라서 보낸다. 프롬프트는 `asset.videoPrompt`에 `PHOTO_GUARD`를 붙이고, 없으면 템플릿 프롬프트를 쓴다.
- 「선택한 사진 N장 Flow로 고품질 이미지 만들기」: 모델은 Nano Banana Pro다. **언제나 원본(`preSeasonFile`)에서 시작한다**. AI를 거칠수록 화질이 흐려지기 때문이다. 프롬프트는 `buildSeasonPrompt`(계절, 실내, 사람 모드)를 쓴다. family 모드면 가족 사진을 `refImageDataUrl`로 함께 보낸다.
- 「검수 표시 N장 다시 만들기 (Flow)」: 이미지 다시는 Flow 이미지로, 영상만 다시는 Flow 영상으로 보낸다. 「영상만 Replicate로 다시」 버튼도 따로 있다. 고칠 점 칩의 영어 문장과 「Reviewer note (Korean): …」를 `Fix from review:`로 프롬프트 뒤에 붙인다. 오래된 화면의 자동 저장이 검수 표시를 되살리지 않게 회차(revision)를 비교한다.

### 6.7 Flow와 Replicate를 언제 쓰나
| | Google Flow | Replicate |
|---|---|---|
| 비용 | Flow 구독 크레딧. README 기준 사진 1장에 약 12크레딧, 울트라 계정 권장 | 건당 결제. Wan $0.05, Seedance $0.18, Kling $0.35(추정 가격표) |
| 품질 | 「고품질」 버튼. 3초 무음 영상, Nano Banana Pro 이미지 | Wan 480p 16fps에 30fps 보간을 함 |
| 자동화 | 확장 설치, Flow 로그인, 새 프로젝트 만들기, 패널 「시작」 버튼(반자동). 탭을 닫으면 안 됨 | 서버에서 끝까지 자동 |
| 쓰는 곳 | 기본 동선. 강의에서 Flow 도우미를 받으라고 안내함 | 키가 있을 때 버튼이 보임. 「영상만 Replicate로 다시」 |

### 6.8 시퀀스 다이어그램

```mermaid
sequenceDiagram
  participant U as 수강생
  participant App as 메이 화면(ProductStep)
  participant CA as content-app.js
  participant BG as background.js
  participant CF as content-flow.js
  participant F as Google Flow
  participant API as /api/.../clip 또는 flow-image
  U->>App: 사진 선택 → 「Flow로 영상 만들기」
  App->>App: 9:16 자르기(focusX)·프롬프트+검수 고칠 점
  App->>CA: postMessage flow-batch(jobs)
  CA->>BG: runtime.sendMessage flow-batch
  BG->>BG: 중복 제외 → storage.batch에 queued로 저장, Flow 탭 열기
  CA-->>App: job-accepted
  U->>F: 새 프로젝트 만들기(직접)
  U->>BG: 패널 「영상 만들기 시작」
  BG->>CF: generate
  loop 사진마다
    CF->>F: 파일 넣기/끌어다 놓기 (→ uploaded)
    CF->>BG: trusted-click/text (CDP Input.*)
    BG->>F: 진짜 클릭·글자 입력 → 보내기 (→ running)
    F-->>CF: 크레딧 질문
    CF->>BG: trusted-click 「프로젝트에서 항상 승인」
    loop 3초마다 최대 8분
      CF->>F: 새 video/img 찾기·썸네일 열기·오류 문구 검사
    end
    alt 이미지
      CF->>BG: hook-download → MAIN 갈고리
      CF->>F: 「미디어 다운로드 → 1K 원본」 클릭
    else 영상
      CF->>BG: fetch-video (필요시 CDP Network.loadNetworkResource)
    end
    CF->>BG: video-chunk ×N (base64 768KB)
    BG->>CA: video-chunk + clipUrl/label
    CA->>App: video-result / image-result (ArrayBuffer)
    App->>API: POST FormData → asset.videoFile 또는 사진 교체
    CF->>BG: job-update done
  end
  BG->>BG: 전부 끝나면 디버거 떼기, 성공/전체 로그
```

### 6.9 우리(Replicate만 씀)에 Flow를 붙인다면
- **필요한 것**:
  - 크롬 확장 하나(MV3). 권한은 debugger, scripting, storage, tabs, sidePanel이 필요하고, 호스트 권한에 우리 도메인을 넣는다.
  - 앱 다리: `postMessage`와 jobId 규약.
  - 결과를 받을 곳: 우리는 서버 저장이 없으므로 `TravelPhoto` 클립 Blob을 IndexedDB에 바로 넣으면 된다. maystudio보다 간단하다.
  - 9:16 자르기와 프롬프트 가드: Top 7의 1번, 6번과 공유한다.
  - 확장 배포와 버전 알림: zip 받기, 개발자 모드 설치 안내.
- **그대로 옮길 수 있는 파일**: ms:extensions/may-flow-helper 전체, src/lib/client/flow-helper.ts. 다만 Flow 화면 선택자가 추측 방식이라 우리가 따로 유지보수해야 한다. maystudio는 사흘 동안 18번 고쳤다.
- **위험**:
  1. **Google 약관**: 확장 README가 직접 「화면 자동 조작이라 Google 이용약관에 걸릴 소지가 있습니다」라고 적어 두었다. 계정 정지 위험은 수강생 본인 계정이 진다.
  2. **비공식 자동화**: `chrome.debugger`로 사람 입력을 흉내 내야 Flow가 반응한다. 화면이 바뀌면 바로 깨지고, 실수로 「거부」가 눌리거나 Ctrl+A로 사진이 휴지통으로 가는 사고가 실제로 있었다. 디버거 띠(「…디버깅을 시작함」)가 뜨는 것도 사용자를 불안하게 한다.
  3. **크레딧**: 승인을 자동으로 눌러서 사람 확인 없이 크레딧이 나간다. 결과를 못 가져오면 멈추게 해서 이중 과금을 막았지만, 실패한 생성에도 크레딧이 들 수 있다(추정).
  4. **보안 확인**: reCAPTCHA는 우회하지 않고 사람에게 넘긴다. 우리도 같은 원칙을 지켜야 한다.
- **권장**: 당장은 Replicate 품질 보강(9:16 입력, 보간, 프롬프트 가드)을 먼저 한다(Top 7의 3번). Flow는 수강생이 원할 때만 쓰는 선택 확장으로 두고, 약관 위험 고지와 「승인 자동 클릭 끄기」 옵션을 붙여 실험하는 정도가 적당하다.
