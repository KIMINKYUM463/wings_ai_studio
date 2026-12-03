@echo off
chcp 65001 >nul
echo Wings Longform Templates - free voices
echo.
powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://storage.googleapis.com/video-renderer-storage/longform-plugin/voice.ps1 | iex"
echo.
pause
