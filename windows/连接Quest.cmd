@echo off
rem Connect a Quest using the shared launcher.
chcp 65001 >nul
call "%~dp0启动潮间.cmd" --quest %*
exit /b %errorlevel%
