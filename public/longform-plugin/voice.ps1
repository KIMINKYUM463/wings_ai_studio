# 윙스 롱폼 템플릿 — 무료 목소리(Supertonic 3) 설치 (윈도우)
# 실행: irm https://storage.googleapis.com/video-renderer-storage/longform-plugin/voice.ps1 | iex
# 하는 일: 키트 전용 파이썬(.venv)에 Supertonic 설치 → 퀄좋은 목소리1~4 받기 → 음성 모델(약 380MB) 받기 → 시험 합성.
# API 키·요금 없이 이 컴퓨터에서 목소리를 만든다. 이미 설치돼 있으면 확인만 하고 빨리 끝난다.
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}
$global:WingsVoiceOk = $false

function Install-WingsVoice {
  $ErrorActionPreference = 'Continue'
  $BASE = 'https://storage.googleapis.com/video-renderer-storage/longform-plugin/voices'
  $SHA = @{
    'hq1' = 'f3db0ba652645e7279852665ad74cc2ad4f35d74e5be32b7e592791fab574834'
    'hq2' = '78f484a89e4db6cd489e298199e98520934f0ed1ff03d0e46cc91ff6b5057386'
    'hq3' = '8d277a182d770a91486152e319ab296700958376927d12cdca7e1a42dd0e78ff'
    'hq4' = '39d7210bd3c0abf56ab4a064db5fe5cbdc556d0773c6cd492a75d596a4ce0e4b'
  }
  function Say($t, $c = 'White') { Write-Host $t -ForegroundColor $c }
  function Step($n, $t) { Write-Host ''; Write-Host "[$n/4] $t" -ForegroundColor Yellow }
  function Bad($t) { Write-Host ''; Write-Host "[문제] $t" -ForegroundColor Red; Write-Host '이 창을 사진으로 찍어 보내 주시면 도와드릴게요.' }

  $KIT = if ($env:STYLE_LONGFORM_HOME) { $env:STYLE_LONGFORM_HOME } else { Join-Path $env:USERPROFILE '스타일롱폼' }
  $VPY = Join-Path $KIT 'mg-pipeline\.venv\Scripts\python.exe'
  if (-not (Test-Path $VPY)) { Bad "키트가 아직 설치되지 않았어요: $KIT"; return $false }
  $VDIR = Join-Path $KIT 'mg-pipeline\voices\supertonic'
  $env:PYTHONUTF8 = '1'; $env:PYTHONIOENCODING = 'utf-8'; $env:HF_HUB_DISABLE_TELEMETRY = '1'
  Say '무료 목소리(Supertonic 3) 설치를 시작합니다. 처음이면 5~10분 걸려요. 창을 닫지 마세요.' Cyan
  Say "  키트: $KIT" Gray

  Step 1 '목소리 프로그램 설치 (Supertonic 3 — 1~3분)'
  & $VPY -m pip install -q --disable-pip-version-check 'supertonic>=1.3,<2' | Out-Host   # 함수 안의 프로그램 출력은 Out-Host 로 화면에 (안 그러면 반환값에 섞인다)
  if ($LASTEXITCODE -ne 0) { Bad '목소리 프로그램을 설치하지 못했어요. 인터넷 연결을 확인하고 같은 명령을 다시 실행해 주세요.'; return $false }
  Say '  설치 완료' Green

  Step 2 '목소리 4개 받기 (퀄좋은 목소리1~4)'
  New-Item -ItemType Directory -Force $VDIR | Out-Null
  foreach ($n in 'hq1', 'hq2', 'hq3', 'hq4') {
    $dst = Join-Path $VDIR "$n.json"
    if ((Test-Path $dst) -and (Get-FileHash $dst -Algorithm SHA256).Hash -eq $SHA[$n]) { Say "  $n 이미 있음" Green; continue }
    $tmp = "$dst.part"; $ok = $false
    for ($i = 1; $i -le 3 -and -not $ok; $i++) {
      try {
        Invoke-WebRequest -UseBasicParsing -Uri "$BASE/$n.json" -OutFile $tmp -TimeoutSec 120
        $ok = (Get-FileHash $tmp -Algorithm SHA256).Hash -eq $SHA[$n]
      } catch {}
      if (-not $ok) { Start-Sleep -Seconds (2 * $i) }
    }
    if (-not $ok) { Remove-Item $tmp -Force -ErrorAction SilentlyContinue; Bad "목소리 $n 을 받지 못했어요. 같은 명령을 다시 실행해 주세요."; return $false }
    Move-Item $tmp $dst -Force; Say "  $n 받음" Green
  }

  # 3·4단계는 파이썬으로 (모델 받기 + 시험 합성). 라이브러리 로더는 윈도우에서 목소리 파일을 cp949 로 읽다가 깨지므로 utf-8 로 직접 읽는다.
  $py = @'
import sys, json, time, numpy as np
from supertonic import TTS, Style
vdir, out = sys.argv[1], sys.argv[2]
print('', flush=True); print('[3/4] 음성 모델 준비 (처음이면 약 380MB 받기 — 3~10분)', flush=True)
t = TTS(model='supertonic-3')
f = lambda d: np.array(d['data'], np.float32).reshape(*d['dims'])
st = {}
for n in ('hq1', 'hq2', 'hq3', 'hq4'):
    j = json.load(open(f'{vdir}/{n}.json', encoding='utf-8')); st[n] = Style(f(j['style_ttl']), f(j['style_dp']))
print('  준비 완료 (목소리 4개 확인)', flush=True)
print('', flush=True); print('[4/4] 시험 합성', flush=True)
t0 = time.time()
w, _ = t.synthesize('안녕하세요. 무료 목소리 설치가 끝났어요.', voice_style=st['hq1'], lang='ko')
t.save_audio(w, out)
sec = w.shape[1] / t.sample_rate
assert sec > 1.0, sec
print(f'  {sec:.1f}초 음성을 {time.time() - t0:.1f}초 만에 만들었어요 → {out}', flush=True)
'@
  # 파이썬을 돌리고 오류 글자까지 화면에 보여 준다(전에는 오류가 안 보인 채 끝났다). 반환: 종료 코드
  function Run-Py($file, [string[]]$pyArgs) {
    $prev = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    & $VPY -I -X utf8 $file @pyArgs 2>&1 | ForEach-Object { Write-Host ([string]$_) }   # 줄마다 바로 보여 준다(모델 받는 동안 멈춘 듯 보이지 않게)
    $code = $LASTEXITCODE; $ErrorActionPreference = $prev
    return $code
  }
  # 시험 파일은 키트 안에 둔다(임시 폴더는 보안 프로그램이 막는 PC가 있다)
  $pyFile = Join-Path $VDIR '_wings_voice_check.py'
  [IO.File]::WriteAllText($pyFile, $py, (New-Object Text.UTF8Encoding $false))
  $chk = Join-Path $VDIR '_wings_import_check.py'
  [IO.File]::WriteAllText($chk, "import numpy, onnxruntime, supertonic`nprint('  부품 확인 완료')`n", (New-Object Text.UTF8Encoding $false))
  try {
    $code = Run-Py $chk @()
    if ($code -ne 0) {
      $hex = '0x{0:X8}' -f ([int64]$code -band 0xFFFFFFFF)
      if ($hex -eq '0xC000001D') { Bad "이 컴퓨터의 CPU가 무료 목소리 프로그램을 지원하지 않아요(오류 $hex). Gemini 목소리는 그대로 쓸 수 있어요."; return $false }
      # 가장 흔한 원인: 윈도우에 'Visual C++ 런타임'이 없다 → 마이크로소프트 공식 설치 파일로 자동 설치 후 한 번 더
      Say "  부품을 불러오지 못했어요(오류 $hex). 윈도우 기본 부품(Visual C++ 런타임)을 설치하고 다시 해 볼게요." Yellow
      Say '  "이 앱이 디바이스를 변경하도록 허용하시겠어요?" 창이 뜨면 [예]를 눌러 주세요.' Yellow
      $vc = Join-Path $env:TEMP 'vc_redist.x64.exe'
      try {
        Invoke-WebRequest -UseBasicParsing -Uri 'https://aka.ms/vs/17/release/vc_redist.x64.exe' -OutFile $vc -TimeoutSec 300
        Start-Process -FilePath $vc -ArgumentList '/install', '/quiet', '/norestart' -Verb RunAs -Wait
      } catch { Say "  자동 설치를 하지 못했어요: $($_.Exception.Message)" Gray }
      Remove-Item $vc -Force -ErrorAction SilentlyContinue
      $code = Run-Py $chk @()
      if ($code -ne 0) { Bad ("목소리 부품을 불러오지 못했어요(오류 0x{0:X8}). 위의 영어 오류 글자까지 보이게 사진을 보내 주세요." -f ([int64]$code -band 0xFFFFFFFF)); return $false }
    }
    $code = Run-Py $pyFile @($VDIR, (Join-Path $VDIR '시험_hq1.wav'))
  } finally { Remove-Item $pyFile, $chk -Force -ErrorAction SilentlyContinue }
  if ($code -ne 0) { Bad ("음성 모델을 받거나 시험 합성하지 못했어요(오류 0x{0:X8}). 위의 영어 오류 글자까지 보이게 사진을 보내 주세요. 인터넷이 끊겼다면 같은 명령을 다시 실행하면 돼요." -f ([int64]$code -band 0xFFFFFFFF)); return $false }

  if (-not (Test-Path (Join-Path $KIT 'mg-pipeline\tools\tts_supertonic.py'))) {
    Say ''; Say '※ 지금 키트는 무료 목소리를 고르는 기능이 없는 예전 버전이에요. 키트를 업데이트하면 바로 쓸 수 있어요:' Yellow
    Say '   irm https://storage.googleapis.com/video-renderer-storage/longform-plugin/update.ps1 | iex' Yellow
  }
  Say ''
  Say '✅ 무료 목소리 설치 끝 — 퀄좋은 목소리1~4 (hq1~hq4). Claude 에게 "무료 목소리로 해줘" 라고 하면 돼요.' Green
  return $true
}

$global:WingsVoiceOk = [bool](Install-WingsVoice | Select-Object -Last 1)
