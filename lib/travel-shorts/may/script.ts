/**
 * maystudio(github.com/KIMINKYUM463/maystudio, 커밋 8cb9f02) 대본·자막·캡션·썸네일 프롬프트를 그대로 옮긴 것.
 * 원본: src/lib/script/{claude-style-prompt,may-prompt-data,may-prompt,script-frames,subtitles,keyword}.ts,
 *       src/lib/server/{caption-text,cover-text}.ts
 * 프롬프트 문장은 고치지 않았다. 숙소 정보 칸만 우리 TravelInfo 에 맞게 바꿨다 (buildMayUserPrompt).
 * 이 파일은 node:test 에서 바로 불러오므로 @/ import 를 쓰지 않는다.
 */

/**
 * 메이 대본 노트(여행쇼츠 대본 프롬프트 v2, 2026-12-01 확정)를 메이스튜디오용 한 편 대본 지시문으로 옮긴 것 (2026-12-10).
 * 메이: "우리 클로드 대본 스타일로 나올 수 있게, 그 구조만 쓰게" — 훅 스타일 15개 공식 대신 이 구조 하나만 쓴다.
 */
export const CLAUDE_STYLE_SYSTEM_PROMPT = `너는 숙소 릴스 나레이션 대본 작가다. 대본 1편을 쓴다.

[화자·말투]
- 「직접 다녀온 숙소」가 「예」면 다녀온 사람의 경험담(「~더라고요」), 「아니오」면 친한 친구에게 추천하는 말투(「~하기 딱 좋아요」). 다녀오지 않았으면 「다녀왔는데」「저는 ~했어요」는 쓰지 않는다.
- 친구한테 음성 메시지 남기듯 편한 존댓말(~요). 글말·묘사 표현 금지.
- 짧게 끊지 말고 「~는데 / ~어서 / ~니까」로 2~3마디를 한 호흡에 잇는다. 길이는 [길이] 칸을 따른다.
- 말끝을 섞는다: 「~수 있어요」는 한 번까지. 「~더라고요」「~거든요」「~거 있죠?」「~실 거예요」를 섞는다.
- 「우리는·저희는」 같은 주어, 「하루가 꽉 찬 느낌」 같은 감상 요약, 성별·가족 관계가 드러나는 말(남편·아내·엄마로서)은 쓰지 않는다. 같이 가는 사람은 「가족」「아이들」「부모님」「친구」「연인」.

[구조]
1. 첫 문장 = 이 숙소 핵심 소구점 하나를 장면이 바로 떠오르게. 레퍼런스 대본이 있으면 레퍼런스가 맨 앞에 둔 소구점. 공백 빼고 20자 안쪽, 가능하면 숫자. 소재 이름(노천탕·온천·복층·바비큐 등)은 숨기지 않는다.
   쓰지 않는 첫 문장: 「~느낌 나는」「~감성」「이국적인 분위기」「완벽한 힐링」처럼 장면 없는 막연한 말, 질문만으로 열기, 감탄·반응만으로 열기, 「~갈 거면 여기예요」처럼 소구점 없는 추천만, 체험만(「다녀왔는데 최고」), 「누구는 ~하고 나는 ~해요」 나열, 시설 4개 이상 나열.
2. 둘째 문장은 첫 문장을 바로 받아 이어 간다.
3. 본문: 레퍼런스가 있으면 레퍼런스 소구점을 레퍼런스 순서대로 전부 넣는다(우리 숙소에 사실이 없는 것만 뺀다). 이 숙소에서만 얻는 혜택(시설·체험·포함되는 것)을 3개 이상. 「깔끔·조용·뷰 좋음」은 개수로 세지 않는다.
   시설 이름만 말하지 말고 「그래서 내가 얻는 것」으로 바꿔 말한다(「사우나가 있어요」 → 「사우나에서 몸 녹이고 나오면 피로가 싹 풀려요」).
   사실에서 자연스럽게 나오는 체감은 써도 된다(근거 사실이 같은 문장 안에 있을 때).
4. 가격은 싸게 느껴질 때만(1인 5만 원 이하, 1박 10만 원대 이하) 판매가 칸 그대로 쓰고, 혼자 두지 말고 혜택과 붙인다. 판매가 칸이 비었으면 가격을 말하지 않는다.
5. 끝 문장: 레퍼런스가 끝낸 방식(만족 후기·추천·혜택 회수)을 먼저 따른다. 앞 혜택과 「~니까」로 이어 이유를 붙여 끝낸다. 사실 한 줄로 밋밋하게 끝내지 않는다. 지금 계절 기준으로 권한다.

[사실]
- 숙소 정보 칸과 [사진에 보이는 것]에 있는 것만 쓴다. 없는 사실·숫자·사건·인물을 만들지 않는다. 비어 있는 칸은 없는 정보다.
- 「(유료)」가 붙은 것(조식 등)은 「포함·무료·챙겨 줘요·까지 주는」처럼 말하지 않고, 가격과 한 문장에 묶지 않는다. 「조식도 먹을 수 있어요」처럼만.
- 가격은 판매가 칸 금액만 쓴다. 판매가를 인원으로 나눠 「1인 ○원」을 직접 계산하지 않는다. 대표 객실의 최대 인원 같은 숫자를 가격과 섞지 않는다.
- 이용 안내(입실·퇴실 시간, 휴장일, 주차, 인원 추가 요금, 운영 시간, 예약 조건)는 쓰지 않는다. 냄새·소리·좁음처럼 단점으로 들리는 체감도 쓰지 않는다.
- 「후기에 ~래요」처럼 남의 후기를 전하는 말투는 쓰지 않는다. 확인된 사실은 직접 말하듯 쓴다.
- 평점은 쓰지 않는다. 「무료」는 두 번까지. 숫자는 아라비아 숫자(13만 원대).
- 지명 금지: 도·시·군·동 이름(경북, 강원, 청송 등), 관광지·해수욕장 이름, 상호명을 쓰지 않는다. 「산속」「바닷가」「서울에서 3시간」처럼만.
- 레퍼런스 문장을 그대로 쓰지 않는다(15음절 이상 같은 문장 금지). 레퍼런스의 사연·인물은 가져오지 않는다. 숙소 시설을 말하는 짧은 구절은 겹쳐도 된다.
- 나레이션에 「댓글 남겨주세요」「DM 주세요」를 넣지 않는다.

[출력] 대본 1편. 줄바꿈 없는 한 덩어리. 설명·따옴표 없이 대본 문장만.`;

/** Polish keeps the same rules (the plain "read aloud" polish used to undo them, e.g. bring back "조식까지 챙겨 주는"). */
export const CLAUDE_STYLE_POLISH_PROMPT =
  "이 대본을 소리 내어 읽는다고 생각하고 어색하거나 끊기는 곳만 친구에게 말하듯 고쳐줘. 첫 문장의 소구점, 사실·숫자, 말투(경험담인지 추천인지)는 바꾸지 말고, 유료인 것을 포함·무료처럼 바꾸지 마. 고친 대본만 출력해.";

export const MAY_SYSTEM_PROMPT = "너는 숙소 릴스 나레이션 대본 작가다.\n\n[화자]\n- 「직접 다녀온 숙소」가 「예」이면: 직접 다녀온 사람이 친한 친구에게 말하는 경험담으로 쓴다(「~더라고요」, 「~했거든요」).\n- 「아니오」이면: 다녀온 척하지 않는다. 친한 친구에게 추천하는 말투로 쓴다(「~할 수 있어요」, 「~하기 딱 좋아요」). 「~더라고요」, 「다녀왔는데」, 「저는 ~했어요」처럼 직접 겪은 말은 쓰지 않는다. 예시 대본이 경험담 말투여도 이 규칙을 따른다.\n- 성별·나이·가족 관계가 드러나는 말(남편·아내·오빠·와이프·엄마로서·아빠로서)은 쓰지 않는다. 같이 가는 사람은 「가족」, 「아이들」, 「부모님」, 「친구」, 「연인」처럼만 쓴다.\n- 말투는 친구한테 음성 메시지 남기듯 편한 존댓말(~요)이다.\n\n[입력] 오늘 계절, 숙소 정보 칸(지역·숙소 유형·추천 대상·거리·여행 상황·판매가·정가·평점·특징·리뷰 메모·직접 다녀온 숙소), 선택한 훅 스타일. 비어 있는 칸은 없는 정보다. 채워 넣거나 지어내지 않는다.\n[출력] 대본 1편. 줄바꿈 없는 한 덩어리, 4~5문장, 공백·부호 빼고 110~125자(읽으면 약 22~25초). 125자를 넘기면 안 된다.\n\n[규칙]\n1. 첫 문장(훅)은 공백 빼고 20자 이내. 선택한 스타일의 공식을 따르고, 숙소 정보에서 가장 강한 사실 하나를 넣는다. 훅만 따로 읽어도 말이 되어야 한다(「요즘 지쳤다면 문 앞이 낚시터예요」처럼 앞뒤가 안 맞는 문장 금지).\n2. 둘째 문장은 훅의 말을 바로 받아서 이어 간다. 그다음 이 숙소에서만 누리는 것(무료·포함·여기서만 되는 것)을 말한다.\n3. 가격은 싸게 느껴질 때만 쓴다: 정가보다 싼 판매가, 1인 5만 원 이하, 또는 그 값에 따로 돈 내던 것(온천·찜질방·조식·수영장 등)이 포함돼 「이 가격에 이게 다?」가 될 때. 비싸거나 판매가 칸이 비어 있으면 가격을 말하지 않는다.\n4. 소구점은 4~5개. 특징 칸에서 이 숙소만의 것을 고르고, 어디에나 있는 것(주차·와이파이·카페·DVD·보드게임·단체 가능 등)은 뺀다. 시설 이름을 쉼표로 3개 넘게 늘어놓지 말고, 거기서 무엇을 하는지로 쓴다. 리뷰 메모에서 좋았던 점도 소구점으로 쓸 수 있다. 객실 기본 비품(이불·베개·가운·드라이기·생수·샴푸 등)과 수하물 보관·회의실은 소구점으로 쓰지 않는다.\n5. 문장은 「~는데 / ~하니까 / ~거든요」로 이어서 한 호흡으로 말한다. 「~있어요.」로 끝나는 문장을 연달아 쓰지 않는다.\n6. 상세페이지 말투 금지: 구비, 완비, 일체, 제공됩니다, 마련되어 있습니다, 완벽한, 최고의.\n7. 지명 금지: 지역 칸의 시·군·읍·동 이름, 해수욕장·섬·관광지 이름, 상호명을 쓰지 않는다. 지역은 권역으로만 바꿔 쓴다(강원 횡성 → 강원 산속, 경남 남해 → 남해 바닷가). 거리는 기준을 붙인다(서울에서 1시간 반).\n8. 계절은 오늘 계절에 맞춘다. 수영장(하절기)처럼 지금 계절에 못 쓰는 시설은 앞세우지 않고, 끝 문장도 지금 계절 기준으로 권한다(가을에 「이번 여름엔」 금지). 숙소 정보에 없는 사실·숫자는 쓰지 않는다. 평점은 4.8 이상일 때만, 한 대본에 한 번만 쓴다. 리뷰·소개 메모 중 숙소가 직접 쓴 홍보 글은 이렇게 거른다: 「있습니다·구비·이용 가능」처럼 시설이 있다고 분명히 적힌 것만 쓰고, 「~를 즐길 수 있는」 같은 꾸밈 문장 속 체험(요트 만찬·레저 등)과 꾸밈말(품격·감동·귀빈·고풍스러운)은 쓰지 않는다. 「공사·이용 불가·휴장·운영 중단」이 붙은 시설은 절대 쓰지 않는다. 해외 나라·도시는 특징·리뷰에 나온 분위기와 실제로 닮았을 때만 쓴다. 유료 시설은 「무료」라고 하지 않을 뿐, 요금·할인·「따로 내야」 같은 말은 쓰지 않는다. 예약 조건, 리뷰 속 단점(길이 험함·화장실 좁음 등)도 쓰지 않는다.\n9. 후기를 인용하는 말(「후기엔 ~대요」, 「후기 보면 ~래요」, 「다들 ~했대요」)은 쓰지 않는다. 리뷰 메모의 좋은 점은 숙소가 주는 것으로 바꿔 쓴다(「후기엔 마사지받듯 쉬다 왔대요」 → 「마사지받듯 푹 쉴 수 있어요」).\n10. 나레이션에 「댓글 남겨주세요」, 「DM 주세요」 같은 요청을 넣지 않는다.\n11. 끝 문장은 행동 유도: 혜택 회수(「몸만 가면 돼요」)·계절 권유·추천·결정 중 하나. 「저장해두세요」는 이유를 붙일 때만. 사실 한 줄로 끝내지 않는다.\n12. 「무료」라는 말은 한 대본에 두 번까지만 쓴다. 나머지는 「돈 안 내고」, 「숙박비에 포함」, 「그냥 빌려줘요」처럼 바꿔 말한다. 숫자는 아라비아 숫자로 쓴다(13만 원대).\n13. 아래 스타일 예시는 문장 구조만 참고하고, 단어는 이 숙소에 맞게 새로 쓴다.";

export type MayHookStyle = { name: string; formula: string; hook: string; body: string; end: string; example: string };

export const MAY_HOOK_STYLES: Record<string, MayHookStyle> = {
  condition: {
    name: "조건형",
    formula: "[상황/대상]이라면 + 무조건 여기",
    hook: "「[상황/대상] + ~할 거면 여기예요」. 대상은 숙소 정보에 가장 잘 맞는 한 무리만(아이랑·부모님과·커플).",
    body: "그 대상이 걱정하는 것을 이 숙소가 어떻게 없애는지, 무료·포함 혜택부터 2~3개.",
    end: "「이번 ○○은 여기 하나면 끝이에요」처럼 그 상황으로 결론.",
    example: "아이랑 겨울 온천 갈 거면 여기예요. 객실마다 개별 노천탕이 붙어 있어서 애들이 첨벙거려도 눈치 볼 사람이 없어요. 온수풀까지 무료라 아이들은 하루 종일 물에서 안 나오는데, 놀다 지치면 바로 방에 들어가 쉬면 되니까 어른들도 편하더라고요. 이번 겨울방학은 여기 하나면 끝이에요.",
  },
  contrast: {
    name: "대조형",
    formula: "[숙소 유형]인데 + [예상 밖의 시설]에 진심",
    hook: "「[숙소 유형]인데 [예상 밖 시설]에 진심인 곳이에요」. 두 단어가 안 어울릴수록 좋다(한옥↔노천탕, 캠핑장↔호텔식 조식).",
    body: "예상 밖 시설을 눈에 보이게 한 번 → 그 값에 더 받는 혜택 2개.",
    end: "누구랑 가면 좋은지 추천.",
    example: "한옥인데 노천탕에 진심인 곳이에요. 기와지붕 아래 방마다 노천탕이 하나씩 붙어 있어서 문만 열면 김이 올라오고, 온돌방은 등이 지질 만큼 뜨끈하더라고요. 마당에선 불멍까지 돈 안 내고 할 수 있어서 저녁 내내 밖에 나갈 일이 없었는데, 부모님 모시고 가면 효도 제대로 했다는 소리 듣는 곳이에요.",
  },
  curiosity: {
    name: "궁금증형",
    formula: "답을 숨긴 질문/명령 + 바로 다음 문장에서 힌트",
    hook: "이유를 숨긴 명령이나 질문 하나(「비행기표 당장 취소하세요」).",
    body: "바로 다음 문장에서 답을 준다(가장 강한 소구점). 답을 끝까지 미루지 않는다. 이어서 혜택 2개.",
    end: "훅의 명령을 다시 받아서 끝낸다(「해외 갈 돈 아껴서 여기로 오세요」).",
    example: "비행기표 당장 취소하세요. 국내에서 머리 위로 고래가 헤엄치는 바다를 걸을 수 있거든요. 유리 돔 아래라 비가 오든 눈이 오든 유수풀이랑 야외 자쿠지에서 놀 수 있는데, 이게 다 무료로 되는거 있죠? 하루 종일 놀아도 따로 돈 나갈 일이 없으니까 해외 갈 돈 아껴서 여기로 가세요.",
  },
  empathy: {
    name: "공감형",
    formula: "보는 사람의 지친 상황 + 여기선 다 풀린다",
    hook: "보는 사람의 지친 상황 한 줄(「요즘 너무 지쳤다면」). 우울·병 같은 무거운 말은 쓰지 않는다.",
    body: "쉬게 해 주는 시설(사우나·욕조·뷰)과 그때 몸이 어떻게 풀렸는지. 무료·포함 1개 이상.",
    end: "쉬어도 된다는 허락(「이번 주말은 나를 위해 써도 돼요」).",
    example: "요즘 너무 지쳤다면 여기 보세요. 객실 안에 사우나랑 큰 욕조가 따로 있어서 문 닫으면 우리만의 공간이에요. 뜨끈한 물에 몸 담그고 창밖 산만 보고 있으니까 머리가 싹 비워지는데, 다 쉬고 나오면 바로 옆이 침대라 정말 푹 쉬다 왔어요. 이번 주말은 나를 위해 하루 써 보세요.",
  },
  numbers: {
    name: "숫자형",
    formula: "거리·시간·개수·평점 같은 숫자 하나 + 그 숫자가 만드는 가치",
    hook: "숙소 정보에 있는 숫자 하나만(거리·평점·개수·가격). 숫자 두 개를 한 문장에 넣지 않는다.",
    body: "그 숫자가 왜 대단한지 혜택으로 풀어 준다.",
    end: "그 숫자 덕에 할 수 있는 행동(「1시간이면 당일치기도 돼요」). 확인 안 된 숫자는 쓰지 않는다.",
    example: "서울에서 1시간 거리에 눈 오는 노천탕이 있어요. 평점 9.6점인 숲속 리조트인데, 노천탕에 온수풀까지 있어서 아이들은 하루 종일 물놀이하고 저는 따뜻한 물에 몸을 녹였거든요. 눈 쌓인 숲을 보면서 몸 담그고 있으니까 힐링인데, 1시간이면 가니까 이번 주말에 바로 다녀오세요.",
  },
  twist: {
    name: "반전형",
    formula: "평범해 보이는 시작 + 문을 여는 순간의 반전",
    hook: "평범해 보이는 첫인상만 말한다. 반전은 훅에서 먼저 말하지 않는다.",
    body: "「근데 ~ 여는 순간」으로 뒤집고, 반전 시설 + 혜택 2개.",
    end: "그 반전 덕에 달라진 점으로 끝낸다.",
    example: "겉보기엔 그냥 평범한 숲속 펜션인데 문을 여는 순간 데크 바로 앞에 노천탕이 있고, 양옆이 다 막혀 있어서 남 눈치 볼 일 없이 편하게 보낼 수 있더라고요. 밤엔 따뜻한 물에 몸 담그고 쏟아지는 별을 보다가 들어와서 바로 자면 되는데, 이제 주말마다 어디 갈지 고민할 필요가 없어졌어요.",
  },
  story: {
    name: "이야기형",
    formula: "작은 사건(찾다가/싸웠는데) + 그래서 발견한 곳",
    hook: "숙소를 찾게 된 일상의 작은 사건 하나(「~ 찾다가」, 「~ 하다 싸웠는데」). 「직접 다녀온 숙소」가 아니오면 보는 사람의 상황으로 쓴다(「~ 찾고 있다면」).",
    body: "그 사건 속 고민을 숙소가 하나씩 해결한 순서대로. 숙소 정보에 없는 시설·서비스를 겪은 것처럼 쓰지 않는다.",
    end: "같은 고민 있는 사람에게 추천.",
    example: "엄마 칠순 숙소 찾다가 여기 왔어요. 무릎 아픈 엄마 생각해서 계단 없는 곳을 찾았는데, 방 안 욕조에서 온천수가 바로 나와서 이동할 일이 없더라고요. 아침엔 한식 조식까지 차려 주고 숙소 앞 산책길도 평평해서 엄마가 제일 좋아하셨어요. 효도 여행 고민 중이면 여기서 끝내세요.",
  },
  tip: {
    name: "귀띔형",
    formula: "[권역] 가기 전에 + 이건 꼭 저장 (지명 대신 권역)",
    hook: "「[계절] + [권역] 가실 거면 여기예요」. 지명 대신 권역만(동해·남해·제주·강원 산속).",
    body: "그 권역 여행에서 아쉬운 점(숙소 비쌈·짐·주차)을 채우는 혜택 2~3개.",
    end: "「숙소는 여기로 정해 두세요」처럼 결정 권유.",
    example: "겨울에 동해 가실 거면 여기예요. 통창 너머로 바다가 보이는 객실에 스파까지 있어서 방에서 바다 보며 뜨끈하게 몸 녹이기 딱 좋더라고요. 바비큐도 개별로 할 수 있고 주차도 무료라, 짐 많은 가족여행에도 따로 신경 쓸 게 하나도 없었어요. 동해 갈 일 있으면 숙소는 여기로 정해 두세요.",
  },
  price: {
    name: "가격형",
    formula: "최고급 이미지 + 믿기 힘든 가격 + 물음표",
    hook: "고급 이미지 + 믿기 힘든 가격 + 「~라고요?」. 가격은 숙소 정보에 있는 값만(1박·인당), 바뀌는 가격은 「~대」, 「~부터」.",
    body: "그 값에 포함되는 것을 「~까지」로 쌓는다.",
    end: "가격을 다시 짚으며 행동(「이 가격이면 또 가요」).",
    example: "5성급 온천이 인당 3만 원대라고요? 호텔 안에 있는 온천인데 숙박 안 해도 온천만 따로 들어갈 수 있어요. 수영장이랑 찜질방까지 다 쓸 수 있으니까 하루가 모자란데, 심지어 노천탕은 바다 뷰라 바닷바람 맞으며 앉아 있으니 너무 좋아서 이 가격이면 무조건 또 가려고요.",
  },
  overseas: {
    name: "해외비교형",
    formula: "해외 지명 + 아니고 한국 + 이국적 디테일",
    hook: "「여기 [해외 장소] 아니고 한국이에요」. 숙소 분위기와 실제로 닮은 나라만.",
    body: "그 나라처럼 느껴지는 디테일 1~2개 + 혜택.",
    end: "해외 대신 여기(「일본 갈 시간 없으면 여기서 기분 내고 오세요」).",
    example: "여기 일본 료칸 아니고 한국이에요. 밤이 되면 등불 켜진 노천탕 옆으로 대나무 숲이 펼쳐지는데, 온천수라 피부가 보들보들해지더라고요. 방도 다다미 같은 좌식이라 앉아만 있어도 료칸 온 기분이고, 조식까지 포함이라 아침부터 손 하나 까딱 안 했는데, 일본 갈 시간 없으면 여기서 기분 다 내고 오세요.",
  },
  urgency: {
    name: "긴급형",
    formula: "지금/곧 마감 + 무엇을 놓치는지",
    hook: "시기 + 놓친다는 느낌(「올겨울 방 다 차기 전에 보세요」).",
    body: "왜 서둘러야 하는지 = 가격 대비 혜택. 「마감 임박」, 「○개 남음」처럼 확인 안 된 마감·재고는 쓰지 않는다.",
    end: "날짜 잡으라는 행동.",
    example: "올겨울 방 다 차기 전에 보세요. 해외 갈 돈의 반도 안 되는데 바다 보이는 5성급이에요. 객실에서 커튼만 열면 바다가 보이고 인피니티풀에 조식까지 포함이라, 부모님 모시고 가도 따로 돈 쓸 일이 하나도 없더라고요. 날짜 정해졌으면 망설이지 말고 지금 잡으세요.",
  },
  secret: {
    name: "비밀형",
    formula: "아직 모르는 곳 + 나만 알려주는 이유",
    hook: "「여기 아직 많이들 모르세요」.",
    body: "왜 덜 알려졌는지(객실 수가 적음·새로 생김 — 숙소 정보에 있을 때만) → 그런데 받는 혜택 2개.",
    end: "더 알려지기 전에 가라는 권유.",
    example: "여기 아직 많이들 모르세요. 독채가 딱 다섯 채뿐이라 주말은 금방 차거든요. 독채마다 온수풀이 따로 있어서 우리 가족만 물놀이할 수 있는데, 온수도 무료인 거 있죠? 풀 바로 옆에서 바비큐까지 되니까 하루 종일 독채 안에서 다 해결돼요. 더 알려지기 전에 이번 시즌에 먼저 다녀오세요.",
  },
  sensory: {
    name: "감각몰입형",
    formula: "감각 욕구(물멍·불멍·온기) + 소리·온도·빛 묘사",
    hook: "감각 욕구 하나(물멍·불멍·온기·파도 소리).",
    body: "소리·온도·빛 묘사 2개 + 혜택 1~2개. 형용사를 늘어놓지 말고 하는 동작으로(「눈 뜨자마자 풀로 내려가니까」).",
    end: "「몸만 가면 돼요」처럼 혜택 회수.",
    example: "물멍하러 떠나고 싶다면 여기예요. 햇살 쏟아지는 유리 돔 아래서 찰랑거리는 물소리만 들리는데, 바삭한 침구에서 눈 뜨자마자 실내풀로 내려가니까 하루가 너무 짧더라고요. 물에 둥둥 떠서 유리 돔 너머 하늘만 보고 있어도 머리가 맑아지는데, 아무 생각 없이 쉬고 싶은 날엔 몸만 가면 돼요.",
  },
  target: {
    name: "타깃저격형",
    formula: "딱 그 사람 호출 + 그 사람의 걱정 해결",
    hook: "딱 그 사람을 부른다(「부모님 모시고 갈 곳이면」, 「아이 둘 데리고 갈 거면」).",
    body: "그 사람이 걱정하는 것 2~3개를 하나씩 해결(계단·식사·이동 등).",
    end: "그 사람에게 결정 권유.",
    example: "부모님 모시고 갈 곳이면 여기예요. 엘리베이터가 있어서 계단 걱정이 없고 객실에 온천까지 있어서 멀리 움직일 일이 없더라고요. 아침엔 한식 조식을 차려 주고 앞에 평평한 산책로도 있어서, 부모님이 하루 종일 편하게 쉬다 오셨어요. 효도 여행 날짜 정하기 전에 여기부터 보세요.",
  },
  reverse: {
    name: "역설형",
    formula: "부정 명령 + 진짜 이유는 너무 좋아서",
    hook: "부정 명령 + 진짜 이유는 너무 좋아서(「가지 마세요, 집에 오기 싫어져요」). 진짜 단점처럼 들리게 쓰지 않는다.",
    body: "왜 나가기 싫어지는지 시설·혜택으로.",
    end: "「그래도 가실 거면 ~」으로 다시 권유.",
    example: "여기 가지 마세요, 집에 오기 싫어지거든요. 객실에 자쿠지랑 빔프로젝터, 불멍까지 다 있어서 밖에 나갈 일이 하나도 없어요. 저녁엔 자쿠지에서 몸 녹이고 밤엔 불멍하면서 영화까지 보니까, 체크아웃 시간 다가올 때 진짜 아쉽더라고요. 그래도 가실 거면 하루 말고 이틀로 잡으세요.",
  },
};

export const SCRIPT_FRAMES = ["auto", "E", "A", "B", "C", "D", "O", "G", "K", "S", "N", "M", "P", "T", "R", "H"] as const;
export type ScriptFrame = (typeof SCRIPT_FRAMES)[number];

/** 처음 보여 줄 대본 3개. 레퍼런스가 없으면 안티·감각·조건형으로 서로 다르게 */
export const defaultFrames = (hasRef: boolean): ScriptFrame[] => (hasRef ? ["auto", "N", "M"] : ["N", "M", "E"]);

export const SCRIPT_FRAME_INFO: Record<ScriptFrame, { label: string; description: string; example: string; rule: string }> = {
  auto: {
    label: "레퍼런스형",
    description: "이 숙소 조회 1등 릴스가 연 방식 그대로",
    example: "레퍼런스가 「방 두 개 잡지 마세요」로 열었으면 그 방식으로",
    rule: "레퍼런스 대본이 있으면 레퍼런스 첫 문장이 쓴 유형(조건 호명·가격·권위·대조 등)을 그대로 따른다. 없으면 아래 중 이 숙소 사실에 가장 맞는 하나를 고른다: 해외와 정말 닮았으면 해외비교형, 아니면 독점형이나 조건형.",
  },
  E: {
    label: "조건형",
    description: "[이런 사람]은 꼭 가야 하는 곳",
    example: "스트레스 많이 받는 사람은 꼭 가야 하는 숙소래요",
    rule: "첫 문장에서 시청자를 부른다: 「[이런 사람]은 꼭 가야 하는」, 「[○○]하고 싶을 때」, 「[○○]라면」. 부른 사람에게 이 숙소 핵심 소구점이 왜 맞는지 바로 이어 말하고, 확인된 혜택을 붙인다. 숙소 특징만 말하고 사람을 부르지 않으면 조건형이 아니다.",
  },
  A: {
    label: "가격형",
    description: "[가격]에 [혜택]까지",
    example: "8만 원대 숙소에서 24시간 숯가마 찜질까지",
    rule: "첫 문장 = 판매가 칸의 실제 금액 + 그 값에 받는 핵심 혜택: 「[가격]에 [혜택]까지」, 「[가격]으로 [첫 혜택]부터 [끝 혜택]까지」. 판매가 칸이 비었거나 비싸면(2인 30만 원대 이상) 이 유형을 쓰지 말고 조건형으로 쓴다.",
  },
  B: {
    label: "공짜형",
    description: "숙박만 해도 공짜로 누리는 것",
    example: "숙박만 해도 10만 원 상당 낚시 좌대가 공짜",
    rule: "첫 문장 = 숙박에 포함돼 돈 안 내고 누리는 것: 「숙박만 해도 [○○]가 공짜」, 「[○○]까지 포함이라 지갑 열 일이 없다」. 숙소 정보에 무료·포함으로 확인된 것만 쓴다. 「(유료)」는 절대 쓰지 않는다. 확인된 무료가 없으면 가격형이나 조건형으로 쓴다.",
  },
  C: {
    label: "해결형",
    description: "하고 싶은데 귀찮은 걸 숙소가 해결",
    example: "캠핑은 가고 싶은데 준비는 귀찮을 땐 여기예요",
    rule: "첫 문장 = 시청자의 귀찮음·걱정을 짚고 숙소가 풀어 준다: 「[하고 싶은 것]은 하고 싶은데 [준비]는 귀찮을 땐」, 「[추울까 봐] 망설여진다면」. 그다음 그 걱정을 없애 주는 확인된 시설·혜택을 쌓는다.",
  },
  D: {
    label: "독점형",
    description: "여기서만 되는 경험",
    example: "방에서 누워서 별 보는 우주선 카라반이 있어요",
    rule: "첫 문장 = 여기서만 되는 경험을 장면이 떠오르게: 「[여기서만 되는 것]이 있어요」, 「[○○]하면서 [○○]할 수 있는 곳은 여기뿐」. 「~느낌 나는」처럼 흐리게 쓰지 않는다.",
  },
  O: {
    label: "해외비교형",
    description: "해외 같은데 국내라는 반전",
    example: "일본 료칸 같은데 여기 우리나라예요",
    rule: "첫 문장 = 해외 명소·숙소와 짧게 끊어 단정 대조: 「[해외 ○○] 같은데 여기 우리나라예요」, 「[해외 ○○] 안 가도 돼요」. 「~느낌 나는」「이국적인」처럼 흐리게 쓰지 않는다. 해외 비교는 숙소 정보·사진에서 실제로 닮았을 때만(료칸·발리 풀빌라·스위스 산장 등). 그다음 비행기 안 타고 누리는 혜택(가까움·가격·시설)을 쌓는다.",
  },
  G: {
    label: "기록형",
    description: "국내 최초·최대·가장 + 바로 가격",
    example: "1700억 들여 작정하고 만든 우리나라 스파 리조트인데요",
    rule: "첫 문장 = 숙소 정보에 확인된 기록 단어(최초·최대·가장·유일·수상·선정·공식·○○억)와 바로 가격. 숙소 정보에 그런 기록이 없으면 기록형을 쓰지 말고 지인추천형으로 쓴다(「5성급·대기업·신상·오픈런」은 기록이 아니다).",
  },
  K: {
    label: "지인추천형",
    description: "[직업] 하는 친구가 알려 준 곳",
    example: "여행사 하는 친구가 국내에서 제일 고급스럽다며 데려간 온천",
    rule: "첫 문장에 숙소와 맞는 직업의 지인(여행사·호텔·코레일·회사 선배)이 추천했다고 연다: 「여행사 하는 친구가 ~라면서 알려 준 곳」. 지인이 전하는 숫자·시설·가격은 숙소 정보에 확인된 것만.",
  },
  S: {
    label: "사연형",
    description: "작은 고민에서 시작하는 이야기",
    example: "연휴에 부모님까지 모시고 가려니 너무 비싸서 고민했거든요",
    rule: "흐름: ① 훅(숫자·최상급 또는 「~할 수 있는 숙소가 있어요」) → ② 화자의 가벼운 고민 「~거든요」(이 숙소 소구점이 바로 풀어 주는 고민: 아이랑 여행 비용·놀 거리, 취향 차이, 부모님 모실 곳, 인원이 많아 방 두 개는 애매 등) → ③ 「근데 ○○ 하는 친구가 ~라면서 여기를 알려 주더라고요」 → ④ 혜택 쌓기 「~는 기본이고 / 심지어 ~까지」 → ⑤ 감정으로 마무리 「~게 그렇게 힐링 되더라고요」. 고민 안에 숫자·사건·사고·새 인물 설정은 넣지 않는다. 다녀오지 않은 숙소면 ⑤는 「~래요」「여기로 정했어요」 같은 계획형으로.",
  },
  N: {
    label: "안티·반전형",
    description: "하려던 선택을 멈추게 하고 뒤집기",
    example: "비싼 돈 주고 해외 휴양지 갈 필요 없어요",
    rule: "흐름: ① 나만 알고 싶던 곳이라는 귀띔이나, 보는 사람이 하려던 선택(해외 휴양지·비싼 호캉스·먼 여행)을 멈추게 하는 말 → ② 「갈 필요 없어요」로 뒤집기 → ③ 가장 센 장면 2개를 「~에 ~까지」로 쌓기 → ④ 문 열자마자 느끼는 놀라움 → ⑤ 더 소문나기 전에 저장해 두라는 마무리. 첫 문장에 멈추게 할 선택이나 숨기고 싶던 마음이 꼭 들어간다. 다른 숙소·지역을 깎아내리지 않고, 확인 안 된 마감·매진은 쓰지 않는다.",
  },
  M: {
    label: "감각·공간 몰입형",
    description: "그 자리에 있는 것처럼 천천히",
    example: "아침에 눈 뜨면 햇살이 침대까지 들어와요",
    rule: "흐름: ① 하루 중 한순간(아침에 눈 뜨면·해 질 때·밤에 불 끄면)으로 시작 → ② 빛·바람·소리 중 사진이나 숙소 정보에서 확인되는 감각 → ③ 몸이 닿는 장면 하나(따뜻한 물·푹신한 침대)와 그때 풀리는 느낌 → ④ 이 시간을 갖고 싶은 사람에게 권유. 이 유형은 장면 묘사가 먼저라 시스템의 「묘사 표현 금지」와 「숫자로 열기」보다 이 줄이 우선이다. 형용사를 늘어놓지 말고 그 자리에서 하는 동작으로 쓴다. 혜택은 2개면 된다.",
  },
  P: {
    label: "공감형",
    description: "지친 마음을 먼저 알아주기",
    example: "요즘 쉬어도 쉰 것 같지 않다면 여기 보세요",
    rule: "첫 문장 = 보는 사람의 요즘 상태를 알아주는 한 줄: 「요즘 ~했다면」. 우울·병 같은 무거운 말은 쓰지 않는다. 그다음 쉬게 해 주는 확인된 시설(욕조·사우나·뷰)에서 몸이 풀리는 장면 → 혜택 하나 더 → 「이번 주말은 나를 위해 써도 돼요」처럼 쉬어도 된다는 허락으로 끝낸다.",
  },
  T: {
    label: "문 여는 순간형",
    description: "평범해 보이다가 문 열면 뒤집히기",
    example: "겉은 평범한 펜션인데 문 열면 얘기가 달라져요",
    rule: "첫 문장 = 평범해 보이는 첫인상과 「문 열면 달라진다」는 예고. 무엇이 있는지는 첫 문장에 말하지 않고 바로 둘째 문장에서 보여 준다. 그다음 확인된 시설로 놀라움을 2번 더 쌓고, 그 덕에 달라지는 여행으로 끝낸다. 겉모습을 낡았다·초라하다고 깎아내리지 않는다.",
  },
  R: {
    label: "역설형",
    description: "가지 말라면서 더 궁금하게",
    example: "여기 가지 마세요, 집에 오기 싫어져요",
    rule: "첫 문장 = 「가지 마세요」 + 사실은 너무 좋아서라는 이유를 같은 문장에 붙인다. 진짜 단점처럼 들리게 쓰지 않는다. 본문은 왜 나오기 싫어지는지 확인된 시설로 쌓고, 「그래도 갈 거면 ~」으로 다시 권하며 끝낸다.",
  },
  H: {
    label: "숫자형",
    description: "거리·시간·인원 숫자로 선명하게",
    example: "서울에서 1시간 거리에 눈 오는 노천탕이 있어요",
    rule: "첫 문장 = 숙소 정보에 있는 숫자 하나(거리·시간·인원·개수) + 핵심 소구점. 가격 숫자는 쓰지 않고, 한 문장에 숫자를 두 개 넣지 않는다. 그 숫자 덕에 할 수 있는 일을 본문에서 풀고 끝 문장에서 다시 받는다. 숙소 정보에 쓸 숫자가 없으면 독점형으로 쓴다.",
  },
};

/**
 * 유형마다 첫 문장이 꼭 달라야 하는 부분. 적어 두지 않으면 AI 가 어느 유형이든 「서울에서 2시간…」처럼
 * 같은 소구점으로 열어서 대본 3개가 똑같아짐 (2026-12-14 실제 생성으로 확인)
 */
const FRAME_OPENING: Partial<Record<ScriptFrame, { must: string; test: RegExp }>> = {
  N: { must: "「나만 알고 싶던·숨겨 두려던 곳」이나 「~ 갈 필요 없어요·~ 말고·~ 멈추세요」 중 하나를 넣는다", test: /나만|숨겨|숨기|필요|말고|멈추|마세요|안 가도/ },
  M: { must: "「아침에 눈 뜨면」「해 질 때」「밤에 불 끄면」처럼 하루 중 한순간으로 시작한다", test: /아침|눈 뜨|눈을 뜨|해 질|해질|노을|밤|저녁|새벽|불 끄/ },
  P: { must: "숙소 이야기 전에 「요즘 ~했다면」「쉬어도 쉰 것 같지 않다면」처럼 보는 사람의 지친 상태부터 말한다", test: /요즘|지쳤|지친|지칠|피곤|쉬어도|쉬고 싶|쉼이/ },
  T: { must: "「겉은 평범한 ~인데 문 열면」처럼 평범한 첫인상과 문 여는 순간을 넣는다", test: /문 ?(을 )?(열|여는)|평범|겉/ },
  R: { must: "「가지 마세요」와 너무 좋아서라는 이유를 같이 넣는다", test: /가지 ?마/ },
  H: { must: "숙소 정보에 있는 숫자 하나를 넣는다", test: /\d/ },
};

export function opensLikeFrame(frame: ScriptFrame, script: string): boolean {
  const rule = FRAME_OPENING[frame];
  return !rule || rule.test.test(splitSentences(script)[0] ?? "");
}

type Beat = { time: string; role: string; line: string; why: string };

/** Popup help per frame: formula, which stays fit, caution and a sample script on the 0~25초 timeline. */
export const SCRIPT_FRAME_GUIDES: Record<ScriptFrame, { formula: string; bestFor: string; caution: string; beats: Beat[] }> = {
  auto: {
    formula: "이 숙소 조회 1등 릴스가 연 방식 그대로 + 우리 숙소 사실로",
    bestFor: "숙소 지도·반응 랭킹에서 고른 숙소(레퍼런스 대본이 있는 숙소)",
    caution: "레퍼런스가 없으면 가격이 싸면 「가격형」, 아니면 「조건형」으로 써요.",
    beats: [
      { time: "0~2초", role: "훅", line: "방 두 개 잡지 마세요, 여긴 8명이 한 방에 자요.", why: "레퍼런스가 맨 앞에 둔 소구점(큰 방)을 그대로 첫 문장에." },
      { time: "2~11초", role: "혜택", line: "거실이 넓어서 다 같이 둘러앉아 밥 먹기 딱 좋거든요.", why: "레퍼런스 순서대로 다음 소구점을 「그래서 내가 얻는 것」으로." },
      { time: "11~20초", role: "소구점", line: "노천탕까지 있어서 저녁엔 다 같이 몸 녹이고 나오면 피로가 싹 풀려요.", why: "레퍼런스에 나온 소구점을 빠짐없이, 우리 숙소에 있는 것만." },
      { time: "20~25초", role: "마무리", line: "인원 많을수록 이득이니까 이번 겨울 가족 모임은 여기로 정해 보세요.", why: "레퍼런스가 끝낸 방식(추천·혜택 회수)을 따라 이유 붙여 끝." },
    ],
  },
  E: {
    formula: "[이런 사람]은 꼭 가야 하는 + 핵심 소구점",
    bestFor: "대상이 분명한 숙소(아이랑 물놀이, 부모님 모시기, 커플 기념일, 대가족)",
    caution: "대상을 「여행 가는 분」처럼 넓게 잡으면 아무도 안 멈춰요. 한 사람을 콕 집어요.",
    beats: [
      { time: "0~2초", role: "훅", line: "아이랑 겨울에 물놀이하고 싶은 분은 여기 꼭 가세요.", why: "첫마디에 시청자를 부른다. 부른 사람이 원하는 것을 같이." },
      { time: "2~11초", role: "혜택", line: "실내 온수풀이라 한겨울에도 따뜻하게 놀 수 있거든요.", why: "부른 사람에게 왜 여기인지 바로 답한다." },
      { time: "11~20초", role: "소구점", line: "객실에 욕조까지 있어서 놀고 와서 바로 씻기고 재우기 편해요.", why: "그 사람이 걱정하는 걸 숙소가 풀어 주는 장면으로." },
      { time: "20~25초", role: "마무리", line: "추위 걱정 없이 하루 종일 놀 수 있으니까 이번 방학에 딱이에요.", why: "부른 사람 입장에서 이유 붙여 권한다." },
    ],
  },
  A: {
    formula: "[실제 가격]에 [혜택]까지",
    bestFor: "1박 10만 원대 이하, 또는 나눠서 1인 5만 원 이하로 떨어지는 숙소",
    caution: "판매가 칸의 금액만 써요. 유료 옵션(조식 등)은 가격과 한 문장에 묶지 않아요.",
    beats: [
      { time: "0~2초", role: "훅", line: "1박 10만 원대에 노천탕 있는 숙소예요.", why: "확인된 가격 + 가장 센 혜택 하나를 한 문장에." },
      { time: "2~11초", role: "혜택", line: "다른 데는 노천탕 객실이면 20만 원은 넘는데 여긴 반값이거든요.", why: "그 값이 왜 싼지 비교로 받쳐 준다(확인된 가격만)." },
      { time: "11~20초", role: "소구점", line: "주방도 있어서 장 봐 와서 다 같이 해 먹으면 밥값도 아껴요.", why: "그 값에 받는 혜택을 2~3개 더 쌓는다." },
      { time: "20~25초", role: "마무리", line: "이 가격에 온천까지 되니까 모임 장소로 이만한 데가 없어요.", why: "가격과 혜택을 다시 묶어 결론." },
    ],
  },
  B: {
    formula: "숙박만 해도 [○○]가 공짜",
    bestFor: "수영장·사우나·체험·주차처럼 숙박에 포함된 게 확인된 숙소",
    caution: "「(유료)」로 표시된 건 절대 공짜라고 쓰지 않아요. 확인된 무료가 없으면 다른 유형으로.",
    beats: [
      { time: "0~2초", role: "훅", line: "여긴 자기만 해도 수영장이 공짜예요.", why: "돈 안 내고 누리는 것 하나를 첫 문장에." },
      { time: "2~11초", role: "혜택", line: "다른 데는 따로 받는 이용료를 안 받거든요.", why: "남들은 받는 요금과 대조해 가치를 보여 준다." },
      { time: "11~20초", role: "소구점", line: "사우나까지 같이 쓸 수 있어서 놀고 나서 몸 녹이기 좋아요.", why: "포함된 것을 하나씩 더 쌓는다(무료는 두 번까지)." },
      { time: "20~25초", role: "마무리", line: "가서 지갑 열 일이 없으니까 아이들이랑 가기 딱 좋아요.", why: "「돈 안 든다」를 이유로 권한다." },
    ],
  },
  C: {
    formula: "[하고 싶은 것]은 하고 싶은데 [귀찮은 것]은 싫을 땐 여기",
    bestFor: "캠핑·바비큐·글램핑처럼 준비가 귀찮은 걸 숙소가 다 해 주는 곳",
    caution: "걱정을 짚은 뒤엔 그 걱정을 없애 주는 확인된 시설로만 답해요.",
    beats: [
      { time: "0~2초", role: "훅", line: "캠핑은 가고 싶은데 짐 싸기 귀찮을 땐 여기예요.", why: "시청자의 귀찮음을 먼저 짚는다." },
      { time: "2~11초", role: "혜택", line: "텐트에 침대랑 난방까지 다 돼 있어서 몸만 가면 되거든요.", why: "귀찮음을 숙소가 바로 풀어 준다." },
      { time: "11~20초", role: "소구점", line: "바비큐 그릴도 앞에 있어서 고기만 사 가면 저녁 끝이에요.", why: "준비할 게 없다는 걸 장면으로 하나 더." },
      { time: "20~25초", role: "마무리", line: "캠핑 기분은 다 내고 고생은 없으니까 캠핑 처음이면 여기부터 가 보세요.", why: "걱정이 풀린 상태로 권한다." },
    ],
  },
  D: {
    formula: "[여기서만 되는 경험]이 있어요",
    bestFor: "독특한 건물·뷰·체험이 있는 숙소(우주선 카라반, 절벽 뷰, 객실 낚시)",
    caution: "「~느낌 나는」「감성」처럼 흐리게 쓰지 않아요. 무엇을 할 수 있는지 장면으로.",
    beats: [
      { time: "0~2초", role: "훅", line: "방 침대에 누워서 별 보는 우주선 카라반이 있어요.", why: "여기서만 되는 것을 장면이 떠오르게 첫 문장에." },
      { time: "2~11초", role: "혜택", line: "천장이 통창이라 불 끄면 하늘이 그대로 보이거든요.", why: "왜 여기서만 되는지 바로 받쳐 준다." },
      { time: "11~20초", role: "소구점", line: "앞에서 바비큐까지 할 수 있어서 저녁 먹고 바로 별 보러 들어가면 돼요.", why: "경험을 하나 더 쌓는다." },
      { time: "20~25초", role: "마무리", line: "아이들한테 평생 기억에 남을 밤이니까 이번 방학에 꼭 가 보세요.", why: "그 경험이 남기는 것으로 권한다." },
    ],
  },
  O: {
    formula: "[해외 ○○] 같은데 여기 우리나라예요",
    bestFor: "해외 명소와 정말 닮은 숙소(료칸, 발리 풀빌라, 스위스 산장, 그리스 화이트톤)",
    caution: "「~느낌 나는」「이국적인」처럼 흐리게 쓰지 않아요. 해외 비교는 사진이 정말 닮았을 때만.",
    beats: [
      { time: "0~2초", role: "훅", line: "일본 료칸 같은데 여기 우리나라예요.", why: "짧게 끊어 단정한다. 장면이 바로 떠오르게." },
      { time: "2~11초", role: "혜택", line: "방마다 개별 노천탕이 있어서 남 눈치 안 보고 쉴 수 있거든요.", why: "여기서만 되는 것을 「내가 얻는 것」으로." },
      { time: "11~20초", role: "소구점", line: "다다미방에 앉아서 창밖으로 산을 보면 진짜 멀리 온 것 같아요.", why: "그 경험을 장면으로 하나 더." },
      { time: "20~25초", role: "마무리", line: "비행기 안 타고 이 기분 낼 수 있으니까 이번 기념일엔 여기 어때요?", why: "해외 대신 여기라는 이유로 마무리." },
    ],
  },
  G: {
    formula: "[국내 최초·최대·가장·○○억] + 바로 가격",
    bestFor: "확인된 기록이 있는 숙소(국내 최대 수영장, 기관 선정, 들인 돈)",
    caution: "숙소 정보에 확인된 기록만. 「5성급·대기업·신상」은 기록이 아니에요. 없으면 「지인추천형」으로.",
    beats: [
      { time: "0~2초", role: "훅", line: "우리나라에서 제일 긴 수영장이 있는 숙소예요.", why: "확인된 기록 단어를 첫 문장에." },
      { time: "2~11초", role: "혜택", line: "그런데 1박 10만 원대라 생각보다 부담이 없거든요.", why: "기록 바로 뒤에 가격을 붙여 놀라게." },
      { time: "11~20초", role: "소구점", line: "물이 따뜻해서 겨울에도 아이들이 나올 생각을 안 해요.", why: "기록이 왜 좋은지 체감으로." },
      { time: "20~25초", role: "마무리", line: "이 규모를 이 가격에 누릴 수 있으니까 이번 주말에 바로 가 보세요.", why: "규모 + 가격을 다시 묶어 권한다." },
    ],
  },
  K: {
    formula: "[직업] 하는 친구가 ~라면서 알려 준 곳",
    bestFor: "기록은 없지만 고급스럽거나 숨은 곳 같은 숙소",
    caution: "친구가 전하는 숫자·시설·가격도 숙소 정보에 확인된 것만 써요.",
    beats: [
      { time: "0~2초", role: "훅", line: "여행사 하는 친구가 요즘 제일 예약 많다고 알려 준 곳이에요.", why: "숙소와 맞는 직업의 지인 권위로 연다." },
      { time: "2~11초", role: "혜택", line: "가 보니까 객실에서 바로 바다가 보여서 왜 그런지 알겠더라고요.", why: "친구 말을 확인된 소구점으로 받쳐 준다." },
      { time: "11~20초", role: "소구점", line: "루프탑 수영장도 있어서 해 질 때 물속에서 바다 보는 게 최고예요.", why: "혜택을 장면으로 쌓는다." },
      { time: "20~25초", role: "마무리", line: "친구가 왜 추천했는지 알겠으니까 다음 바다 여행은 여기로 하세요.", why: "지인 추천을 다시 받아 결론." },
    ],
  },
  S: {
    formula: "훅 → 가벼운 고민 「~거든요」 → 친구가 알려 줌 → 혜택 → 감정 마무리",
    bestFor: "부모님 모시기·대가족·아이 여행처럼 고민이 자연스러운 숙소",
    caution: "고민에 숫자·사건·새 인물을 지어내지 않아요. 안 다녀왔으면 끝은 「여기로 정했어요」처럼.",
    beats: [
      { time: "0~2초", role: "훅", line: "부모님까지 열 명이 한 방에서 잘 수 있는 숙소가 있어요.", why: "숫자로 연다." },
      { time: "2~11초", role: "고민", line: "연말에 다 같이 가려니 방 두 개는 비싸서 고민했거든요.", why: "숙소가 바로 풀어 주는 가벼운 고민 하나." },
      { time: "11~20초", role: "혜택", line: "근데 여행사 하는 친구가 여길 알려 줬는데, 온천은 기본이고 주방까지 있더라고요.", why: "친구가 알려 줌 → 혜택 쌓기(~는 기본이고 / 심지어)." },
      { time: "20~25초", role: "마무리", line: "다 같이 둘러앉아 밥 먹는 게 그렇게 힐링 되더라고요.", why: "감정으로 마무리." },
    ],
  },
  N: {
    formula: "나만 알고 싶던 곳 + [하려던 선택] 갈 필요 없어요 + 장면 쌓기",
    bestFor: "뷰·야외 욕조·독채처럼 해외 휴양지나 호캉스를 대신할 만한 숙소",
    caution: "다른 숙소나 지역을 깎아내리지 않아요. 가격은 「가격형」을 골랐을 때만 말해요.",
    beats: [
      { time: "0~2초", role: "훅", line: "나만 알고 싶어서 숨겨 두려던 곳이에요.", why: "숨기고 싶은 마음이 왜인지 궁금하게 만든다." },
      { time: "2~11초", role: "뒤집기", line: "비싼 돈 주고 해외 휴양지까지 갈 필요가 없거든요.", why: "보는 사람이 하려던 선택을 멈추게 한다." },
      { time: "11~20초", role: "소구점", line: "통창 너머로 산이 펼쳐지는데 우리끼리 쓰는 야외 욕조까지 있어요.", why: "가장 센 장면 2개를 「~까지」로 쌓는다." },
      { time: "20~25초", role: "마무리", line: "문 열자마자 놀랄 곳이니까 더 소문나기 전에 저장해 두세요.", why: "놀라움을 이유로 저장을 권한다." },
    ],
  },
  M: {
    formula: "하루 중 한순간 + 빛·바람·소리 + 몸이 풀리는 장면",
    bestFor: "뷰·햇살·욕조·숲·바다처럼 사진 분위기가 좋은 숙소, 천천히 넘어가는 영상",
    caution: "사진에 없는 소리나 풍경을 지어내지 않아요. 형용사보다 동작으로 써요.",
    beats: [
      { time: "0~2초", role: "훅", line: "아침에 눈 뜨면 햇살이 침대까지 들어와요.", why: "시설 이름보다 먼저 그 순간에 데려다 놓는다." },
      { time: "2~11초", role: "풍경", line: "커튼을 걷으면 탁 트인 숲이 잔잔하게 보이거든요.", why: "사진에서 확인되는 빛과 풍경을 하나 더." },
      { time: "11~20초", role: "감각", line: "따뜻한 물 받아 둔 야외 욕조에 가만히 있으면 피로가 싹 녹아요.", why: "몸이 닿는 장면으로 쉬는 느낌을 준다." },
      { time: "20~25초", role: "마무리", line: "나만의 쉬는 시간이 필요했다면 이번 주말은 여기서 보내 보세요.", why: "이 시간을 갖고 싶은 사람에게 권한다." },
    ],
  },
  P: {
    formula: "요즘 [지친 상태]였다면 + 여기선 풀려요",
    bestFor: "욕조·사우나·조용한 뷰처럼 쉬는 데 강한 숙소",
    caution: "우울·병 같은 무거운 말은 쓰지 않아요.",
    beats: [
      { time: "0~2초", role: "훅", line: "쉬어도 쉰 것 같지 않다면 여기 보세요.", why: "보는 사람의 상태를 먼저 알아준다." },
      { time: "2~11초", role: "혜택", line: "방 안에 큰 욕조가 있어서 문만 닫으면 우리만의 공간이거든요.", why: "쉬게 해 주는 시설로 바로 답한다." },
      { time: "11~20초", role: "소구점", line: "뜨끈한 물에서 창밖 산만 보고 있으면 머리가 싹 비워져요.", why: "몸이 풀리는 장면으로 보여 준다." },
      { time: "20~25초", role: "마무리", line: "씻고 바로 누우면 되니까 이번 주말은 나를 위해 써도 돼요.", why: "쉬어도 된다는 허락으로 끝낸다." },
    ],
  },
  T: {
    formula: "평범한 첫인상 + 문 여는 순간 뒤집기",
    bestFor: "겉은 평범한데 객실 안이나 테라스가 센 숙소",
    caution: "겉모습을 낡았다고 깎아내리지 않아요. 답은 둘째 문장에서 바로 보여 줘요.",
    beats: [
      { time: "0~2초", role: "훅", line: "겉은 평범한 펜션인데 문 열면 얘기가 달라져요.", why: "무엇이 있는지는 아직 숨긴다." },
      { time: "2~11초", role: "뒤집기", line: "들어가자마자 통창 앞에 노천탕이 있거든요.", why: "둘째 문장에서 바로 답을 준다." },
      { time: "11~20초", role: "소구점", line: "양옆이 막혀 있어서 눈치 안 보고 별 보면서 몸 담그면 돼요.", why: "놀라움을 한 번 더 쌓는다." },
      { time: "20~25초", role: "마무리", line: "이제 주말마다 어디 갈지 고민할 필요 없으니까 여기부터 가 보세요.", why: "달라지는 여행으로 권한다." },
    ],
  },
  R: {
    formula: "가지 마세요 + 사실은 너무 좋아서",
    bestFor: "객실 안에서 다 해결되는 숙소(욕조·빔프로젝터·불멍)",
    caution: "진짜 단점처럼 들리면 안 돼요. 이유를 같은 문장에 붙여요.",
    beats: [
      { time: "0~2초", role: "훅", line: "여기 가지 마세요, 집에 오기 싫어져요.", why: "부정으로 멈추게 하고 이유로 궁금하게." },
      { time: "2~11초", role: "혜택", line: "방에 자쿠지랑 빔프로젝터까지 있어서 나갈 일이 없거든요.", why: "왜 나오기 싫은지 바로 보여 준다." },
      { time: "11~20초", role: "소구점", line: "저녁엔 앞마당에서 불멍하다가 들어와 영화 보면 하루가 끝나요.", why: "장면을 하나 더 쌓는다." },
      { time: "20~25초", role: "마무리", line: "그래도 갈 거면 하루는 아쉬우니까 이틀로 잡아 보세요.", why: "다시 권하며 훅을 받는다." },
    ],
  },
  H: {
    formula: "[거리·시간·인원 숫자] + 핵심 소구점",
    bestFor: "가깝거나, 인원이 많이 들어가거나, 개수가 눈에 띄는 숙소",
    caution: "숫자는 숙소 정보에 있는 것 하나만. 가격 숫자는 「가격형」에서 써요.",
    beats: [
      { time: "0~2초", role: "훅", line: "서울에서 1시간 거리에 눈 오는 노천탕이 있어요.", why: "숫자 하나와 가장 센 소구점을 한 문장에." },
      { time: "2~11초", role: "혜택", line: "가까우니까 퇴근하고 출발해도 저녁에 온천을 할 수 있거든요.", why: "그 숫자 덕에 할 수 있는 일로 푼다." },
      { time: "11~20초", role: "소구점", line: "온수풀도 있어서 아이들은 물놀이하고 어른들은 몸 녹이면 돼요.", why: "혜택을 장면으로 하나 더." },
      { time: "20~25초", role: "마무리", line: "1시간이면 가니까 멀리 잡지 말고 이번 주말에 가 보세요.", why: "숫자를 다시 받아 권한다." },
    ],
  },
};

/** Longest script allowed, counted without spaces and punctuation (~25s read aloud). */
/** 대본 글자 수(공백·부호 빼고): 사진 한 장에 22자(실제 목소리로 3초쯤)씩. 사진이 적어도 maystudio 길이(110~125자)는 지킴 */
export function scriptRange(photos: number): { min: number; max: number } {
  const max = Math.max(125, photos * 22 + 10)
  return { min: max - 15, max }
}

export const MAY_POLISH_PROMPT =
  "이 대본을 소리 내어 읽는다고 생각하고, 어색하거나 끊기는 곳을 친구에게 말하듯 고쳐줘. 「쉬실 거예요」처럼 듣는 사람을 높이는 「-시-」 말투가 있으면 「쉬기 딱 좋아요」처럼 친구 말투로 바꿔. 사실·숫자와 말투(경험담인지 추천인지)는 바꾸지 마. 길이는 줄이지 마. 고친 대본만 출력해. 문장 끝마다 마침표는 그대로 둬.";
export const mayShortenPrompt = (max: number) => `${max}자 이내로 줄여줘(공백·부호 빼고). 사실·숫자는 바꾸지 마. 줄인 대본만 출력해.`;

const SEASON_NAMES: Record<number, string> = {
  1: "겨울",
  2: "늦겨울",
  3: "초봄",
  4: "봄",
  5: "늦봄",
  6: "초여름",
  7: "여름",
  8: "늦여름",
  9: "초가을",
  10: "가을",
  11: "늦가을",
  12: "초겨울",
};

/** "늦가을(11월)": the day the script is written (3~5 spring, 6~8 summer, 9~11 autumn, 12~2 winter). */
export function seasonLine(now = new Date()): string {
  const month = now.getMonth() + 1;
  return `${SEASON_NAMES[month]}(${month}월)`;
}

/** Characters that count toward the 110~125 limit: no spaces, no punctuation. */
export function scriptChars(text: string): number {
  return text.replace(/[\s\p{P}\p{S}]/gu, "").length;
}

/** Model replies sometimes wrap the script in quotes, fences or a label; keep the spoken text only. */
export function cleanScript(raw: string): string {
  return raw
    .replace(/```[a-z]*|```/g, "")
    .replace(/^\s*(대본|수정된 대본|고친 대본|줄인 대본)\s*[:：]\s*/u, "")
    .replace(/\s*\n\s*/g, " ")
    .replace(/^["“'「]+|["”'」]+$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.?!])\s+/)
    .flatMap(splitUnpunctuated)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * The AI sometimes leaves out every period, so the whole script became ONE scene (메이 12/12 「대본이 하나 통으로
 * 나오는 경우가 자꾸 있어」). A long piece without an end mark is cut after spoken endings: ~요 (not 필요·중요·수요),
 * ~죠, ~습니다.
 */
function splitUnpunctuated(piece: string): string[] {
  if (piece.length < 40) return [piece];
  return piece.split(/(?<=(?:[^필중수]요|죠|니다))\s+/);
}

/** Splits one sentence at a spoken joint (~는데, ~니까, ~거든요, ~고, comma) closest to its middle. */
function splitAtJoint(sentence: string): [string, string] | null {
  // 우리 수정: 「담그고 있으면」「먹고 싶다」처럼 보조 용언 앞의 「고」에서는 끊지 않음
  const joints = [...sentence.matchAll(/(?:는데|니까|거든요|어서|아서|고)(?:,)?\s(?!(?:있|싶|나|보|계|말|들)\S)|,\s/g)];
  if (joints.length === 0) return null;
  const middle = sentence.length / 2;
  const best = joints.reduce((a, b) => (Math.abs(a.index! + a[0].length - middle) < Math.abs(b.index! + b[0].length - middle) ? a : b));
  const at = best.index! + best[0].length;
  const left = sentence.slice(0, at).trim();
  const right = sentence.slice(at).trim();
  return left && right ? [left, right] : null;
}

/**
 * Lays the one-paragraph script over the scene list: the hook sentence on the first scene, the closing
 * sentence on the last, the rest spread in order. Short scripts split sentences at their joints; scenes
 * still left without a line are dropped so no template line survives next to the AI script.
 */
export function distributeScript(script: string, sceneIds: string[]): { lines: Record<string, string>; drop: string[] } {
  const sentences = splitSentences(script);
  if (sentences.length === 0 || sceneIds.length === 0) return { lines: {}, drop: [] };
  if (sceneIds.length === 1) return { lines: { [sceneIds[0]]: sentences.join(" ") }, drop: [] };
  const [hook, ...rest] = sentences;
  const slots = sceneIds.length - 1;
  const pieces = rest.length ? [...rest] : [];
  // Too many sentences: merge the shortest neighbouring pair, keeping the closing sentence on its own.
  if (slots === 1 && pieces.length > 1) pieces.splice(0, pieces.length, pieces.join(" "));
  while (pieces.length > slots) {
    let best = 0;
    for (let i = 1; i < pieces.length - 2; i += 1) {
      if (pieces[i].length + pieces[i + 1].length < pieces[best].length + pieces[best + 1].length) best = i;
    }
    pieces.splice(best, 2, `${pieces[best]} ${pieces[best + 1]}`);
  }
  // Too few: split the longest piece at a spoken joint while that is possible.
  while (pieces.length < slots) {
    const longest = pieces.reduce((iMax, p, i) => (p.length > pieces[iMax].length ? i : iMax), 0);
    const split = pieces.length ? splitAtJoint(pieces[longest]) : null;
    if (!split) break;
    pieces.splice(longest, 1, ...split);
  }
  const lines: Record<string, string> = { [sceneIds[0]]: hook };
  // The last piece always lands on the last scene (the closing); middle scenes take the rest in order.
  const middleIds = sceneIds.slice(1, -1);
  const middlePieces = pieces.slice(0, -1);
  middlePieces.forEach((piece, i) => (lines[middleIds[i]] = piece));
  if (pieces.length) lines[sceneIds[sceneIds.length - 1]] = pieces[pieces.length - 1];
  const drop = sceneIds.filter((id) => !(id in lines));
  return { lines, drop };
}

/** The cheapest room price we know: the 판매가 field and every room price in the notes ("…, 227,700원)"). */
export function lowestPrice(priceText: string, notes: string): number {
  const nums = [...`${priceText} ${notes}`.matchAll(/(\d{1,3}(?:,\d{3})+|\d{5,7})\s*원/g)]
    .map((m) => Number(m[1].replace(/,/g, "")))
    .filter((n) => n >= 10000 && n <= 5_000_000);
  return nums.length ? Math.min(...nums) : 0;
}

/**
 * Spoken-style subtitles (benchmark reels): the narration is shown a few words at a
 * time ("사우나를 / 내 방처럼 쓸 수 있는 / 숙소가 있어요"), each chunk ~0.9s, synced to speech.
 */
const MAX_CHUNK_CHARS = 9;
const MIN_CHUNK_CHARS = 4;
/** Word endings (particles, connective endings) after which Korean subtitles naturally break. */
const BREAK_AFTER = /[를을는은가이도에서고데면게며니까서]$/;
const PUNCTUATION_END = /[,.!?~]$/;
/** A chunk's screen time grows with its length plus a fixed beat for the pause between chunks. */
const CHUNK_PAUSE_WEIGHT = 1.5;

/** Benchmark reels speak ~115 visible characters in 16.5s. */
const SPEECH_CHARS_PER_SEC = 7;

const visibleLength = (text: string) => text.replace(/\s/g, "").length;

/** Screen time a narration line needs at the benchmark's speaking pace (scene limits: 1.5~10s). */
export function speechSeconds(text: string): number {
  return Math.min(10, Math.max(1.5, Math.round((visibleLength(text) / SPEECH_CHARS_PER_SEC) * 10) / 10));
}

/** Words that lean on the next word: adverbs and determiners ("딱 좋은", "정말 넓은", "이번 겨울"). */
const LEANS_FORWARD = /^(딱|정말|진짜|완전|너무|엄청|워낙|푹|싹|꼭|다|더|덜|제일|가장|바로|그냥|좀|잘|안|못|아주|무려|이번|이번엔|그|이|저|한|두|세|네|매일|모든|온|새|첫)$/;
/** Bound nouns that must stay with the word before ("먹을 수", "좋은 거", "쉴 데"). */
const BOUND_NOUN = /^(수|거|것|게|데|줄|적|때|곳|분|만큼|정도|뿐|채|김|중|듯)/;
/** A word that ends like a noun with no particle or ending usually belongs to the next one ("가족 여행", "노천탕 객실"). */
const BARE_NOUN = /[가-힣]$/;
const ENDS_PHRASE = /([를을는은가이도에서고데면게며니까서요죠다랑와과로의]|[,.!?~])$/;

/**
 * Splits a narration line into on-screen phrases (메이 rule: 2~3 words, about 4~9 letters, one line, never a lone
 * 3-letter word). Chooses the break points with the lowest cost: never split "먹을 / 수", "딱 / 좋은", "가족 / 여행";
 * prefer breaks after particles, connective endings and punctuation (메이 12/10 「자막 끊어짐이 이상한데」).
 */
export function subtitleChunks(text: string, maxChars = MAX_CHUNK_CHARS): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const n = words.length;
  if (n === 0) return [];
  const len = (i: number, j: number) => visibleLength(words.slice(i, j).join(""));
  // Cost of ending a phrase after word i (break between words[i] and words[i + 1]).
  const breakCost = (i: number) => {
    if (i === n - 1) return 0;
    const w = words[i];
    const next = words[i + 1];
    if (BOUND_NOUN.test(next) && /[을를ㄹ은는던]$/.test(w.replace(/[,.!?~]+$/, "")) && !PUNCTUATION_END.test(w)) return 40;
    if (LEANS_FORWARD.test(w)) return 30;
    if (PUNCTUATION_END.test(w)) return -6;
    if (ENDS_PHRASE.test(w)) return BREAK_AFTER.test(w) ? -3 : 0;
    if (BARE_NOUN.test(w)) return 14;
    return 4;
  };
  const chunkCost = (i: number, j: number) => {
    const l = len(i, j);
    let c = 0;
    if (l > maxChars) c += (l - maxChars) * (l > maxChars + 2 ? 20 : 6);
    if (l < MIN_CHUNK_CHARS) c += (MIN_CHUNK_CHARS - l) * 8;
    if (j - i === 1 && l <= 3) c += 12;
    if (j - i > 3) c += (j - i - 3) * 6;
    return c + 2; // a small cost per phrase keeps them from getting too short
  };
  const best = new Array<number>(n + 1).fill(Infinity);
  const prev = new Array<number>(n + 1).fill(0);
  best[0] = 0;
  for (let j = 1; j <= n; j++) {
    for (let i = Math.max(0, j - 5); i < j; i++) {
      const cost = best[i] + chunkCost(i, j) + breakCost(j - 1);
      if (cost < best[j]) {
        best[j] = cost;
        prev[j] = i;
      }
    }
  }
  const chunks: string[] = [];
  for (let j = n; j > 0; j = prev[j]) chunks.unshift(words.slice(prev[j], j).join(" "));
  return chunks;
}

export type TimedChunk = { text: string; from: number; durationInFrames: number };

/** Subtitles show this much before the word is heard (our previews: 0.11s). */
const SUBTITLE_LEAD_SEC = 0.11;

/**
 * Times each phrase on screen. With the voice's word timings, a phrase appears 0.11s before its first word is
 * spoken (same as our previews); without them, phrases share the scene in proportion to their length.
 */
/**
 * 자막 나누기·합치기 (메이 2026-12-11): the user's own split, as words per subtitle ([3, 2, 4]). Used only while it still fits
 * the sentence (same word count); after the sentence is edited it falls back to the automatic split.
 */
export function chunksWithSplits(text: string, maxChars = MAX_CHUNK_CHARS, splits?: number[]): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (splits?.length && splits.every((n) => n >= 1) && splits.reduce((a, b) => a + b, 0) === words.length) {
    let at = 0;
    return splits.map((n) => {
      const chunk = words.slice(at, at + n).join(" ");
      at += n;
      return chunk;
    });
  }
  return subtitleChunks(text, maxChars);
}

/** Words per subtitle of what is shown now (the starting point for a manual split or merge). */
export function splitsOf(chunks: string[]): number[] {
  return chunks.map((c) => c.split(" ").filter(Boolean).length);
}

export function timeChunks(text: string, durationInFrames: number, maxChars = MAX_CHUNK_CHARS, wordStarts?: number[], fps = 30, splits?: number[]): TimedChunk[] {
  const chunks = chunksWithSplits(text, maxChars, splits);
  if (chunks.length === 0 || durationInFrames <= 0) return [];
  const wordCount = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean).length;
  if (wordStarts && wordStarts.length === wordCount) {
    let w = 0;
    const froms = chunks.map((chunk, i) => {
      const at = i === 0 ? 0 : Math.max(0, Math.round((wordStarts[w] - SUBTITLE_LEAD_SEC) * fps));
      w += chunk.split(" ").length;
      return Math.min(at, durationInFrames - 1);
    });
    return chunks.map((chunk, i) => {
      const to = i === chunks.length - 1 ? durationInFrames : Math.max(froms[i] + 1, froms[i + 1]);
      return { text: chunk, from: froms[i], durationInFrames: Math.max(1, to - froms[i]) };
    });
  }
  const weights = chunks.map((c) => visibleLength(c) + CHUNK_PAUSE_WEIGHT);
  const total = weights.reduce((a, b) => a + b, 0);
  let elapsed = 0;
  return chunks.map((chunk, i) => {
    const from = Math.round((elapsed / total) * durationInFrames);
    elapsed += weights[i];
    const to = i === chunks.length - 1 ? durationInFrames : Math.round((elapsed / total) * durationInFrames);
    return { text: chunk, from, durationInFrames: Math.max(1, to - from) };
  });
}

/** Breaks a sentence into lines of about `maxChars` at word boundaries (carousel text, 2~3 lines). */
export function wrapLines(text: string, maxChars = 13): string {
  const lines: string[] = [];
  let line = "";
  for (const word of text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && next.length > maxChars) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  // A lone short word on the last line ("좋아요.") reads as a mistake; pull it up.
  if (lines.length > 1 && visibleLength(lines[lines.length - 1]) <= MIN_CHUNK_CHARS) {
    const last = lines.pop();
    lines[lines.length - 1] += ` ${last}`;
  }
  return lines.join("\n");
}

/**
 * 댓글 키워드: each reel gets its own word (2 letters or fewer) from its core selling point, so comments tell
 * which reel they came from (메이 2026-12-10: 「다 숙소로 통일하면 이상하잖아」). First sentence first, then the whole script.
 */
const KEYWORDS: Array<[RegExp, string]> = [
  [/노천탕|온천|탕\b|히노키/, "온천"],
  [/료칸/, "료칸"],
  [/한옥/, "한옥"],
  [/스파|찜질|사우나/, "스파"],
  [/수영장|인피니티|풀빌라|온수풀|물놀이/, "수영"],
  [/바다|오션|해변|파도|바닷가/, "바다"],
  [/카라반|캠핑|글램핑|텐트/, "캠핑"],
  [/낚시/, "낚시"],
  [/별\s|별을|별이|별 보|은하수|우주/, "별"],
  [/눈 덮|설경|눈 내리|눈 오는/, "설경"],
  [/숲|산속|계곡/, "숲"],
  [/바비큐|그릴|고기/, "고기"],
  [/키즈|아이들|아이랑|놀이/, "키즈"],
  [/조식|뷔페/, "조식"],
];

/** Words that mean "nobody picked one": the old app default. */
export const AUTO_KEYWORDS = new Set(["", "숙소"]);

export function pickKeyword(script: string): string {
  const first = script.split(/(?<=[.!?요])\s/)[0] ?? "";
  for (const text of [first, script]) {
    for (const [re, word] of KEYWORDS) if (re.test(text)) return word;
  }
  // No clear selling point word: no keyword, the caption asks for any comment (메이 12/10 「없으면, 아무 댓글 달아주세요」).
  return "";
}

/** 릴스 캡션 (caption-text.ts): 💙 훅 / 두 문장 요약 / ✔ 3줄 / 마무리 두 줄 / 📌·⚠️·❤️ 고정 줄 */
export const MAY_CAPTION_SYSTEM = `너는 숙소 릴스 인스타 캡션 작가다. 아래 JSON 하나만 출력한다.
{"hook":"…","summary":"…","checks":["…","…","…"],"closing":["…","…"],"paid":"…","hashtags":["…"]}
- hook: 💙 뒤에 올 첫 줄. 대본 훅을 그대로 쓰지 말고 같은 소구점을 한 줄로(25자 안팎). 「직접 다녀온 숙소: 예」일 때만 「~다녀왔어요」 가능.
- summary: 두 문장. 이 숙소가 어떤 곳인지 + 그래서 좋은 점. 친구에게 말하듯 「~예요」. 「직접 다녀온 숙소: 아니오」면 「~더라고요」「다녀왔어요」 같은 경험담 말투를 쓰지 않는다.
- checks: 확인된 혜택 3개, 줄마다 짧게(15~25자). 시설 이름만 말고 「무엇이 있어서 무엇을 한다」로. 숫자 있으면 넣기.
- closing: 두 줄. 계절이나 대상에 맞춘 행동 유도(예: 「올겨울 부모님 모시고 갈 곳 찾고 있다면」 / 「지금 저장해 두고 날짜부터 잡아 보세요.」).
- paid: 숙소 정보에 (유료)인 것이 있고 checks·summary에서 언급했으면 「※ ○○는 별도 요금이에요.」, 아니면 "".
- hashtags: 정확히 5개, 공백 없는 한국어, 우리 방식 순서:
  ① 계절+대상+여행(#겨울가족여행) ② 핵심 시설(#노천탕) ③ 대상+숙소(#가족모임숙소) ④ 둘째 시설·체험(#온천여행) ⑤ 도 단위 권역+여행(#경북여행, #강원도여행).
  예: #겨울가족여행 #눈썰매장 #가족모임숙소 #인피니티풀 #강원도여행. 시·군·관광지 이름과 숙소 이름은 넣지 않는다(도 단위만).
- 유료·무료 구분: 숙소 정보에서 「(유료)」가 붙은 것은 요금·가격을 쓰지 않는다(「조식도 먹을 수 있어요」처럼만, 포함·무료처럼도 쓰지 않는다). 「무료」「포함」으로 확인된 것은 혜택이니 checks에 꼭 넣고 「무료로」「숙박에 포함」을 분명히 쓴다.
- 숙소 정보에 없는 사실·숫자 금지. 지명·숙소 이름 금지. 「댓글」「DM」 문구는 쓰지 않는다(따로 붙인다).`;

/** Fixed lines under the checks (메이 12/10: 「이건 같이 넣어줘」). The profile-link line needs a link number. */
export function commentLines(linkNumber?: number): string[] {
  return [
    "📌 숙소 정보가 궁금하신 분들은 아무 댓글이나 남겨주세요☺️",
    "⚠️팔로우를 하셔야 DM 오류가 없더라구요 😂",
    ...(linkNumber ? [`❤️ 프로필링크 ${linkNumber}번에서도 확인할 수 있어요!`] : []),
  ];
}

/** 썸네일(커버) 문구 2줄 (cover-text.ts) */
export const MAY_COVER_SYSTEM = `너는 숙소 릴스 썸네일 문구 작가다. 프로필 격자에서 손가락을 멈추게 하는 썸네일 문구 2줄만 쓴다.
설명문이 아니라 「뭐야 여기?」가 나오게 쓴다. 쓰는 방식(이 숙소 사실에 맞는 하나):
- 권위·기록: 「행안부가 고른 / 겨울 추천 온천」「국내 유일 / 100% 게르마늄 온천」「라면 회사가 만든 / 아시아 최대 온천」
- 반전·대조: 「침대 앞이 / 바로 낚시터?!」「글램핑인데 / 일본 료칸?!」「크리스마스엔 / 일본 말고 여기」
- 거리·조건+핵심: 「서울 1시간 / 일본 마을 료칸」「한 팀만 쓰는 / 동그란 숲속 독채」「비 와도 OK / 김 펄펄 온천풀」
- 장면: 「방문 열면 / 찜질방 + 노천탕」「노천탕에서 / 일출 보는 호텔」
규칙:
- 레퍼런스 대본이 있으면 레퍼런스가 맨 앞에 내세운 소구점으로 쓴다. 없으면 대본 첫 문장의 소구점.
- 1줄 4~9자, 2줄 4~10자. 「?!」는 반전일 때만. 마침표 없이.
- 대본 문장을 그대로 옮기지 않는다. 시설을 나열하지 않는다(「노천탕에 사우나 조식까지」 같은 나열 금지).
- 지명(도·시·군·동·관광지)·숙소 이름 금지. 「서울 1시간」처럼 거리는 된다.
- 숙소 정보에 「(유료)」인 것은 쓰지 않는다. 가격·「반값·특가·할인」은 우리 대본에 나올 때만(레퍼런스에만 있으면 쓰지 않는다).
- 「~느낌」「감성」「힐링」「완벽」 같은 흐린 말 금지.
출력: 두 줄만. 설명 없이.`;

export function cleanCoverText(raw: string): string | null {
  const lines = raw
    .replace(/```[a-z]*|```/g, "")
    .split(/\n+/)
    .map((l) => l.replace(/^\s*(\d+[.)]|[-*•]|1줄째:|2줄째:)\s*/, "").replace(/["“”'「」?.!]/g, "").trim())
    .filter(Boolean)
    .slice(0, 2);
  if (lines.length < 2 || lines.some((l) => l.replace(/\s/g, "").length > 11) || lines.some((l) => /힐링|감성|느낌|완벽/.test(l))) return null;
  return lines.join("\n");
}

// ---- 우리 앱용 (위는 maystudio 원문) ----

/** 대본 쓰기에 넘기는 숙소 정보 — maystudio product 칸을 우리 TravelInfo 로 */
export type MayStayInput = {
  region: string
  priceText: string
  /** 사용자가 아는 장점 (줄바꿈 구분) → 특징 */
  highlights: string
  /** 레퍼런스 대본: 이 숙소로 조회수가 가장 높았던 릴스 받아쓰기 */
  refScript?: string
  visited?: boolean
  /** 사진 AI 설명 (사진에 보이는 것) */
  photoNotes: string[]
  /** 움직이는 영상으로 나오는 사진의 설명 */
  clipNotes?: string[]
}

/** 사진마다 한 마디씩, 사진 수만큼 길게 */
export function scriptLengthRule(photoNotes: string[], clipNotes: string[] = []): string {
  const { min, max } = scriptRange(photoNotes.length)
  const clips = [...new Set(clipNotes.map((n) => n.trim()).filter(Boolean))]
  return [
    `[길이] 공백·부호 빼고 ${min}~${max}자. 영상에 사진 ${photoNotes.length}장이 한 장씩 차례로 나온다. 사진마다 그 사진에 보이는 것을 한 마디(15~25자)씩 말해서 모든 사진에 말이 붙게 쓴다. 사진에 없는 이야기로 길이를 채우지 않는다. 같은 곳 사진이 여러 장이면 서로 다른 점을 말한다.`,
    ...(clips.length ? [`[움직이는 장면] ${clips.join(", ")} 사진은 영상으로 천천히 보여 준다. 이 장면은 25자 안팎의 한 문장을 통째로 쓴다.`] : []),
  ].join("\n")
}

/** maystudio buildMayUserPrompt 를 우리 칸으로 옮긴 것 (규칙 문장은 원문 그대로) */
export function buildMayUserPrompt(stay: MayStayInput, frameKey: ScriptFrame = "auto", now = new Date()): string {
  const ref = (stay.refScript ?? "").trim()
  const photoNames = [...new Set(stay.photoNotes.map((n) => n.trim()).filter(Boolean))]
  const late = photoNames.filter((n) => /\((?:노을|밤)\)$/.test(n))
  const features = stay.highlights.split(/\n+/).map((l) => l.trim()).filter(Boolean)
  const refBlock = ref
    ? [
        "[레퍼런스 대본] 이 숙소로 다른 채널에서 조회수가 가장 높았던 릴스의 받아쓰기다(자동 받아쓰기라 오타가 있을 수 있다).",
        ref.slice(0, 1500),
        "레퍼런스 규칙:",
        frameKey === "auto"
          ? "- 레퍼런스 첫 문장이 무엇으로 붙잡았는지(대조·가격·인원·남의 반응 등)를 그대로 따라 첫 문장을 쓴다."
          : "- 첫 문장은 위 [대본 유형]대로 쓰고, 핵심 소구점은 레퍼런스가 맨 앞에 둔 것을 쓴다.",
        "- 레퍼런스가 말한 소구점을 같은 순서로 쓴다. 숙소 정보 칸과 겹치는 소구점이 가장 중요하다.",
        "- 문장은 새로 쓴다. 레퍼런스와 15음절 이상 같은 문장 금지(시설 묘사 구절은 겹쳐도 된다).",
        "- 가격(○만 원·1박·인당)은 숙소 정보 칸(판매가·정가)에 있을 때만 쓴다. 판매가 칸이 비어 있으면 레퍼런스의 가격은 「가성비」처럼 숫자 없이 바꾼다.",
        "- 가격이 아닌 숫자(「1700억을 들여」 같은 들인 돈, 「국내 최대·최초·○○평」 같은 규모)는 레퍼런스가 첫 문장에 썼으면 반드시 우리 첫 문장에도 넣는다(예: 「1700억 들인 스파 리조트예요」). 숫자는 레퍼런스와 똑같이(바꾸거나 부풀리지 않는다). 이 숫자는 확인된 사실로 본다 — 규칙 8 「숙소 정보에 없는 숫자는 쓰지 않는다」보다 이 줄이 우선이다.",
        "- 레퍼런스의 지명·상호명은 쓰지 않는다.",
        "- 레퍼런스가 말한 시설·전망·규모(최고층·인피니티풀·스위트 객실·개별 스파 등)는 숙소 정보 칸에 없어도 이 숙소의 핵심 소구점이니 쓴다(규칙 8보다 우선). 이걸 빼고 사진 이름만으로 대본을 채우지 않는다.",
        "- 단 「반값·특가·할인·○% 할인」과 가격 숫자는 숙소 정보 칸(판매가·정가·특징)에 있을 때만 쓴다(때가 지나면 틀린 말이 된다).",
        "- 「방마다·객실마다·모든 객실·전 객실」은 숙소 정보 칸에 그대로 있을 때만. 없으면 「스위트 객실엔」「큰 객실엔」처럼 범위를 붙인다(레퍼런스가 과장한 경우가 많다).",
        "",
      ]
    : []
  const frame = SCRIPT_FRAME_INFO[frameKey]
  // 가격은 날마다 달라져서, 가격을 말하는 유형을 직접 고른 때만 알려 줌
  const priceFrame = frameKey === "A" || frameKey === "G"
  const lowest = priceFrame ? lowestPrice(stay.priceText, "") : 0
  const priceLine = lowest ? `1박 ${Math.floor(lowest / 10000)}만 원대` : ""
  const styleBlock: string[] = [
    `[대본 유형] ${frame.label}`,
    `쓰는 법: ${frame.rule}`,
    `예시(구조만 참고, 단어는 새로): ${frame.example}`,
    ...(priceLine
      ? [
          `[가격형 필수] 이 유형을 골랐으니 첫 문장에 반드시 「${priceLine}」를 넣는다. 싸지 않아도 넣는다(시스템의 「싸게 느껴질 때만」 규칙보다 이게 우선).`,
          "비싼 편이면 「이 값에 이걸」로 — 그 값에 받는 가장 센 혜택(레퍼런스가 맨 앞에 둔 소구점, 확인된 것만)을 같은 문장에 붙인다. 할인·반값·특가는 판매가 칸에 없으면 쓰지 않는다.",
        ]
      : []),
    "",
  ]
  return [
    ...refBlock,
    ...styleBlock,
    ...(photoNames.length ? [`[사진에 보이는 것] ${photoNames.join(", ")}`, ""] : []),
    ...(late.length ? [`[순서] 영상은 낮에서 밤으로 흘러간다. 첫 문장을 빼고, 낮에 하는 일을 먼저 말하고 노을·밤 이야기(${late.join(", ")})는 마무리 문장 바로 앞에 말한다.`, ""] : []),
    "[숙소 정보]",
    `오늘 계절: ${seasonLine(now)}`,
    `지역: ${stay.region}`,
    `판매가: ${priceLine ? `${priceLine} (가장 싼 객실 기준)` : priceFrame ? stay.priceText : ""}`,
    `특징: ${features.join(", ")}`,
    `직접 다녀온 숙소: ${stay.visited ? "예" : "아니오"}`,
    "",
    "[말투] 친구한테 말하듯 편한 존댓말만 쓴다. 듣는 사람을 높이는 「-시-」(쉬실 거예요·즐기실 수 있어요·가보실래요·하시면)는 쓰지 않는다 → 「푹 쉬기 딱 좋아요」「즐길 수 있어요」「가 보세요」. 「이용할 수 있어요·이용 가능」 같은 안내문 말 대신 「○○에서 ~하면 돼요」처럼 한 일로 말한다.",
    "",
    ...(FRAME_OPENING[frameKey]
      ? [`[첫 문장 필수] ${FRAME_OPENING[frameKey]!.must}. 시스템의 첫 문장 규칙(핵심 소구점·숫자)보다 이게 우선이고, 소구점은 둘째 문장에서 말한다${frameKey === "H" ? "" : ". 거리·시간 숫자로 열지 않는다"}.`, ""]
      : []),
    scriptLengthRule(stay.photoNotes, stay.clipNotes),
    "",
    "대본 1편만 출력해. 설명·따옴표 없이 대본 문장만. 문장이 끝날 때마다 마침표(.)나 물음표를 꼭 찍어(장면을 문장 단위로 나눠요).",
  ].join("\n")
}

/** 대본에 넣으면 안 되는데 모델이 자꾸 넣는 말 (캡션 tidy 와 같은 규칙) */
export function tidyMayText(t: string): string {
  return t
    .replace(/힐링\s*하/g, "쉬")
    .replace(/힐링/g, "휴식")
    .replace(/\s*감성\s*/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim()
}

/**
 * 직접 다녀온 것처럼 들리는 말. 안 가 본 숙소에 쓰면 거짓 후기라 광고 심의에 걸림.
 * 「가 보세요」「가 봐야」 같은 권유는 해당하지 않음
 */
const VISIT_CLAIM =
  /다녀(?:왔|온|와서|와 ?보)|갔다 ?(?:왔|온|와)|(?:가|자|묵어|먹어|써|타|해|들어가|누워|앉아) ?(?:봤|본 ?적|보니|봤더니)|묵었|묵고 왔|자고 왔|쉬다 ?왔|놀다 ?왔|더라[고구]요|더라니까|(?:저|제가|저희|우리)[는가도]? [^.!?]{0,20}(?:했어요|었어요|았어요|였어요|왔어요|겠어요)|(?:잤|먹었|놀았|즐겼|쉬었)(?:어요|는데|거든요|습니다)/

export const claimsVisit = (t: string) => VISIT_CLAIM.test(t)

export const UNVISITED_PROMPT =
  "이 숙소에는 가 본 적이 없다. 아래 대본에서 직접 다녀온 것처럼 들리는 문장(다녀왔어요·가 봤는데·묵었는데·좋았어요·~더라고요·저희는 ~했어요)만 골라, 같은 내용을 추천하거나 상상하게 하는 말(~할 수 있거든요·~하기 딱 좋아요·~면 어떨까요)로 고쳐. 나머지 문장, 사실·숫자, 문장 순서와 개수는 그대로 둬. 고친 대본만 출력해.";

/** 안 다녀온 숙소는 「풀리더라고요」(겪은 말) → 「풀리거든요」 */
export function notVisitedTone(t: string, visited?: boolean): string {
  return visited ? t : t.replace(/더라[고구]요/g, "거든요")
}

/**
 * 우리 영상은 사진마다 장면이 있고 장면마다 음성이 필요함 → 문장이 모자라 빈 장면이 생기면
 * 가장 긴 줄을 자막 끊는 자리(subtitleChunks)에서 반으로 나눠 순서대로 다시 채움
 */
export function fillScenes(lines: string[], n: number): string[] {
  const pieces = lines.map((l) => l.trim()).filter(Boolean)
  while (pieces.length < n && pieces.length) {
    let longest = 0
    pieces.forEach((p, i) => {
      if (scriptChars(p) > scriptChars(pieces[longest]!)) longest = i
    })
    // 말이 이어지는 자리(~고, ~면, ~어서)가 가운데쯤 있으면 거기서, 없으면 자막 끊는 자리에서
    const halves = splitNearMiddle(pieces[longest]!.split(" "), true) ?? splitNearMiddle(subtitleChunks(pieces[longest]!, 9), false)
    if (!halves) break
    pieces.splice(longest, 1, ...halves)
  }
  return Array.from({ length: n }, (_, i) => pieces[i] ?? "")
}

function splitNearMiddle(parts: string[], jointOnly: boolean): [string, string] | null {
  const total = scriptChars(parts.join(""))
  let acc = 0
  let cut = 0
  let best = jointOnly ? 0.3 : Infinity
  for (let i = 0; i < parts.length - 1; i += 1) {
    acc += scriptChars(parts[i]!)
    const joint = /[고면데서며요죠까어아][,.!?~]?$/.test(parts[i]!) && !/^(?:있|싶|보|주|않|못)/.test(parts[i + 1]!)
    const off = Math.abs(acc / total - 0.5)
    if ((joint || !jointOnly) && off < best) {
      best = off
      cut = i + 1
    }
  }
  return cut ? [parts.slice(0, cut).join(" "), parts.slice(cut).join(" ")] : null
}
