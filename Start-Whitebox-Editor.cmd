@echo off
setlocal
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0Scripts\Workbench.ps1" -Action Studio
if errorlevel 1 (
    echo Whitebox Editor failed to start. See Saved\Logs for details.
    pause
    exit /b 1
)
