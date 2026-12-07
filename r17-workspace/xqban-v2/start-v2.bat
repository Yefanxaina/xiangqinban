@echo off
chcp 65001 >nul
title 乡亲办 · 真实业务后端（V2.1/V2.2）
setlocal

rem 演示模式：允许手机号直登 + 验证码固定 123456
rem 正式环境请删除下面这行，并配置 XQB_SMS_PROVIDER / XQB_RTC_PROVIDER / XQB_ADAPTER_KEY
set XQB_DEMO_LOGIN=1
set PORT=8012

cd /d "%~dp0"
echo.
echo  乡亲办 v2 API  http://localhost:8012/api/v1
echo  演示登录：手机号直登已开启（XQB_DEMO_LOGIN=1）
echo  演示口令：xqban@2026
echo.
node server\server.js
pause
