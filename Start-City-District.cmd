@echo off
title LiveLayout 5.9 - City District
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Scripts\Workbench.ps1" -Action CityDistrict
if errorlevel 1 pause
