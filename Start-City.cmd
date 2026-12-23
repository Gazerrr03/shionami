@echo off
title LiveLayout 5.9 - City Editor
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Scripts\Workbench.ps1" -Action City
if errorlevel 1 pause
