@echo off
REM Installs Tapan Tally Sync Agent as a Windows Service using NSSM
REM Download nssm.exe from https://nssm.cc/download and place it in this folder or System32.

set SERVICE_NAME=TapanTallySyncAgent
set EXE_PATH=%~dp0dist\tapan-tally-agent.exe

if not exist "%EXE_PATH%" (
  echo ERROR: %EXE_PATH% not found! Run "npm run build:exe" first.
  pause
  exit /b 1
)

nssm install %SERVICE_NAME% "%EXE_PATH%"
nssm set %SERVICE_NAME% AppDirectory "%~dp0"
nssm set %SERVICE_NAME% DisplayName "Tapan Refrigeration Tally Sync Agent"
nssm set %SERVICE_NAME% Description "Bridges Tapan Refrigeration Cloud Next.js App with TallyPrime Port 9000"
nssm set %SERVICE_NAME% Start SERVICE_AUTO_START
nssm start %SERVICE_NAME%

echo Service %SERVICE_NAME% installed and started!
pause
