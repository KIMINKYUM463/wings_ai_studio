#!/usr/bin/env bash
# 윙스 롱폼 템플릿 — 무료 목소리(Supertonic 3) 설치 (맥)
# 실행: curl -fsSL https://storage.googleapis.com/video-renderer-storage/longform-plugin/voice.sh | bash
# 하는 일: 키트 전용 파이썬(.venv)에 Supertonic 설치 → 퀄좋은 목소리1~4 받기 → 음성 모델(약 380MB) 받기 → 시험 합성.
# API 키·요금 없이 이 컴퓨터에서 목소리를 만든다. 이미 설치돼 있으면 확인만 하고 빨리 끝난다. 실패하면 종료 코드 1.
set -u
BASE='https://storage.googleapis.com/video-renderer-storage/longform-plugin/voices'
Y=$'\033[33m'; G=$'\033[32m'; R=$'\033[31m'; C=$'\033[36m'; N=$'\033[0m'
step() { printf '\n%s[%s/4] %s%s\n' "$Y" "$1" "$2" "$N"; }
ok() { printf '%s  %s%s\n' "$G" "$1" "$N"; }
bad() { printf '\n%s[문제] %s%s\n이 창을 사진으로 찍어 보내 주시면 도와드릴게요.\n' "$R" "$1" "$N"; exit 1; }
want_sha() {
  case "$1" in
    hq1) echo f3db0ba652645e7279852665ad74cc2ad4f35d74e5be32b7e592791fab574834 ;;
    hq2) echo 78f484a89e4db6cd489e298199e98520934f0ed1ff03d0e46cc91ff6b5057386 ;;
    hq3) echo 8d277a182d770a91486152e319ab296700958376927d12cdca7e1a42dd0e78ff ;;
    hq4) echo 39d7210bd3c0abf56ab4a064db5fe5cbdc556d0773c6cd492a75d596a4ce0e4b ;;
  esac
}
sha_of() { shasum -a 256 "$1" | cut -d' ' -f1; }

KIT="${STYLE_LONGFORM_HOME:-$HOME/스타일롱폼}"
VPY="$KIT/mg-pipeline/.venv/bin/python"
[ -x "$VPY" ] || bad "키트가 아직 설치되지 않았어요: $KIT"
VDIR="$KIT/mg-pipeline/voices/supertonic"
export PYTHONUTF8=1 PYTHONIOENCODING=utf-8 HF_HUB_DISABLE_TELEMETRY=1
printf '%s무료 목소리(Supertonic 3) 설치를 시작합니다. 처음이면 5~10분 걸려요. 창을 닫지 마세요.%s\n' "$C" "$N"
echo "  키트: $KIT"

step 1 '목소리 프로그램 설치 (Supertonic 3 — 1~3분)'
"$VPY" -m pip install -q --disable-pip-version-check 'supertonic>=1.3,<2' || bad '목소리 프로그램을 설치하지 못했어요. 인터넷 연결을 확인하고 같은 명령을 다시 실행해 주세요.'
ok '설치 완료'

step 2 '목소리 4개 받기 (퀄좋은 목소리1~4)'
mkdir -p "$VDIR"
for n in hq1 hq2 hq3 hq4; do
  dst="$VDIR/$n.json"
  if [ -f "$dst" ] && [ "$(sha_of "$dst")" = "$(want_sha $n)" ]; then ok "$n 이미 있음"; continue; fi
  got=''
  for i in 1 2 3; do
    curl -fsSL --max-time 120 -o "$dst.part" "$BASE/$n.json" && [ "$(sha_of "$dst.part")" = "$(want_sha $n)" ] && { got=1; break; }
    sleep $((2 * i))
  done
  [ -n "$got" ] || { rm -f "$dst.part"; bad "목소리 $n 을 받지 못했어요. 같은 명령을 다시 실행해 주세요."; }
  mv -f "$dst.part" "$dst"; ok "$n 받음"
done

# 3·4단계: 모델 받기 + 시험 합성
TMPD="$(mktemp -d)"; PYF="$TMPD/wingsvoice.py"
cat > "$PYF" <<'PY'
import sys, json, time, numpy as np
from supertonic import TTS, Style
vdir, out = sys.argv[1], sys.argv[2]
print('', flush=True); print('\033[33m[3/4] 음성 모델 준비 (처음이면 약 380MB 받기 — 3~10분)\033[0m', flush=True)
t = TTS(model='supertonic-3')
f = lambda d: np.array(d['data'], np.float32).reshape(*d['dims'])
st = {}
for n in ('hq1', 'hq2', 'hq3', 'hq4'):
    j = json.load(open(f'{vdir}/{n}.json', encoding='utf-8')); st[n] = Style(f(j['style_ttl']), f(j['style_dp']))
print('  준비 완료 (목소리 4개 확인)', flush=True)
print('', flush=True); print('\033[33m[4/4] 시험 합성\033[0m', flush=True)
t0 = time.time()
w, _ = t.synthesize('안녕하세요. 무료 목소리 설치가 끝났어요.', voice_style=st['hq1'], lang='ko')
t.save_audio(w, out)
sec = w.shape[1] / t.sample_rate
assert sec > 1.0, sec
print(f'  {sec:.1f}초 음성을 {time.time() - t0:.1f}초 만에 만들었어요 → {out}', flush=True)
PY
"$VPY" -I -X utf8 "$PYF" "$VDIR" "$VDIR/시험_hq1.wav"; rc=$?
rm -rf "$TMPD"
[ $rc -eq 0 ] || bad '음성 모델을 받거나 시험 합성하지 못했어요. 인터넷 연결을 확인하고 같은 명령을 다시 실행해 주세요.'

if [ ! -f "$KIT/mg-pipeline/tools/tts_supertonic.py" ]; then
  printf '\n%s※ 지금 키트는 무료 목소리를 고르는 기능이 없는 예전 버전이에요. Claude 에게 "스타일 롱폼 업데이트" 라고 하면 바로 쓸 수 있어요.%s\n' "$Y" "$N"
fi
printf '\n%s✅ 무료 목소리 설치 끝 — 퀄좋은 목소리1~4 (hq1~hq4). Claude 에게 "무료 목소리로 해줘" 라고 하면 돼요.%s\n' "$G" "$N"
