@echo off
cd /d "%~dp0"
echo Starting Workforce Suite demo on http://localhost:5050 ...
call npm run demo
pause
