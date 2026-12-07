@echo off
REM 乡亲办 · Windows 调度守护（第十一轮补充）
REM 由 supervisor.mjs 负责重启策略；本脚本只做环境准备与循环守卫
chcp 65001 >nul
setlocal

set XQB_ENV=production
set XQB_DB=%~dp0server\data\xqban.db
set XQB_SCHED_INTERVAL_MS=60000
set XQB_EMG_TIMEOUT_MS=120000
set XQB_EMG_HANDLING_MS=600000
set XQB_EMG_SUPERVISE_MS=300000
set XQB_EMG_MAX_SUPERVISE=3
set XQB_SUP_BACKOFF_MS=5000

:loop
node "%~dp0server\tools\supervisor.mjs"
set RC=%ERRORLEVEL%
echo [guard] supervisor 退出，code=%RC%

REM 0=正常停止，2/3=永久配置错误（含生产门禁），都不应无限重试
if "%RC%"=="0" goto end
if "%RC%"=="2" goto end
if "%RC%"=="3" goto end

echo [guard] 异常退出，5 秒后重新拉起
timeout /t 5 /nobreak >nul
goto loop

:end
echo [guard] 已停止，不再重启
exit /b %RC%
