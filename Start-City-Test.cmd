@echo off
title LiveLayout 5.9 - CityPhase1Test
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Scripts\Workbench.ps1" -Action CityTest
if errorlevel 1 pause
