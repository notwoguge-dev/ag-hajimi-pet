@echo off
chcp 65001 >nul
echo === 哈基米 · Antigravity 星穹三合一套装 一键安装 ===
node "%~dp0install.mjs" %*
if errorlevel 1 (
  echo.
  echo [ERROR] 安装失败，请确认已安装 Node.js 18+ 后重试。
  pause
  exit /b 1
)
echo.
pause
