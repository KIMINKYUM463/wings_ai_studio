@echo off
chcp 65001 >nul
echo Wings Longform Templates - installer
echo.
powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://wingsaistudio.com/longform-plugin/install.ps1 | iex"
echo.
pause
