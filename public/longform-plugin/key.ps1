# 윙스 롱폼 템플릿 — API 키 등록 (윈도우): Gemini(대본·목소리) + fal(그림)
# 실행: irm https://storage.googleapis.com/video-renderer-storage/longform-plugin/key.ps1 | iex
# 갤러리 [API 키 설정]에서 받은 파일이면 키가 환경 변수(WINGS_GEMINI_KEY, WINGS_FAL_KEY)로 들어온다.
# 없으면 화면에 보이지 않게 물어본다. 키는 이 컴퓨터의 키트(mg-pipeline/.env)에만 저장하고 어디로도 보내지 않는다.
$ErrorActionPreference = 'Continue'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}
$KIT = if ($env:STYLE_LONGFORM_HOME) { $env:STYLE_LONGFORM_HOME } else { Join-Path $env:USERPROFILE '스타일롱폼' }
$VPY = Join-Path $KIT 'mg-pipeline\.venv\Scripts\python.exe'
if (-not (Test-Path $VPY)) { Write-Host "[문제] 키트가 아직 설치되지 않았어요: $KIT" -ForegroundColor Red; return }

function Ask-Key($label, $url) {
  Write-Host ''; Write-Host "$label 키를 붙여 넣고(마우스 오른쪽 클릭 또는 Ctrl+V) Enter. 화면에는 보이지 않아요. 나중에 하려면 그냥 Enter." -ForegroundColor Cyan
  try { Start-Process $url } catch {}
  $sec = Read-Host -AsSecureString "$label 키"
  $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
}
$given = $env:WINGS_GEMINI_KEY -or $env:WINGS_FAL_KEY
$gem = if ($given) { $env:WINGS_GEMINI_KEY } else { Ask-Key 'Gemini' 'https://aistudio.google.com/apikey' }
$fal = if ($given) { $env:WINGS_FAL_KEY } else { Ask-Key 'fal' 'https://fal.ai/dashboard/keys' }
$gem = ("$gem").Trim().Trim('"').Trim("'"); $fal = ("$fal").Trim().Trim('"').Trim("'")
$lines = @()
if ($gem) { $lines += "GEMINI_API_KEY=$gem" }
if ($fal) { $lines += "FAL_KEY=$fal" }
if (-not $lines) { Write-Host '  건너뛰었어요. 나중에 이 명령을 다시 실행하면 돼요.' -ForegroundColor Gray; return }

$tmp = Join-Path $env:TEMP ("wk_" + [guid]::NewGuid().ToString('N') + '.txt')
try {
  [IO.File]::WriteAllText($tmp, ($lines -join "`n") + "`n", (New-Object Text.UTF8Encoding $false))
  & $VPY -X utf8 (Join-Path $KIT 'mg-pipeline\mgp.py') keys --from $tmp
} finally { Remove-Item $tmp -Force -ErrorAction SilentlyContinue; $gem = $null; $fal = $null; $lines = $null }
if ($LASTEXITCODE -eq 0) { Write-Host '  ✅ API 키를 등록했어요.' -ForegroundColor Green }
else { Write-Host '  [문제] 키 등록이 끝나지 않았어요. 이 창을 사진으로 보내 주세요.' -ForegroundColor Red }
