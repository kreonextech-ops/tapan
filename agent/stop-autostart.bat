@echo off
set TASK_NAME=TapanTallySyncAgent
taskkill /f /im tapan-tally-agent.exe 2>nul
schtasks /delete /tn "%TASK_NAME%" /f 2>nul
echo Stopped and removed %TASK_NAME% from startup.
pause
