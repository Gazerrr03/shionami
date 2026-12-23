@echo off
title LiveLayout 5.9 - City Blocks
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Scripts\Workbench.ps1" -Action CityBlocks
if errorlevel 1 pause
