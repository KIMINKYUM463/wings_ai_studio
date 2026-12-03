#!/usr/bin/env bash
# 윙스 롱폼 템플릿 — API 키 등록 (맥): Gemini(대본·목소리) + fal(그림)
# 실행: curl -fsSL https://storage.googleapis.com/video-renderer-storage/longform-plugin/key.sh | bash
# 키는 이 컴퓨터의 키트(mg-pipeline/.env)에만 저장한다. 어디로도 보내지 않는다.
KIT="${STYLE_LONGFORM_HOME:-$HOME/스타일롱폼}"
VPY="$KIT/mg-pipeline/.venv/bin/python"
[ -x "$VPY" ] || VPY="$KIT/mg-pipeline/.venv/Scripts/python.exe"
[ -x "$VPY" ] || { echo "[문제] 키트가 아직 설치되지 않았어요: $KIT"; exit 1; }
ask() {  # $1 이름 $2 키 받는 곳 — 안내는 화면(stderr)으로, 키만 출력
  echo '' >&2; echo "$1 키를 붙여 넣고(⌘V) Enter. 화면에는 보이지 않아요. 나중에 하려면 그냥 Enter." >&2
  command -v open >/dev/null 2>&1 && open "$2"
  local k; read -rs -p "$1 키: " k < /dev/tty; echo >&2; printf '%s' "$k"
}
GEM="${WINGS_GEMINI_KEY:-}"; FAL="${WINGS_FAL_KEY:-}"
if [ -z "$GEM$FAL" ]; then
  GEM="$(ask Gemini https://aistudio.google.com/apikey)"
  FAL="$(ask fal https://fal.ai/dashboard/keys)"
fi
clean() { printf '%s' "$1" | tr -d '[:space:]"'"'"''; }
GEM="$(clean "$GEM")"; FAL="$(clean "$FAL")"
[ -n "$GEM$FAL" ] || { echo '  건너뛰었어요. 나중에 이 명령을 다시 실행하면 돼요.'; exit 0; }
TMP="$(mktemp)"; trap 'rm -f "$TMP"' EXIT
{ [ -n "$GEM" ] && printf 'GEMINI_API_KEY=%s\n' "$GEM"; [ -n "$FAL" ] && printf 'FAL_KEY=%s\n' "$FAL"; } > "$TMP"; GEM=''; FAL=''
if "$VPY" -X utf8 "$KIT/mg-pipeline/mgp.py" keys --from "$TMP"; then echo '  ✅ API 키를 등록했어요.'
else echo '  [문제] 키 등록이 끝나지 않았어요. 이 창을 사진으로 보내 주세요.'; fi
