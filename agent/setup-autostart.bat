@echo off
REM Registers Tapan Tally Sync Agent to run silently in the background on every Windows login/boot.
REM No NSSM or extra downloads required!

set TASK_NAME=TapanTallySyncAgent
set VBS_PATH=%~dp0start-hidden.vbs

if not exist "%~dp0dist\tapan-tally-agent.exe" (
  echo ERROR: dist\tapan-tally-agent.exe not found! Run "npm run build:exe" first.
  pause
  exit /b 1
)

schtasks /create /tn "%TASK_NAME%" /tr "wscript.exe \"%VBS_PATH%\"" /sc ONLOGON /rl HIGHEST /f
if %errorlevel% neq 0 (
  echo Trying standard user-level task...
  schtasks /create /tn "%TASK_NAME%" /tr "wscript.exe \"%VBS_PATH%\"" /sc ONLOGON /f
)

echo Starting %TASK_NAME% silently in background now...
wscript.exe "%VBS_PATH%"

echo.
echo SUCCESS! Tapan Tally Sync Agent is now running in the background and will auto-start on every PC boot.
pause
