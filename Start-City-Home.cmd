@echo off
title LiveLayout 5.9 - City Home
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Scripts\Workbench.ps1" -Action CityHome
if errorlevel 1 pause

