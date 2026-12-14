@echo off
rem Quest over USB (ADB reverse 5174). Same node lookup as 启动潮间.cmd.
rem Falls back to manual Chrome port forwarding when adb is not installed.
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

"%NODE%" "windows\start.mjs" --quest %*
if errorlevel 1 pause
