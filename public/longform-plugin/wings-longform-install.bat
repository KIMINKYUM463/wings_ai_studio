@echo off
chcp 65001 >nul
echo Wings Longform Templates - installer
echo.
powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://storage.googleapis.com/wingslab-longform/longform-plugin/install.ps1 | iex"
echo.
pause
