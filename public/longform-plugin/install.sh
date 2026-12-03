#!/usr/bin/env bash
# 윙스 롱폼 템플릿 — 맥 한 번에 설치
# 실행: curl -fsSL https://storage.googleapis.com/video-renderer-storage/longform-plugin/install.sh | bash
# 하는 일: Claude Code 설치 → PATH 등록 → 윙스랩 플러그인 설치 → 키트(약 300MB) 받기·설치 → 무료 목소리(Supertonic) → 작업 폴더에서 Claude 열기
set -u
MARKET='https://storage.googleapis.com/video-renderer-storage/longform-plugin/marketplace.json'
PLUGIN='style-longform@wingslab'
BIN="$HOME/.local/bin"
Y=$'\033[33m'; G=$'\033[32m'; R=$'\033[31m'; C=$'\033[36m'; N=$'\033[0m'
step() { printf '\n%s[%s/5] %s%s\n' "$Y" "$1" "$2" "$N"; }
ok() { printf '%s  %s%s\n' "$G" "$1" "$N"; }
fail() { printf '\n%s[문제] %s%s\n이 창을 사진으로 찍어 보내 주시면 도와드릴게요.\n' "$R" "$1" "$N"; exit 1; }

printf '%s윙스 롱폼 템플릿 설치를 시작합니다. 10~20분 걸려요. 창을 닫지 마세요.%s\n' "$C" "$N"

# 1. Claude Code
step 1 'Claude Code 설치'
CLAUDE="${WINGS_CLAUDE_EXE:-}"
[ -z "$CLAUDE" ] && CLAUDE="$(command -v claude 2>/dev/null || true)"
[ -z "$CLAUDE" ] && [ -x "$BIN/claude" ] && CLAUDE="$BIN/claude"
if [ -n "$CLAUDE" ]; then ok "이미 설치되어 있어요: $CLAUDE"
else
  curl -fsSL https://claude.ai/install.sh | bash || fail 'Claude Code 설치에 실패했어요.'
  CLAUDE="$BIN/claude"; [ -x "$CLAUDE" ] || fail 'Claude Code 설치 파일을 찾지 못했어요.'
  ok '설치 완료'
fi

# 2. PATH — 다음에 새 터미널에서 claude 명령이 먹히도록
step 2 'claude 명령 경로 등록'
RC="$HOME/.zshrc"; [ -n "${BASH_VERSION:-}" ] && [ "${SHELL:-}" = "/bin/bash" ] && RC="$HOME/.bash_profile"
if [ -n "${WINGS_NO_PATH:-}" ]; then ok '(시험 모드: 건너뜀)'
elif grep -qs '.local/bin' "$RC"; then ok '이미 등록되어 있어요'
else printf '\nexport PATH="$HOME/.local/bin:$PATH"\n' >> "$RC"; ok "등록했어요 ($RC)"; fi
export PATH="$BIN:$PATH"

# 3. 플러그인
step 3 '윙스랩 플러그인 설치'
"$CLAUDE" plugin marketplace add "$MARKET" || true
"$CLAUDE" plugin install "$PLUGIN" || true
# 파이썬 없이 JSON 에서 설치 폴더만 뽑는다 (새 맥의 /usr/bin/python3 는 개발자 도구 설치 창을 띄움)
INSTALL_PATH="$("$CLAUDE" plugin list --json 2>/dev/null | sed -n 's/.*"installPath": *"\([^"]*wingslab[^"]*\)".*/\1/p' | head -1 | sed 's/\\\\/\//g')"
[ -n "$INSTALL_PATH" ] || fail '플러그인이 설치되지 않았어요.'
BOOT="$INSTALL_PATH/skills/style-longform/bootstrap.py"
[ -f "$BOOT" ] || fail "설치 도우미를 찾지 못했어요: $BOOT"
ok '설치 완료'

# 4. 키트 받기·설치 — 파이썬 3.8+ 이 없으면 uv 로 받아 쓴다
step 4 '키트 받기·설치 (약 300MB, 10~20분)'
PY=''
for c in python3 /usr/bin/python3; do
  p="$(command -v "$c" 2>/dev/null || true)"
  [ "$p" = /usr/bin/python3 ] && ! xcode-select -p >/dev/null 2>&1 && continue   # 개발자 도구 없는 맥의 가짜 python3
  if [ -n "$p" ] && "$c" -c 'import sys;sys.exit(0 if sys.version_info>=(3,8) else 1)' 2>/dev/null; then PY="$c"; break; fi
done
if [ -n "$PY" ]; then "$PY" -X utf8 "$BOOT" install
else
  echo '  파이썬이 없어서 uv 로 받아 씁니다'
  command -v uv >/dev/null 2>&1 || { curl -LsSf https://astral.sh/uv/install.sh | sh; export PATH="$BIN:$HOME/.cargo/bin:$PATH"; }
  uv run --no-project --python 3.12 -- python -X utf8 "$BOOT" install
fi
[ $? -eq 0 ] || fail '키트 설치가 끝나지 않았어요. 같은 명령을 다시 실행하면 받은 부분부터 이어서 해요.'

# 4-2. Gemini 키 등록 — 갤러리 [API 키 설정]에서 복사한 명령이면 키가 이미 들어 있다(WINGS_GEMINI_KEY)
printf '
%s[키] Gemini API 키 등록%s
' "$Y" "$N"
curl -fsSL https://storage.googleapis.com/video-renderer-storage/longform-plugin/key.sh | bash || echo '  키 등록을 건너뛰었어요. 나중에 갤러리 [API 키 설정]에서 하면 돼요.'
unset WINGS_GEMINI_KEY WINGS_FAL_KEY

# 4-3. 무료 목소리(Supertonic 3) — 실패해도 설치는 끝난 것 (Gemini 목소리로 만들 수 있다)
printf '
%s[목소리] 무료 목소리 설치 (키·요금 없이 내 컴퓨터에서 목소리, 약 600MB)%s
' "$Y" "$N"
curl -fsSL https://storage.googleapis.com/video-renderer-storage/longform-plugin/voice.sh | bash || printf '[90m  무료 목소리는 이번에 설치하지 못했어요 — 영상은 Gemini 목소리로 만들 수 있어요. 나중에 갤러리 [무료 목소리 받기]로 다시 하면 돼요.[0m
'

# 5. 작업 폴더에서 Claude 열기
step 5 '준비 끝 — Claude 열기'
KIT="${STYLE_LONGFORM_HOME:-$HOME/스타일롱폼}"
printf '\n%s========================================================\n' "$C"
echo ' 설치가 끝났어요! 이제 새 터미널 창에 Claude 가 열립니다.'
echo ' 처음 한 번만:'
echo '   ① 글자 모양 고르기 화면 → 그냥 Enter'
echo '   ② 로그인 방법 → 1번(Claude account with subscription) Enter'
echo '   ③ 브라우저가 열리면 Claude 계정으로 로그인 → 다시 터미널로'
echo '   ④ "스타일 롱폼 시작" 이라고 입력'
printf '========================================================%s\n' "$N"
if [ -z "${WINGS_NO_LAUNCH:-}" ] && command -v osascript >/dev/null 2>&1; then
  osascript -e "tell application \"Terminal\" to do script \"cd '$KIT' && '$CLAUDE'\"" -e 'tell application "Terminal" to activate' >/dev/null
fi
