# 윙스 롱폼 템플릿 — 새 버전으로 업데이트 (윈도우)
# 실행: irm https://storage.googleapis.com/video-renderer-storage/longform-plugin/update.ps1 | iex
# 플러그인 받는 곳을 새 주소로 다시 등록 → 플러그인 새 버전 → 키트 업데이트. 만든 영상·API 키·설정은 그대로 둔다.
$ErrorActionPreference = 'Continue'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}
$MARKET = 'https://storage.googleapis.com/video-renderer-storage/longform-plugin/marketplace.json'
$PLUGIN = 'style-longform@wingslab'
$BIN = Join-Path $env:USERPROFILE '.local\bin'
if (($env:Path -split ';') -notcontains $BIN) { $env:Path = "$env:Path;$BIN" }
$CLAUDE = $env:WINGS_CLAUDE_EXE
if (-not $CLAUDE) { $c = Get-Command claude -ErrorAction SilentlyContinue; if ($c) { $CLAUDE = $c.Source } elseif (Test-Path "$BIN\claude.exe") { $CLAUDE = "$BIN\claude.exe" } }
if (-not $CLAUDE) { Write-Host '[문제] Claude Code 가 없어요. 먼저 설치 파일로 설치해 주세요.' -ForegroundColor Red; return }

Write-Host '[1/3] 플러그인 받는 곳 새로 등록' -ForegroundColor Yellow
& $CLAUDE plugin marketplace remove wingslab | Out-Host
& $CLAUDE plugin marketplace add $MARKET | Out-Host
Write-Host '[2/3] 플러그인 새 버전 설치' -ForegroundColor Yellow
& $CLAUDE plugin install $PLUGIN | Out-Host
& $CLAUDE plugin update $PLUGIN | Out-Host
$mine = @(((& $CLAUDE plugin list --json 2>$null | Out-String) | ConvertFrom-Json) | Where-Object { $_.id -eq $PLUGIN })[0]
if (-not $mine) { Write-Host '[문제] 플러그인을 찾지 못했어요. 이 창을 사진으로 보내 주세요.' -ForegroundColor Red; return }
Write-Host "  플러그인 $($mine.version)" -ForegroundColor Green

Write-Host '[3/3] 키트 업데이트 (만든 영상·키는 그대로)' -ForegroundColor Yellow
$BOOT = Join-Path $mine.installPath 'skills\style-longform\bootstrap.py'
$KIT = if ($env:STYLE_LONGFORM_HOME) { $env:STYLE_LONGFORM_HOME } else { Join-Path $env:USERPROFILE '스타일롱폼' }
$VPY = Join-Path $KIT 'mg-pipeline\.venv\Scripts\python.exe'
if (Test-Path $VPY) { & $VPY -X utf8 $BOOT update } else { & py -3 -X utf8 $BOOT update }
if ($LASTEXITCODE -ne 0) { Write-Host '[문제] 키트 업데이트가 끝나지 않았어요. 같은 명령을 다시 실행하면 이어서 해요.' -ForegroundColor Red; return }

Write-Host ''; Write-Host '[목소리] 무료 목소리(Supertonic 3) 설치·확인' -ForegroundColor Yellow
$global:WingsVoiceOk = $false
try { Invoke-Expression ((Invoke-RestMethod https://storage.googleapis.com/video-renderer-storage/longform-plugin/voice.ps1) | Out-String) } catch {}
if (-not $global:WingsVoiceOk) { Write-Host '  무료 목소리는 이번에 설치하지 못했어요 — 나중에 갤러리 [무료 목소리 받기]로 다시 하면 돼요.' -ForegroundColor Gray }
Write-Host ''; Write-Host '✅ 업데이트 끝! Claude 를 껐다 다시 켜 주세요 (스타일롱폼 폴더에서).' -ForegroundColor Green
