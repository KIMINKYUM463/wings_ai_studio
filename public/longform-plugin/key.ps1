# 윙스 롱폼 템플릿 — Gemini API 키 등록 (윈도우)
# 실행: irm https://storage.googleapis.com/video-renderer-storage/longform-plugin/key.ps1 | iex
# 키는 화면에 보이지 않게 받아 이 컴퓨터의 키트(mg-pipeline/.env)에만 저장한다. 어디로도 보내지 않는다.
$ErrorActionPreference = 'Continue'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}
$KIT = if ($env:STYLE_LONGFORM_HOME) { $env:STYLE_LONGFORM_HOME } else { Join-Path $env:USERPROFILE '스타일롱폼' }
$VPY = Join-Path $KIT 'mg-pipeline\.venv\Scripts\python.exe'
if (-not (Test-Path $VPY)) { Write-Host "[문제] 키트가 아직 설치되지 않았어요: $KIT" -ForegroundColor Red; return }

$key = $env:WINGS_GEMINI_KEY   # 시험·자동화용
if (-not $key) {
  Write-Host ''
  Write-Host 'Gemini API 키를 등록합니다.' -ForegroundColor Cyan
  Write-Host '  · 키가 없으면 지금 열리는 구글 AI Studio 페이지에서 [API 키 만들기]를 눌러 복사하세요.'
  Write-Host '  · 아래에 붙여 넣고(마우스 오른쪽 클릭 또는 Ctrl+V) Enter. 화면에는 보이지 않아요.'
  Write-Host '  · 나중에 하려면 그냥 Enter.'
  try { Start-Process 'https://aistudio.google.com/apikey' } catch {}
  $sec = Read-Host -AsSecureString 'Gemini API 키'
  $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
  try { $key = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
}
$key = ("$key").Trim().Trim('"').Trim("'")
if (-not $key) { Write-Host '  건너뛰었어요. 나중에 이 명령을 다시 실행하면 돼요.' -ForegroundColor Gray; return }
if (-not ($key.StartsWith('AIza') -or $key.StartsWith('AQ.'))) { Write-Host '  ⚠ 보통 Gemini 키는 AIza 또는 AQ. 로 시작해요. 그래도 등록할게요.' -ForegroundColor Yellow }

$tmp = Join-Path $env:TEMP ("wk_" + [guid]::NewGuid().ToString('N') + '.txt')
try {
  [IO.File]::WriteAllText($tmp, "GEMINI_API_KEY=$key`n", (New-Object Text.UTF8Encoding $false))
  & $VPY -X utf8 (Join-Path $KIT 'mg-pipeline\mgp.py') keys --from $tmp
} finally { Remove-Item $tmp -Force -ErrorAction SilentlyContinue; $key = $null }
if ($LASTEXITCODE -eq 0) { Write-Host '  ✅ Gemini 키를 등록했어요.' -ForegroundColor Green }
else { Write-Host '  [문제] 키 등록이 끝나지 않았어요. 이 창을 사진으로 보내 주세요.' -ForegroundColor Red }
