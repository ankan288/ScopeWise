@echo off
setlocal
cd /d "%~dp0"
py -3.12 -c "import sys" >nul 2>&1
if errorlevel 1 (
 python start.py
) else (
 py -3.12 start.py
)
if errorlevel 1 pause
