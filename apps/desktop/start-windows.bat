@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 20 or newer is required.
  echo Install it from https://nodejs.org/ and reopen this file.
  pause
  exit /b 1
)
node --version
node pc-agent.mjs
echo.
echo NepGPT PC companion stopped.
pause
