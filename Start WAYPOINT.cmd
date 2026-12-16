@echo off
setlocal
cd /d "%~dp0"
title WAYPOINT
where python.exe >nul 2>&1
if errorlevel 1 (
  echo Install Python 3.11 or newer from python.org and enable Add Python to PATH.
  pause
  exit /b 1
)
python launch.py %*
if errorlevel 1 pause
