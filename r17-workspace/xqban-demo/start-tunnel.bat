@echo off
chcp 65001 >nul
title 乡亲办 · 外网隧道（cloudflared）
setlocal

set "CF=D:\app\Soft\soft\cloud\cloudflared.exe"
if not exist "%CF%" (
  for %%p in (cloudflared.exe) do if exist "%%~$PATH:p" set "CF=%%~$PATH:p"
)

echo.
echo  ==========================================
echo    乡亲办 · 外网临时地址
echo  ==========================================
echo.

curl -s -m 3 -o nul http://localhost:8011/ 2>nul
if errorlevel 1 (
  echo  [!] 8011 端口没有响应，请先双击 start-lan.bat 启动演示服务
  echo.
  pause
  exit /b 1
)
echo  [OK] 演示服务已就绪：http://localhost:8011
echo.

if not exist "%CF%" (
  echo  [!] 没找到 cloudflared，先安装（需要能上网）：
  echo.
  echo      winget install --id Cloudflare.cloudflared -e
  echo.
  pause
  exit /b 1
)
echo  [OK] cloudflared：%CF%
echo.
echo  正在建立隧道，稍等几秒，出现 https://xxxx.trycloudflare.com 就是外网地址
echo  这个地址是临时的，关掉窗口就失效，可以同时给多个人打开
echo.
echo  ------------------------------------------
echo.

"%CF%" tunnel --url http://localhost:8011 --no-autoupdate

echo.
echo  隧道已关闭
pause
