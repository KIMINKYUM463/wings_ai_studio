# maystudio 사진·영상·소리 쪽 로직·프롬프트 분석 (2026-12)

출처: maystudio `origin/main` 8cb9f02 (읽기 전용으로 `git show` 해서 봄). 영어 프롬프트는 원문 그대로 옮겼다.
옮겨 온 코드: `lib/travel-shorts/may/` (기존 파일은 고치지 않음), 테스트: `tests/quality-gates/travel-may-media.test.ts`.

## 0. 한눈에 보기

| 단계 | maystudio 파일 | 언제 부르나 | 모델 | 우리 쪽 |
|---|---|---|---|---|
| 사진 분류 | `server/photo-classify.ts` (`classifyPhotos`) + `photo-groups.ts` (`applyPhotoClasses`) | 사진 가져오기/「AI 분류」 버튼 (`assets/classify` 라우트, `photo-pick.ts`) | 비전: Gemini(`settings.geminiModel`, 기본 `gemini-3.5-flash`) 먼저, 없으면 OpenAI(`settings.openaiModel`, 이미지 `detail: low`, gpt-5/o 계열이면 `reasoning_effort: low`). 원본 사진을 그대로 base64(4MB 넘으면 건너뜀) | route.ts `CLASSIFY_SYSTEM` (role·note·hook·focus·motion 한 번에), gpt-4o-mini 먼저 → gemini-2.5-flash |
| 세로 자르기 중심 | `server/photo-focus.ts` (`ensureFocusX`) | 영상화·계절 이미지 직전, 사진당 한 번 묻고 저장 | 같은 비전, 사진 1장 768px | 분류 때 `focus` 로 이미 받음 (`TravelPhoto.focusX`) |
| 줄↔사진 맞추기 | `server/shot-match.ts` (`matchShotsByVision`) | 대본 생성 직후 (`script/route.ts` 93행) | 같은 비전, 사진 512px JPEG q70 최대 20장 | **없음** → `may/shot-match.ts` |
| 사진별 영상 프롬프트 | `server/photo-prompts.ts` (`writePhotoPrompts`) | shot-match 바로 다음 (`script/route.ts` 101행) | 같은 비전, 512px | 분류 때 줄과 상관없이 `motion` 한 줄 → `may/photo-prompts.ts` |
| 영상 프롬프트 조립 | `script/video-prompts.ts` (`finalVideoPrompt`/`buildVideoPrompt`) + `server/animate-asset.ts` | 「AI 영상 만들기」 | Replicate i2v: 기본 `wan-video/wan-2.2-i2v-fast`, `bytedance/seedance-1-lite`(720p, 9:16, 5초), `kwaivgi/kling-v2.5-turbo-pro`(5초 + `negative_prompt`) | `animate.ts` 의 `travelMotionContract` + `seedance-1-pro-fast` → `may/video-prompts.ts` |
| 30fps 보간 | `server/video-smooth.ts` (`smoothClip`) | 클립 받자마자 (`attachClip`) | ffmpeg `minterpolate` (무료) | VM 렌더에서 `fps=30` 로 프레임 복제만 |
| 계절 이미지 | `script/season-prompts.ts` + `server/season-asset.ts` | 사진을 계절 9:16 이미지로 바꾼 뒤 그걸 영상화 | `gemini-nano-banana-2.1`(Gemini API, `aspectRatio 9:16`), 없으면 Replicate `google/nano-banana` | **없음** → `may/season-prompts.ts` (재료만) |
| TTS 무음 자르기 | `server/audio-trim.ts` + `server/tts.ts` | 줄마다 TTS 직후 | ffmpeg `silencedetect` → `atrim` | `mergeAudioUrlsToWavBlobUrl` 의 `trimBufferSilence`(표본 하나라도 넘으면 소리) → `may/audio-trim.ts` |

## 1. 사진 분류 (photo-classify.ts)

언제: 사진을 넣은 뒤 분류 버튼, 또는 가져오기 때 자동(`photo-pick.ts`). 결과를 `applyPhotoClasses` 로 **water → signature → room → other 순, 같은 그룹 안에서는 score 높은 순**으로 다시 정렬한다. 사용자가 직접 쓴 라벨은 유지하고 「전경·기본·객실…」 같은 막연한 라벨만 AI 라벨로 바꾼다. 「객실: 스위트」 라벨인데 AI가 room 이 아니라고 보면 AI 이름으로 바꾼다.

프롬프트 원문 (사진마다 앞에 `index N` 텍스트):

```
너는 숙소 릴스 편집자다. 아래 사진들은 한 숙소의 공식 사진이고, 순서대로 index 0부터 번호가 붙어 있다.
각 사진마다 다음을 정해라.
- label: 사진에 보이는 것을 8자 이내 한국어로 구체적으로. 예: 야외수영장, 실내수영장, 노천탕, 객실 자쿠지, 히노끼 욕조, 침실, 거실, 오션뷰 객실, 외관, 야경, 로비, 조식, 정원, 바베큐장, 미디어아트
- group: water(수영장·스파·온천·노천탕·자쿠지·욕조 등 물이 보이는 시설) / signature(이 숙소에만 있는 볼거리: 뷰, 독특한 건축·인테리어, 정원, 야경, 체험 공간) / room(침실·거실·주방 등 객실 내부) / other(로비·입구, 주차장, 복도, 간판·표지판, 지도, 차량, 주류·브랜드 로고가 크게 보이는 사진, 사람 얼굴 클로즈업 등 숙소 영상에 쓰면 안 되거나 매력 없는 사진)
- 숙소 이름·로고 글자가 읽히는 사진(간판, 로고가 걸린 외관, 로고 벽, 로고 컵·어메니티)은 무조건 group other, score 1. 숏폼에는 상호를 보여 주지 않는다.
- place: indoor(지붕 아래 건물 안: 침실·거실·욕실·실내 욕조·실내수영장·로비·식당·복도) / outdoor(외관·전경·항공·마당·정원·테라스·발코니·노천탕·야외수영장·바다·산책로). 창밖이 보여도 방 안에서 찍었으면 indoor.
- score: 1~5. 릴스 첫 화면에 나왔을 때 스크롤을 멈추게 할 정도. 선명하고 화려하고 사람이 가고 싶어지면 5, 흐리거나 평범하면 1.
사진에 없는 것을 지어내지 마라. 반드시 다음 JSON만 출력: {"photos":[{"index":0,"label":"...","group":"water","score":4,"place":"outdoor"}]}
```

함께 쓰는 규칙 (`photo-groups.ts`):
- 7컷 공식 = water 3 + signature 2 + room 2, 물 먼저.
- AI 영상은 돈이 들어서 water 3장 + signature 2장만 자동으로 움직인다 (`ANIMATE_PICKS`, `animateTargets`).
- 숙소 사실이 2~3개뿐이면 water·signature 사진 라벨로 최대 6개까지 채운다 (`featuresFromPhotos`, 「외관·전경·계단·입구·복도·주차·로비·대표·부대시설」은 약한 라벨이라 제외).

우리와 다른 점:
- 우리 `CLASSIFY_SYSTEM` 은 6역할(water/hero/room/unique/food/around)·hook 1~10·focus·motion 을 한 번에 받는다. 우리에게 없는 것: **로고·상호가 읽히는 사진은 최하점(other)**, **indoor/outdoor (place)**, 로비·주차장·복도 같은 「쓰면 안 되는 사진」 칸. 우리는 이런 사진도 around 로 들어가 7컷에 뽑힐 수 있다.
- 우리 motion 은 분류 때 대본 없이 쓰고 「slow drone-like push-in」을 예로 든다. maystudio 는 12/10 이후 drone 금지, push-in 은 3분의 1까지 (5절).

## 2. 세로 자르기 중심 (photo-focus.ts)

언제: 영상화(`animate-asset.ts`)·계절 이미지(`season-asset.ts`) 직전. 가로/세로 > 9/16 + 0.02 인 사진만, 한 번 묻고 `asset.focusX` 에 저장. 실패하면 0.5. 그다음 `crop916(bytes, focusX)` 로 9:16 으로 잘라 **모든 i2v 모델에 세로 사진을 보낸다** (Seedance 가 aspect_ratio 를 무시하고 4:3 사진을 가로 영상으로 돌려준 일 때문, 12/11).

```
This hotel photo is labelled "${label}". It will be cropped to a narrow vertical 9:16 strip (full height, about a third of the width) for a phone video.
Choose where the strip should be so the main subject named in the label (for example the bath or pool itself, the bed, the view) stays inside it as completely as possible and looks centred. Prefer the subject over pillars, walls or empty garden.
Answer only JSON: {"x":0.42} where x is the horizontal centre of the strip, 0 = left edge, 1 = right edge.
```

우리: 분류 때 `focus` 를 같이 받고 `photoToVerticalDataUrl(blob, focusX, 960)` 로 잘라 보낸다. 이미 같은 일을 하므로 옮길 것 없음 (차이: 우리는 여러 장 한 번에 low detail 로 판단 → 정확도는 사진 1장 768px 보다 낮을 수 있음).

## 3. 줄↔사진 맞추기 (shot-match.ts)

언제: AI 대본을 쓴 직후, 사진 설명 프롬프트보다 먼저. 실패해도 대본은 그대로 (`console.error("[shots]")`). 비전 키가 없거나 숙소 사진이 2장 미만이면 건너뜀. 사진은 512px JPEG q70 (20장을 한 요청에). 참고 대본(refScript)이 있으면 첫 사진(커버)도 AI가 고르고(`freeCover`), 없으면 첫 장면 사진이 커버로 고정.

왜: 숙소 사이트 사진 이름이 「CAVERN」「SHADE」 같은 브랜드 말이라 이름으로 맞추면 목록 순서대로 나눠졌다. 메이 12/10: 「방 두 개 잡지 마세요」 줄 밑에 호텔 간판 사진이 나옴.

```
You edit a short Korean travel reel. The photos are labelled "index N" (N = photo number).
Their listing names, which may be vague brand words, are: ${names}
Below are the script lines in order, each with how many photo cuts it needs ("cuts").
For every line pick exactly that many photo numbers whose CONTENT matches what the line says
(e.g. a line about an outdoor bath gets bath photos, a line about the room gets room photos, a line about
the exterior or location gets exterior/view photos). Trust what you see over the names.
${cover >= 0 ? `The first line's first photo is fixed: photo ${cover} (it is also the cover). Start that line's list with ${cover}.` : `The first line's first photo is the reel's cover: pick the photo that best SHOWS what the first line sells (e.g. "don't book two rooms" → the room/beds photo).`}
Never pick a photo where the stay's name, logo or sign text is readable, unless there is no other photo.
Use each photo at most once overall when there are enough photos; never the same photo twice in a row.
Different photos of the SAME spot (the same bath, pool, room or building from another angle or another time of day)
count as the same picture: never put two of them in one line or in lines next to each other — the viewer sees a repeat.
Prefer a different place for each cut (e.g. outdoor bath → indoor spa → room → breakfast).
Lines:
${lines}
Output JSON only: {"scenes":{"<id>":[photo numbers in order]}}
```

- `lines` = `- id "<scene.id>" (cuts <1+extra 수>): <narration 또는 caption, 공백 정리>`
- `names` = `0=<label 또는 ?>, 1=…`
- 답은 `applyPicks`(순수 함수)로 적용: 장면 컷 수 유지, 없는 번호 버림, 한 장면 안 연속 같은 사진 금지, 모자라면 원래 사진으로 채움, 첫 장면 커버는 고정.

우리와 다른 점: 우리는 「장면 수 = 사진 수, 사진 순서대로」 대본을 쓴다(SCRIPT_SYSTEM). 그래서 줄이 이미 그 사진을 보고 쓴 것이라 효과는 원본보다 작다. 그래도 얻는 것: ① 첫 줄(훅)이 파는 것을 가장 잘 보여 주는 사진을 커버로(freeCover), ② **같은 장소 다른 각도 사진이 이웃 장면에 붙지 않게**, ③ 로고·간판 사진 피하기. 우리 장면은 1컷이라 `applyTravelPicks` 가 원본 applyPicks 위에 「앞 장면과 같은 사진 금지, 이미 쓴 사진은 되도록 안 씀」을 더한다.

## 4. 사진별 영상 프롬프트 (photo-prompts.ts)

언제: shot-match 바로 다음, 대본 생성 안에서. 장면 순서대로 쓰이는 사진(중복 제거)과 그 사진 밑 대본 줄(120자)을 같이 보낸다. 결과는 `asset.videoPrompt`. 실패하면 고정 문장(5절)이 남는다.

왜: 예전엔 9개 고정 문장 중 하나(대부분 「locked-off tripod」)였는데 타임랩스처럼 보이고 커튼·나무가 흔들렸다 (메이 12/10).

```
You write image-to-video prompts for a 9:16 Korean travel reel. Each photo is labelled "index N".
For every photo listed below, write ONE short English motion sentence for a 4-second clip made from that photo.
Photo → the script line it plays under:
${lines}

Rules:
- Exactly one camera move per photo, chosen from: slow push-in, slow truck sideways, slow orbit, slow rise up (pedestal / crane up), slow pull-back, slow tilt down, slow pan, or "locked-off" (camera still).
- Use "locked-off" ONLY when something in the photo moves by itself: steam, flowing or rippling water, fire, waves, falling snow or rain. Then describe that motion. Otherwise the camera MUST move visibly for the whole 4 seconds (a still camera on a still photo looks like a timelapse).
- Vary the moves across the reel: "push-in" for at most one third of the photos, and never the same move on two photos in a row (in the order listed).
- Aerial/exterior/building photos: start with "Aerial view," or "Exterior view," and make the move visible for the whole clip ("for the whole 4 seconds, one continuous shot").
- Room/indoor photos: add "curtains completely still, no wind".
- Show what the script line sells (e.g. a line about the loft beds → move so both beds stay in view).
- Never: falling leaves or petals, floating particles, timelapse, drones, cars, people appearing, text.
- Keep each sentence under 35 words. Describe only what is visible in the photo.
Output JSON only: {"prompts":[{"index":0,"move":"slow truck sideways","prompt":"..."}]}
```

(`lines` = `- index N (<label 또는 photo>): <줄>`)

우리와 다른 점 (가장 큰 차이):
| | maystudio | 우리 (CLASSIFY_SYSTEM motion) |
|---|---|---|
| 언제 | 대본 뒤, 줄을 보고 | 분류 때, 대본 없이 |
| 카메라 | 7가지 중 하나, 리일 전체에서 섞음, push-in ≤ 1/3, 연속 같은 움직임 금지 | 사진마다 따로, 섞기 규칙 없음 |
| 정지 카메라 | 스스로 움직이는 것(김·물·불·파도·눈비)이 있을 때만 | 「사진에 있는 것만 움직인다(커튼·조명·나무·구름)」 → 커튼이 움직여도 된다고 읽힘 |
| 금지 | 낙엽·꽃잎·떠다니는 입자·타임랩스·드론·차·사람 등장·글자 | 사람·물건 추가만 금지, 예시가 「drone-like push-in」 |
| 실내 | "curtains completely still, no wind" 필수 | animate.ts 계약에 「curtains stay still」 있음 |

## 5. 영상 프롬프트 조립 (video-prompts.ts + animate-asset.ts + replicate.ts)

조립 순서 (`startAssetAnimate`):
1. 사람: 사진이 「우리 가족」이거나 라벨에 사람·가족·커플… 이 있으면 `withPeople`.
2. `asset.videoPrompt`(4절)가 있고 사용자가 템플릿을 직접 안 골랐으면 `finalVideoPrompt(videoPrompt, people)` = **움직임 한 줄 + PHOTO_GUARD + (SAME_PEOPLE | NO_PEOPLE)**.
   없으면 `buildVideoPrompt(type, people)` = **고정 움직임 문장 + (SAME_PEOPLE | NO_PEOPLE) + KEEP_SCENE**. type 은 라벨 정규식 → 그룹(water→hotspring, room→interior) → still.
3. 검수에서 다시 만들기면 고칠 점 버튼(영어) + 메모(LLM 번역) → `${base} Fix from review: ${fix}`.
4. 사진을 focusX 로 9:16 자름 → Replicate. Kling 이면 `negative_prompt: NEGATIVE_PROMPT`, duration 5. Seedance 는 `resolution 720p, aspect_ratio 9:16, duration 5`. Wan 은 `{image, prompt}` 만.
5. 받은 클립을 `smoothClip` 으로 30fps 보간 후 저장.

고정 문장 원문:

```
KEEP_SCENE =
Single continuous shot from the very first frame, no cuts, no scene change. Preserve the exact shape, size, position and perspective of every building, wall, roof, window, door, furniture, bed, bathtub and object. Rigid structures never bend, warp, melt, stretch, wobble or morph; straight lines stay perfectly straight; nothing appears or disappears. Only the soft natural elements named above move, subtly and slowly. Photorealistic, same lighting and colours as the photo.

NO_PEOPLE = No people appear.
SAME_PEOPLE = Same people throughout the clip, do not change face, hair, age or clothing; no new people appear; everyone stays the same Korean (East Asian) person as in the image, never a foreigner.

PHOTO_GUARD =
One continuous shot from the very first frame, no cuts. Smooth, steady camera like a gimbal or dolly: no shaking, no bobbing, no wobble. Indoors no snow or rain falls inside; weather only outside the windows. Keep the photo exactly as it is: same layout, shapes and colours; straight lines stay straight; no added people, buildings, objects or text.

NEGATIVE_PROMPT (Kling 만) =
morphing, warping, melting, bending walls, distorted buildings, distorted furniture, wobbling lines, new objects, extra people, face change, text, watermark, blur, flicker
```

유형별 고정 움직임 (PROMPT_TYPES, 라벨 정규식으로 고름):

| id | 라벨 정규식 | motion |
|---|---|---|
| hotspring | 온천·노천·탕·스파·자쿠지·히노끼·욕조 | Locked-off tripod shot, camera does not move; soft steam rises slowly from the hot water and the water surface ripples gently. |
| pool | 수영장·풀·pool·워터파크 | Locked-off tripod shot, camera does not move; the pool water ripples gently and sunlight sparkles softly on the surface. |
| night | 야경·밤·night·조명·루프탑 | Locked-off tripod shot, camera does not move; the lights twinkle softly and a few clouds drift slowly across the night sky. |
| fire | 바비큐·바베큐·bbq·그릴·숯불·화로·불멍·캠프파이어·벽난로 | Static close shot; the charcoal glows and pulses red, small flames flicker and light smoke rises. |
| kiln | 참숯·가마·찜질·사우나 | Static close shot; the charcoal pile glows and pulses red, small flames flicker across the top. |
| food | 조식·음식·식사·레스토랑·요리·디저트·food·breakfast | Static close shot; light steam rises from the hot food, the sauce glistens and the cold drink bubbles softly. |
| interior | 객실·침실·방·실내·거실·욕실·room·bed·침대·온돌·다다미 | Almost static camera with an extremely slow, barely noticeable push-in; the sheer curtain sways very gently and daylight shifts softly on the floor. |
| view | 전경·외관·건물·입구·마당·정원·한옥·exterior | Almost static camera with an extremely slow, barely noticeable push-in; leaves on the trees sway gently in the breeze and clouds drift slowly. |
| nature | 풍경·바다·오션·뷰·산·숲·설경·계곡·노을·해변·view | Almost static camera with an extremely slow, barely noticeable push-in; the trees sway gently in the breeze and the clouds drift slowly across the sky. |
| still | (없음) | Locked-off tripod shot, camera does not move; only the light and shadows shift very slightly, like a living photograph. |

사람 정규식: `사람|인물|가족|커플|아이|부모|친구|모델`.

우리 `animate.ts` 와 비교:
- 이미 같음: PHOTO_GUARD 의 「One continuous shot… gimbal or dolly… Indoors no snow or rain…」 문장, 세로 9:16 focusX 자르기, 검수 고칠 점 버튼(`review-fixes.ts`).
- 우리에게 없음: ① KEEP_SCENE 의 **휘어짐 금지 목록**(bend, warp, melt, stretch, wobble, morph · 침대·욕조까지 이름으로), ② SAME_PEOPLE 의 **「같은 한국인, 외국인 금지」**, ③ 사진별 움직임을 「대본 줄」을 보고 섞어 쓰는 단계(4절), ④ 사진에 사람이 이미 있을 때 「No people appear」 대신 SAME_PEOPLE 로 바꾸는 판단.
- 반대 방향: 우리 계약은 `people=true` 면 「뒷모습 손님·1인칭 손을 넣어도 된다」. maystudio 는 영상에서 사람을 새로 넣지 않는다(사람은 계절 이미지 단계에서만 넣고, 그 단계도 12/12 부터 손은 금지).
- 우리 계약의 「For a still indoor room, use soft daylight shifting through the window」 = maystudio 가 버린 still 문장과 같은 효과(타임랩스처럼 보임). maystudio 는 이런 사진에 카메라 이동을 준다.
- 모델: 우리 `seedance-1-pro-fast`(길이 = 장면 길이 3~10초) / maystudio 기본 Wan 2.2 fast 5초(16fps → 보간). 프롬프트의 「4-second clip」은 클립 길이와 맞지 않아도 움직임 속도 기준으로만 쓰인다.

## 6. 30fps 보간 (video-smooth.ts)

Wan 클립이 16fps라 앞으로 가는 움직임이 끊겨 보임 → Replicate 유료 보간(+$0.015)이나 720p(+$0.06) 대신 ffmpeg:
`minterpolate=fps=30:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1`, `libx264 -crf 18 -pix_fmt yuv420p -an`. 이미 25fps 이상이면 그대로, 결과가 10KB 미만이거나 ffmpeg 가 slim 빌드(Remotion 동봉, minterpolate 없음)면 원본 유지.

우리: Seedance pro fast 는 24fps 라 보간 이득이 작다. VM 렌더(`server-render.ts`)는 `fps=30` 으로 프레임 복제. Wan 같은 16fps 모델로 바꿀 때만 VM 렌더의 클립 → 프레임 단계(`-vf fps=30,...`) 앞에 minterpolate 를 넣으면 된다. 이번엔 옮기지 않음.

## 7. 계절 이미지 (season-prompts.ts)

언제: 사진 → 계절 9:16 이미지 → 그 이미지를 영상화. `auto` 는 한국 월(3~5 봄, 6~8 여름, 9~11 가을, 12~2 겨울). 모델 `gemini-nano-banana-2.1`(약 $0.034/장) 없으면 Replicate `google/nano-banana`($0.039). 사진은 먼저 focusX 로 9:16 자른다(넓은 사진을 「늘리라」 하면 지붕·하늘을 지어냄, 12/10 청송 노천탕).

`buildSeasonPrompt` 가 잇는 문장 (원문):
```
Redraw this exact photo of a travel accommodation as the same place in another season. It is already cropped to vertical 9:16: keep this exact framing and camera angle, taken from the same spot.
[계절 줄 — 아래]
Keep the place exactly the same: same building, roof, ceiling, pillars, room layout, furniture, windows, pools, materials and lamps. Nothing moved, invented or removed. Do not add roofs, walls, sky or structures that are not in the photo.
Keep the same time of day and the same lighting as the photo (a night photo stays night with the same lamps on); only the seasonal details change.
Keep the surrounding landscape the same too: same mountains, slopes, sea, lawns and terrain. Do not add fields, crops, water or plants that are not in the photo; only recolor what is there.
[사람 줄 — 아래]
Natural, sharp detail like a real photo. Do not write any words, letters, captions or subtitles anywhere in the image. No text, no logos, no watermarks, no borders or blank bands, no visible faces.   (family 모드면 ", no visible faces" 없음)
```

계절 줄: 바깥이면 `Season: <SEASON_LOOKS>.`, 실내(place=indoor 또는 실내 라벨)면 `This photo is INDOORS. Season: <INDOOR_LOOKS>.`, 모르면
```
First decide whether this photo is indoors (inside a room, bathroom, lobby, restaurant or indoor pool) or outdoors.
If it is indoors: <INDOOR_LOOKS>. Never put snow, rain or flakes inside.
If it is outdoors: <SEASON_LOOKS>.
```
SEASON_LOOKS / INDOOR_LOOKS / SEASON_SLEEVES / 사람 줄(pov·family·none) 전문은 `lib/travel-shorts/may/season-prompts.ts` 에 원문 그대로 있다. 핵심: 대본 줄은 보내지 않는다(그림에 글자로 그려 넣어서, 12/12). 실내엔 눈 금지(12/12). 공용 탕(온천·노천탕·사우나)엔 가족을 넣지 않는다(`isSharedBath`). pov 모드는 손·팔·소매도 금지(12/12).

우리: 계절 기능이 없다. 붙이려면 TravelPhoto 에 `place`(분류에서 받기)·계절 설정, 이미지 편집 모델 호출(Gemini 이미지 또는 Replicate nano-banana)이 필요 — 새 기능이라 이번엔 재료만 옮김.

## 8. TTS 무음 자르기 (audio-trim.ts + tts.ts)

일반 TTS(줄마다 합성): `trimSpeechSilence` — `silencedetect=noise=-40dB:d=0.08` → 앞 무음 끝 − 0.05초부터 뒤 무음 시작 + 0.05초까지 `atrim`. 남는 게 0.3초 미만이거나 자를 게 없으면 그대로. Typecast 는 줄마다 앞뒤 0.2~0.45초 무음이 붙어 자막 사이가 1초쯤 비었다.

ElevenLabs(문장마다 v3 한 번씩, 글자 시간 사용): 글자 시간 근처의 실제 무음(`-38dB`, `d=0.04`)으로 자르는 점을 옮기고, **문장 안 쉼이 0.25초보다 길면 0.12초로 줄인다**. 이을 때 구간마다 12ms 볼륨 램프(딸깍 방지). 속도는 `atempo`(0.5~2).

우리: `mergeAudioUrlsToWavBlobUrl` 의 `trimBufferSilence` 가 이미 앞(임계 0.01 = -40dB, 여유 0.02초)·뒤(0.005, 여유 0.04초)를 자른다. 차이:
- 우리는 **표본 하나**라도 임계를 넘으면 소리로 본다 → 숨소리·딸깍 한 번에 자르기가 멈춤. maystudio 는 조용함이 0.08초 이상 이어져야 무음, 무음 사이 짧은 잡음도 그 무음을 끊지만 「앞 무음 끝」을 첫 큰 소리로 잡는 것은 같음. 실제 차이는 여유(0.05초 vs 0.02/0.04초)와 0.3초 안전장치.
- 우리에게 없음: **문장 안 긴 쉼 줄이기**(0.25초 → 0.12초), 이음매 램프.
- 여행 숏폼은 `interClipPadSec: 0.12` 로 장면 사이에 0.12초를 다시 넣는다(maystudio 는 줄 사이 패딩 없음, 자막이 바로 이어짐).

`may/audio-trim.ts` 는 silencedetect 판정을 Float32Array 위 순수 함수(`detectSilences`)로 옮기고, `keepRanges`(앞뒤 + 긴 쉼 줄이기) · `joinRanges`(12ms 램프) · 브라우저용 `trimAudioBuffer(AudioBuffer)` 를 둔다.

## 9. 옮긴 파일

| 파일 | 내용 |
|---|---|
| `lib/travel-shorts/may/video-prompts.ts` | KEEP_SCENE·NO_PEOPLE·SAME_PEOPLE·PROMPT_TYPES·NEGATIVE_PROMPT·PHOTO_GUARD 원문, `buildVideoPrompt`·`finalVideoPrompt`, 역할→유형(`water→pool, hero→view, room→interior, food→food, around→nature`), `travelVideoPrompt(photo, people, fix)`. 원본과 다른 점 하나: still 의 `/$^/` 가 빈 문자열에 맞아 note 가 비면 역할을 못 보던 것을 빈 note 는 패턴 검사 건너뛰게 함 |
| `lib/travel-shorts/may/photo-prompts.ts` | 사진별 영상 프롬프트 PROMPT·MOVES 원문, `reelPhotos`·`photoPromptLines`·`parsePhotoPrompts`, 분류·focus 프롬프트 원문 |
| `lib/travel-shorts/may/shot-match.ts` | PROMPT 원문, 원본 `applyPicks`, 우리 장면용 `shotMatchInputs`·`applyTravelPicks`·`parseShotPicks` |
| `lib/travel-shorts/may/season-prompts.ts` | 원문 그대로 (Season 타입만 파일 안에) |
| `lib/travel-shorts/may/audio-trim.ts` | `parseSilences`·`speechWindow` 원문 + Float32Array 판정·쉼 줄이기·이음매 램프·`trimAudioBuffer` |
| `tests/quality-gates/travel-may-media.test.ts` | 원본 shot-match·무음 자르기·계절 테스트 + 우리 적용 테스트 |
