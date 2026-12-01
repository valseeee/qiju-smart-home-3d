@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "PYTHONUTF8=1"
set "PYTHONDONTWRITEBYTECODE=1"
where python >nul 2>&1
if errorlevel 1 goto via_launcher
python -m backend.main --open %*
goto check_exit
:via_launcher
py -3 -m backend.main --open %*
:check_exit
if errorlevel 1 (
  echo Startup failed. Check Python 3.10+ and the port, then try again.
  pause
)
