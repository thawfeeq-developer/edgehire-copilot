@echo off
setlocal
cd /d "%~dp0"

if exist "%~dp0node_modules\electron\dist\electron.exe" (
    start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0src\main\main.js"
    exit /b 0
)

if exist "C:\Users\alafo\OneDrive\Desktop\JobRadarTracker\node_modules\electron\dist\electron.exe" (
    start "" "C:\Users\alafo\OneDrive\Desktop\JobRadarTracker\node_modules\electron\dist\electron.exe" "%~dp0src\main\main.js"
    exit /b 0
)

echo Electron binary not found. Run: npm install electron --save-dev
pause
