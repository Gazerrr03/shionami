@echo off
setlocal
title LiveLayout 5.9 - City Assets
cd /d "%~dp0"
if not defined UE59_ROOT set "UE59_ROOT=E:\epic game\UE_5.9"
set "TEMP=%~dp0Saved\Temp"
set "TMP=%TEMP%"
if not exist "%TEMP%" mkdir "%TEMP%"
"%UE59_ROOT%\Engine\Binaries\ThirdParty\Python3\3.13\Win64\python.exe" -B -X utf8 "%~dp0Scripts\LevelControl\city_assets.py" --open
if errorlevel 1 pause
