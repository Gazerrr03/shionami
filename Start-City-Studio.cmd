@echo off
title LiveLayout 5.9 - City PCG Facade Modules
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Scripts\Workbench.ps1" -Action CityStudio
if errorlevel 1 pause
