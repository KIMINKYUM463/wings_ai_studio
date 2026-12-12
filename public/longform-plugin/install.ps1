# 윙스 롱폼 템플릿 — 윈도우 한 번에 설치
# 실행: irm https://storage.googleapis.com/wingslab-longform/longform-plugin/install.ps1 | iex
# 하는 일: Claude Code 설치 → PATH 등록 → 윙스랩 플러그인 설치 → 키트(약 300MB) 받기·설치 → 무료 목소리(Supertonic) → 작업 폴더에서 Claude 열기
# 사람이 할 일은 마지막 로그인 한 번뿐.
$ErrorActionPreference = 'Continue'   # 5.1 에서 Stop 이면 프로그램의 경고 출력도 오류로 멈춘다
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}
$MARKET = 'https://storage.googleapis.com/wingslab-longform/longform-plugin/marketplace.json'
$PLUGIN = 'style-longform@wingslab'
$BIN = Join-Path $env:USERPROFILE '.local\bin'

function Say($t, $c = 'White') { Write-Host $t -ForegroundColor $c }
function Step($n, $t) { Write-Host ''; Write-Host "[$n/5] $t" -ForegroundColor Yellow }
function Fail($t) { Write-Host ''; Write-Host "[문제] $t" -ForegroundColor Red; Write-Host '이 창을 사진으로 찍어 보내 주시면 도와드릴게요.'; throw $t }

Say '윙스 롱폼 템플릿 설치를 시작합니다. 10~20분 걸려요. 창을 닫지 마세요.' Cyan

# 1. Claude Code
Step 1 'Claude Code 설치'
$CLAUDE = $env:WINGS_CLAUDE_EXE   # 시험용: 이미 있는 claude.exe 경로를 쓰게 할 수 있다
if (-not $CLAUDE) {
  $found = Get-Command claude -ErrorAction SilentlyContinue
  if ($found) { $CLAUDE = $found.Source }
  elseif (Test-Path (Join-Path $BIN 'claude.exe')) { $CLAUDE = Join-Path $BIN 'claude.exe' }
}
if ($CLAUDE) { Say "  이미 설치되어 있어요: $CLAUDE" Green }
else {
  Invoke-RestMethod https://claude.ai/install.ps1 | Invoke-Expression
  $CLAUDE = Join-Path $BIN 'claude.exe'
  if (-not (Test-Path $CLAUDE)) { Fail 'Claude Code 설치 파일을 찾지 못했어요.' }
  Say '  설치 완료' Green
}

# 2. PATH (다음에 새 창에서 claude 명령이 먹히도록)
Step 2 'claude 명령 경로 등록'
$userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
if (-not $userPath) { $userPath = '' }
if ($env:WINGS_NO_PATH) { Say '  (시험 모드: 건너뜀)' Gray }
elseif (($userPath -split ';') -notcontains $BIN) {
  [Environment]::SetEnvironmentVariable('Path', ($userPath.TrimEnd(';') + ';' + $BIN).TrimStart(';'), 'User')
  Say '  등록했어요' Green
} else { Say '  이미 등록되어 있어요' Green }
if (($env:Path -split ';') -notcontains $BIN) { $env:Path = "$env:Path;$BIN" }

# 3. 플러그인
Step 3 '윙스랩 플러그인 설치'
& $CLAUDE plugin marketplace add $MARKET | Out-Host
& $CLAUDE plugin install $PLUGIN | Out-Host
$list = (& $CLAUDE plugin list --json 2>$null | Out-String) | ConvertFrom-Json
$mine = @($list | Where-Object { $_.id -eq $PLUGIN })[0]
if (-not $mine) { Fail '플러그인이 설치되지 않았어요.' }
$BOOT = Join-Path $mine.installPath 'skills\style-longform\bootstrap.py'
if (-not (Test-Path $BOOT)) { Fail "설치 도우미를 찾지 못했어요: $BOOT" }
Say "  설치 완료 (버전 $($mine.version))" Green

# 4. 키트 받기·설치 — 파이썬이 없으면 uv 로 받아 쓴다
Step 4 '키트 받기·설치 (약 300MB, 10~20분)'
function Find-Py {
  foreach ($c in @(@('py', '-3'), @('python'))) {
    $cmd = Get-Command $c[0] -ErrorAction SilentlyContinue
    if (-not $cmd -or $cmd.Source -like '*WindowsApps*') { continue }   # 스토어 바로가기는 진짜 파이썬이 아님 · 3.14 는 키트 명령 해석(argparse)이 깨져 uv 3.12 로
    $args2 = @($c | Select-Object -Skip 1) + @('-c', 'import sys;print((3,8)<=sys.version_info[:2]<(3,14))')
    try { if ((& $c[0] @args2 2>$null) -eq 'True') { return , $c } } catch {}
  }
  return $null
}
$KIT = if ($env:STYLE_LONGFORM_HOME) { $env:STYLE_LONGFORM_HOME } else { Join-Path $env:USERPROFILE '스타일롱폼' }
function Get-Uv {
  $u = Get-Command uv -ErrorAction SilentlyContinue
  if ($u) { return $u.Source }
  Invoke-RestMethod https://astral.sh/uv/install.ps1 | Invoke-Expression
  $env:Path = "$env:Path;$BIN;$env:USERPROFILE\.cargo\bin"
  return (Get-Command uv -ErrorAction SilentlyContinue).Source
}
$py = Find-Py
if ($py) {
  $pyArgs = @($py | Select-Object -Skip 1) + @('-X', 'utf8', $BOOT, 'install')
  & $py[0] @pyArgs
} else {
  Say '  파이썬이 없어서 uv 로 받아 씁니다' Gray
  & (Get-Uv) run --no-project --python 3.12 -- python -X utf8 $BOOT install
}
$code = $LASTEXITCODE
# 가상환경(.venv)을 못 만든 컴퓨터(백신·파이썬 설치 상태 등): uv 로 따로 만들고 키트 설치를 이어서 한다
$VENV = Join-Path $KIT 'mg-pipeline\.venv'
$VPY = Join-Path $VENV 'Scripts\python.exe'
if ($code -ne 0 -and (Test-Path (Join-Path $KIT 'setup.py')) -and -not (Test-Path $VPY)) {
  Say '  가상환경을 다른 방법(uv)으로 다시 만들어 볼게요' Yellow
  $uv = Get-Uv
  if ($uv) {
    Remove-Item $VENV -Recurse -Force -ErrorAction SilentlyContinue
    & $uv venv --python 3.12 --seed $VENV
    if (Test-Path $VPY) { & $VPY -X utf8 (Join-Path $KIT 'setup.py'); $code = $LASTEXITCODE }
  }
}
if ($code -ne 0) { Fail "키트 설치가 끝나지 않았어요 (코드 $code). 같은 명령을 다시 실행하면 받은 부분부터 이어서 해요." }

# 4-2. Gemini 키 등록 — 갤러리 [API 키 설정]에서 받은 설치 파일이면 키가 이미 들어 있다(WINGS_GEMINI_KEY)
Write-Host ''; Write-Host '[키] Gemini API 키 등록' -ForegroundColor Yellow
try { Invoke-Expression ((Invoke-RestMethod https://storage.googleapis.com/wingslab-longform/longform-plugin/key.ps1) | Out-String) }
catch { Say '  키 등록을 건너뛰었어요. 나중에 갤러리 [API 키 설정] → [이 컴퓨터에 키 등록]으로 하면 돼요.' Gray }
$env:WINGS_GEMINI_KEY = $null; $env:WINGS_FAL_KEY = $null

# 4-3. 무료 목소리(Supertonic 3) — 실패해도 설치는 끝난 것 (Gemini 목소리로 만들 수 있다)
Write-Host ''; Write-Host '[목소리] 무료 목소리 설치 (키·요금 없이 내 컴퓨터에서 목소리, 약 600MB)' -ForegroundColor Yellow
$global:WingsVoiceOk = $false
try { Invoke-Expression ((Invoke-RestMethod https://storage.googleapis.com/wingslab-longform/longform-plugin/voice.ps1) | Out-String) } catch {}
if (-not $global:WingsVoiceOk) { Say '  무료 목소리는 이번에 설치하지 못했어요 — 영상은 Gemini 목소리로 만들 수 있어요. 나중에 갤러리 [무료 목소리 받기]로 다시 하면 돼요.' Gray }

# 5. 작업 폴더에서 Claude 열기
Step 5 '준비 끝 — Claude 열기'
Say ''
Say '========================================================' Cyan
Say ' 설치가 끝났어요! 이제 새 창에 Claude 가 열립니다.' Cyan
Say ' 처음 한 번만:' Cyan
Say '   ① 글자 모양 고르기 화면 → 그냥 Enter' Cyan
Say '   ② 로그인 방법 → 1번(Claude account with subscription) Enter' Cyan
Say '   ③ 브라우저가 열리면 Claude 계정으로 로그인 → 다시 이 창으로' Cyan
Say '   ④ "스타일 롱폼 시작" 이라고 입력' Cyan
Say '========================================================' Cyan
if (-not $env:WINGS_NO_LAUNCH) {
  Start-Process powershell -WorkingDirectory $KIT -ArgumentList '-NoExit', '-Command', "& '$CLAUDE'"
}
