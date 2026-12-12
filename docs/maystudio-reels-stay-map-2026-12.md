# maystudio "오늘 터진 릴스"·숙소 지도 분석과 이식 (2026-12-13)

출처: `C:/Users/a/Downloads/maystudio/maystudio` origin/main `8cb9f02` (읽기만 함, `git show`).
이식한 파일: `lib/travel-shorts/reels.ts`, `lib/travel-shorts/reel-collector.ts`, `app/api/shotform/travel-shorts/reels/route.ts`, `tests/quality-gates/travel-reels.test.ts`.

## 1. 큰 그림 — 데이터가 두 군데서 온다

| 화면 | 실제 출처 | 갱신 |
|---|---|---|
| 반응 랭킹(숙소별 누적 조회수) | **메이의 숙소여행지도**(별도 사이트 `https://may-map.pages.dev`, 저장소에 없음) `GET /api/studio-map` | 지도는 매일 아침(~8시)·점심 뒤 다시 만들어짐. 스튜디오 서버는 30분 캐시 |
| 숙소 지도 탭 | 같은 지도 `GET /api/studio-map?format=map` 의 `hotels`(원본 줄) | 같음 |
| 🔥 오늘 터진 릴스 탭 | 같은 지도의 `hot` (지도 쪽 수집기가 계산) | 같음 |
| (예비) 스튜디오 자체 수집기 | 메타 Business Discovery API | 서버가 1시간마다 확인, 설정 간격(기본 3시간, 1~24)마다 수집 |

중요: 배포된 maystudio 는 **자기 수집기를 쓰지 않는다**. `src/app/api/travel-map/route.ts` 가 지도 HTML 의
`fetch("/api/reels/hot")` 줄을 정규식으로 지워 버린다 ("The studio does not collect reels itself: never let /api/reels/hot replace the map's list").
즉 "오늘 터진 릴스" 숫자는 지도 사이트가 만든 것이고, 스튜디오 안 `reels.ts` 는 같은 계산을 하는 **사본**(같은 `HotFeed` 모양)이다.
지도 사이트 소스는 이 저장소에 없으므로, 지도 쪽 수집 방식은 `reels.ts` 와 같다고 **추정**한다(출력 칸 이름·떡상 기준이 1:1로 같음).

## 2. 필요한 키 (값은 적지 않음)

| 이름 | 쓰는 곳 | 비고 |
|---|---|---|
| `MAYMAP_STUDIO_KEY` | 지도 사이트 `/api/studio-map` 의 `x-studio-key` 헤더 | 메이 쪽이 발급. maystudio `src/lib/server/map-site-key.ts` 에 사이트용 키가 **코드에 하드코딩**돼 있음 — 남의 자격증명이므로 복사·사용 금지 |
| `MAYMAP_URL` | 지도 주소 (기본 `https://may-map.pages.dev`) | |
| `NEXT_PUBLIC_MAYSTUDIO_WEB` | 웹사이트판이면 브라우저가 지도 대신 자기 서버 `/api/stay-map` 을 부름 | |
| 설정값 `metaToken`, `metaAppId`, `metaAppSecret`, `igUserId`, `reelAccounts`, `reelIntervalHours`, `metaTokenRefreshedAt` | 자체 수집기 | 환경변수가 아니라 설정 화면(데이터 파일)에 저장 |

우리 앱 `.env.example` 에는 메타·인스타·MAYMAP 키가 없다. 있는 것은 `TIKHUB_API_KEY`(설정 화면 저장 키 우선, `lib/wings-shopping-v2/tikhub-key.ts`).
→ 이식본은 **TikHub 키를 그대로 재사용**하는 길을 기본으로 넣었다 (아래 4절).

## 3. 알고리즘 (그대로 옮김)

### 3-1. 수집 (`src/lib/server/reel-collector.ts`)
- 메타 Graph API(버전 없음, 앱 기본 버전) `GET /{igUserId}?fields=business_discovery.username({계정}){media.limit(25){id,caption,permalink,timestamp,media_product_type,like_count,comments_count,view_count,thumbnail_url}}`
  - `thumbnail_url` 을 거부하는 계정이 있어 실패하면 그 칸 없이 다시 요청.
  - 계정 한 개당 최근 25개 게시물. 공개 비즈니스/크리에이터 계정만 조회 가능.
- 연결: `GET /me/accounts?fields=instagram_business_account{id,username}` 로 내 인스타 프로페셔널 계정 id(`igUserId`)를 찾음.
- 토큰 갱신: 마지막 갱신 후 30일이 지나고 앱 id/secret 이 있으면 `oauth/access_token?grant_type=fb_exchange_token` 으로 60일짜리 새 토큰.
- 오류: 코드 190 = 토큰 만료, 4/17/32/613 = 호출 한도. 메시지에 "만료|한도"가 들어가면 나머지 계정은 건너뜀(어차피 다 실패).
- 동시에 여러 번 불려도 한 번만 실행(`running` 프로미스 공유).
- 저장: `data/reels.json` (`ReelStore`), 수집 1회마다 `runs+1`, `lastRun`, 실패 계정 목록, 전부 실패하면 `lastError`.

### 3-2. 저장 규칙 (`src/lib/reels.ts`)
- `media_product_type` 이 있고 `REELS` 가 아니면 버림. 퍼머링크에서 릴스 코드를 못 뽑거나, 게시 시각이 없거나, `view_count` 가 숫자가 아니면 버림.
- 릴스마다 스냅샷 `[수집시각, 조회, 좋아요, 댓글]` 을 쌓음. 최대 **60개**(오래된 것부터 버림).
- 캡션은 공백 정리 후 140자까지.
- 게시 후 **14일** 지난 릴스는 삭제.

### 3-3. "잘 터지는" 판정과 정렬 (`computeHot`) — 공식 원문
- 대상: 게시 후 **72시간 이내** 릴스만.
- `age` = (지금 − 게시시각) / 1시간, 소수 1자리.
- `ph`(시간당 조회) = `Math.round(v / Math.max(age, 0.5))` — **정렬 기준(내림차순)**.
- `d24`/`c24`(24시간 증가): 24시간 전 시점 이전의 마지막 스냅샷과 비교한 증가량. 게시된 지 24시간이 안 됐으면 현재 값 전체. 비교할 스냅샷이 없으면 `null`.
- `x`(계정 평소 대비) = 현재 조회 / **같은 계정에 저장된 모든 릴스 최신 조회수의 중앙값**, 소수 1자리. 중앙값 0 이면 `null`.
- `dp`(직전 수집 대비 증가) = 현재 조회 − 직전 스냅샷 조회, `dph` = 두 스냅샷 사이 시간(시간).
- **떡상(`boom`)**: `(d24 ?? 0) >= 100_000 || (c24 ?? 0) >= 1_000` — "within 24 hours, 100k views or 1,000 comments" (사용자 기준 2026-10-13).
- 화면 단계(`public/travel-map.html` tierTag): 떡상 → 아니면 `v >= 50000 || cm >= 500` 인기 → `v >= 30000 || cm >= 300` 추이대기. (인기·추이대기는 24시간 증가가 아니라 **누적** 값)
- 지도 숙소 목록 배지(topTier, 누적 절대값): 조회 10만 또는 댓글 1,000 = 떡상 / 5만·500 = 인기 / 그 외 추이대기.
- 터진 릴스 탭 정렬 선택지: 시간당 조회(ph, 기본) / 계정 평소 대비(x) / 24시간 증가(d24) / 직전 수집 대비(dp) / 댓글(cm). "떡상만" 체크박스.
- 숙소 연결(`h`): 캡션에서 공백·`·`·괄호를 지우고 소문자로 만든 뒤, 같은 방식으로 줄인 지도 숙소 이름(4자 이상)이 들어 있으면 그 숙소. 정확히 일치만 ("shortcut: exact name only; AI matching if this misses too often"). 지도는 `boom && h` 인 숙소를 지도에서 강조.
- 시각 표기는 KST(`MM-DD HH:mm`, 수집 시각은 연도 포함).

### 3-4. 갱신 주기
- maystudio `src/instrumentation.ts`: 서버 시작 30초 뒤 한 번, 그 뒤 **1시간마다** `collectIfDue()`. 설정 `reelIntervalHours`(기본 3) − 1분이 지났으면 수집. `MAYSTUDIO_NO_JOBS` 가 있으면 끔(개발 서버).
- 수동: 설정 화면 "지금 수집" → `POST /api/reels/collect`. 상태는 `GET /api/reels/collect`.
- 지도 사이트: 매일 아침 ~8시·점심 뒤 재생성 (주석 기준). 스튜디오는 30분 캐시.

### 3-5. 숙소 지도/랭킹 만들기
- 원본 = 지도 HTML 안의 `let DATA = [...]` 한 줄짜리 배열. 숙소 한 줄 칸: `n` 이름, `r` 지역, `p` 시도, `t` 종류, `ch` 다룬 채널 수, `k` 게시 횟수, `v` 릴스 목록(`u` 링크, `d` 날짜, `vw` 조회, `cm` 댓글, `lk` 좋아요, `l` 라벨, `s` 조회수 없을 때 "N배" 값, `c` 채널), `c` 쿠팡 상품 번호.
- `scripts/extract-stay-map.py`: 링크(`u`) 있는 릴스만 → 숙소별 `reels`=개수, `views`=조회 합, `comments`=댓글 합, `latest`=가장 최근 날짜, `topReel`=조회 최대 릴스 → **누적 조회수 내림차순**. 이식본 `staysFromMapRows()`.
- 실시간판 `stay-map-live.ts`: `GET {MAYMAP_URL}/api/studio-map` (헤더 `x-studio-key`, 10초 제한) → `stays`. 같은 지도의 `format=map` 줄에서 `n→c` 로 쿠팡 링크 `https://trip.coupang.com/tp/products/{c}` 를 붙임. 링크가 하나도 없는 목록은 30분 보관하지 않음(직전 링크 있던 목록 재사용). 실패하면 캐시 → 번들 사본(`src/lib/data/stay-map.json`, 약 730KB, `topReel.tx`(대표 릴스 대본)·`coupangUrl` 포함).
- 쿠팡 링크로 숙소 찾기: 상품 번호 일치 우선, 없으면 이름 정규화(앞의 `[지역]` 접두 제거, 공백·괄호·기호 제거) 후 4자 이상 서로 포함.
- 랭킹 화면(`StayRanking.tsx`) 정렬: 조회수순 / 최근 뜬 순(`latest` 내림, 동률이면 조회) / 여러 채널 순. "떠오르는 중" = 데이터 안 가장 최근 날짜로부터 **21일 이내**. 클라이언트(`use-map-stays.ts`)는 번들 사본을 먼저 보여 주고 `/api/stay-map` 결과로 교체, 쿠팡 링크 없는 숙소는 뺌(전부 없으면 그대로).
- 지도 사이트 정렬: 최근 업로드 / 다룬 채널 / 게시 횟수 / 반응 좋았던 순(가장 많이 본 릴스의 조회수, 동률이면 댓글·채널).
- 숙소를 고르면(`productFromMapStay`) 이름·지역(특별시/광역시 등 접미 제거)·종류·대표 릴스 대본(`topReel.tx` 1500자까지 `refScript`)·쿠팡 링크를 채움. 릴스 수치는 대본 AI 에 사실로 넘기지 않음("릴스 11개 합쳐 469만…"이라고 쓰는 문제 때문).

### 3-6. AI 프롬프트
이 기능(수집·점수·숙소 연결)에는 **AI 프롬프트가 없다**. 숙소 연결도 문자열 포함 검사뿐이다.
`benchmark-reels-2026-11.md` 의 대본 예시(허지니·런비 Ver1/Ver2)는 대본 생성 프롬프트용이며 이 알고리즘과 무관.
(`stay-ideas.ts` 는 2026-10 키트의 겨울 숙소 20곳 고정 목록 — 수집과 무관한 정적 데이터.)

## 4. 우리 앱 이식본

- `lib/travel-shorts/reels.ts` — `reels.ts` 원문 + `hotTier`(화면 단계), `stayMatcher`(캡션→숙소), `mediaFromTikhub`/`tikhubItems`(TikHub 응답 변환), `staysFromMapRows`(extract-stay-map.py). 순수 함수, `@/` import 없음.
- `lib/travel-shorts/reel-collector.ts` — 서버 전용. 소스 선택: `TRAVEL_REELS_META_TOKEN`+`TRAVEL_REELS_IG_USER_ID` 가 있으면 메타 Business Discovery(무료, 원본과 동일), 없으면 **TikHub** `GET /api/v1/instagram/v2/fetch_user_reels?username=`(공개 OpenAPI 문서상 0.002 USD/요청, 계정당 1요청). 저장 `data/travel-reels.json`. 지도 사이트는 `MAYMAP_STUDIO_KEY` 가 있을 때만(`format=map` 한 번으로 줄+hot 을 받고 랭킹은 직접 집계).
- `app/api/shotform/travel-shorts/reels/route.ts`
  - `GET ?view=hot`(기본): 우리 수집 → 없으면 지도 hot → 없으면 빈 목록. 응답 `from: collector|map|none`.
  - `GET ?view=stays`: 지도 최신 랭킹 또는 `null`.
  - `GET ?view=status`, `GET ?view=cron`(크론, 간격 지났을 때만 수집).
  - `POST {action:"collect", accounts?}`, `POST {action:"connect"}`. 수집·크론은 `CRON_SECRET` 또는 개발 모드에서만(유료 호출 방지).
- 원본과 다른 점: 메타 토큰 자동 갱신은 뺌(환경변수는 서버가 다시 쓸 수 없음 — 60일마다 손으로 교체). 계정·간격은 설정 화면 대신 `TRAVEL_REELS_ACCOUNTS`, `TRAVEL_REELS_INTERVAL_HOURS`.

### 확인 안 된 것
- TikHub 응답의 정확한 칸 이름은 문서에 예시가 없어 인스타 비공개 API 관례(`code`, `taken_at`, `play_count`/`ig_play_count`, `comment_count`, `like_count`, `caption.text`, `image_versions2`)로 맞췄다. 실제 호출은 하지 않았다(유료). 첫 수집 뒤 `status.reels` 가 0 이면 응답 모양부터 확인.
- Vercel 에서는 `data/` 파일이 남지 않는다. 배포판에서 수집하려면 저장소를 Supabase/GCS 로 옮겨야 한다.
- 지도 사이트(may-map)의 수집 로직 원본은 볼 수 없었다.
