@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在掃描所有 App 專案並更新儀表板...
node dashboard-gen.js
echo.
echo 完成！開啟儀表板...
start "" "index.html"
