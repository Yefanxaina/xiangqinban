@echo off
chcp 65001 >nul
title 乡亲办演示服务

echo.
echo  ==========================================
echo    乡亲办 · 南泥湾三台庄村数字助老演示
echo  ==========================================
echo.
echo  本机打开：  http://localhost:8011
echo  同一 Wi-Fi 下，用手机打开下面任意一个地址：
echo.

for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4"') do (
  for /f "tokens=1" %%b in ("%%a") do echo    http://%%b:8011
)

echo.
echo  外网演示（需要 cloudflared）：
echo    cloudflared tunnel --url http://localhost:8011
echo.
echo  按 Ctrl+C 停止服务
echo  ------------------------------------------
echo.

node server.js
pause
