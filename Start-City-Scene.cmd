@echo off
title LiveLayout 5.9 - City Scene
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Scripts\Workbench.ps1" -Action CityScene
if errorlevel 1 pause

