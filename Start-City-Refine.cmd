@echo off
title LiveLayout 5.9 - City Refine
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Scripts\Workbench.ps1" -Action CityRefine
if errorlevel 1 pause
