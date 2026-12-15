@echo off
cd /d "%~dp0"
echo This rebuilds the demo data (adds the new sample data) and starts the demo on http://localhost:5050
echo Close any older demo window first.
call npm run demo:reset
call npm run demo
pause
