@echo off
rem Windows entry point. Double-click this file, or run it from a terminal.
rem The real logic lives in server\launch.mjs (see windows\README.md).
chcp 65001 >nul
setlocal
cd /d "%~dp0.."

set "NODE=node"
where node >nul 2>nul
if errorlevel 1 (
  if exist "%ProgramFiles%\nodejs\node.exe" (
    set "NODE=%ProgramFiles%\nodejs\node.exe"
  ) else if exist "%ProgramFiles(x86)%\nodejs\node.exe" (
    set "NODE=%ProgramFiles(x86)%\nodejs\node.exe"
  ) else (
    echo Node.js not found. Install Node.js 24 LTS from https://nodejs.org/ and reopen this file.
    pause
    exit /b 1
  )
)

"%NODE%" "server\launch.mjs" %*
set "RESULT=%ERRORLEVEL%"
if not "%RESULT%"=="0" pause
exit /b %RESULT%
