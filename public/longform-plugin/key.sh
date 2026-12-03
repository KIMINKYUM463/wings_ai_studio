#!/usr/bin/env bash
# 윙스 롱폼 템플릿 — Gemini API 키 등록 (맥)
# 실행: curl -fsSL https://storage.googleapis.com/video-renderer-storage/longform-plugin/key.sh | bash
# 키는 이 컴퓨터의 키트(mg-pipeline/.env)에만 저장한다. 어디로도 보내지 않는다.
KIT="${STYLE_LONGFORM_HOME:-$HOME/스타일롱폼}"
VPY="$KIT/mg-pipeline/.venv/bin/python"
[ -x "$VPY" ] || VPY="$KIT/mg-pipeline/.venv/Scripts/python.exe"
[ -x "$VPY" ] || { echo "[문제] 키트가 아직 설치되지 않았어요: $KIT"; exit 1; }
KEY="${WINGS_GEMINI_KEY:-}"
if [ -z "$KEY" ]; then
  echo ''; echo 'Gemini API 키를 등록합니다.'
  echo '  · 키가 없으면 지금 열리는 구글 AI Studio 페이지에서 [API 키 만들기]를 눌러 복사하세요.'
  echo '  · 아래에 붙여 넣고(⌘V) Enter. 화면에는 보이지 않아요. 나중에 하려면 그냥 Enter.'
  command -v open >/dev/null 2>&1 && open 'https://aistudio.google.com/apikey'
  read -rs -p 'Gemini API 키: ' KEY < /dev/tty; echo
fi
KEY="$(printf '%s' "$KEY" | tr -d '[:space:]"'"'"'')"
[ -n "$KEY" ] || { echo '  건너뛰었어요. 나중에 이 명령을 다시 실행하면 돼요.'; exit 0; }
case "$KEY" in AIza*|AQ.*) ;; *) echo '  ⚠ 보통 Gemini 키는 AIza 또는 AQ. 로 시작해요. 그래도 등록할게요.';; esac
TMP="$(mktemp)"; trap 'rm -f "$TMP"' EXIT
printf 'GEMINI_API_KEY=%s\n' "$KEY" > "$TMP"; KEY=''
if "$VPY" -X utf8 "$KIT/mg-pipeline/mgp.py" keys --from "$TMP"; then echo '  ✅ Gemini 키를 등록했어요.'
else echo '  [문제] 키 등록이 끝나지 않았어요. 이 창을 사진으로 보내 주세요.'; fi
