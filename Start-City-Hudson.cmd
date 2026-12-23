@echo off
title LiveLayout 5.9 - Hudson PCG
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Scripts\Workbench.ps1" -Action CityHudson
if errorlevel 1 pause
