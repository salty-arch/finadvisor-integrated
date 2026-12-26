@echo off
cd /d "%~dp0"
if not exist node_modules (
    echo Installing Node.js dependencies...
    call npm.cmd install
)
echo Starting FinAdvisor Node.js Server on http://localhost:7000 ...
call npm.cmd start
pause
