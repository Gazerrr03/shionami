@echo off
rem Run the optimized WebXR player in the PC browser.
chcp 65001 >nul
call "%~dp0启动潮间.cmd" --pcvr %*
exit /b %errorlevel%
