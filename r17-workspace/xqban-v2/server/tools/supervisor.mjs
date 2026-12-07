#!/usr/bin/env node
/**
 * 调度进程守护器（被测试的守护能力本体）
 * - 启动/重启 emergency-scheduler.mjs 子进程
 * - 子进程正常退出(0) 或 永久配置错误(2/3) 不再重启
 * - 异常退出(其它码/信号) 按 backoff 重启
 * - 收到 SIGTERM/SIGINT 时先杀子进程再退出（不留孤儿）
 *
 * 环境变量：
 *   XQB_SUP_PIDFILE   子进程 PID 文件（测试用）
 *   XQB_SUP_BACKOFF_MS 重启退避，默认 5000
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const CHILD = path.join(here, 'emergency-scheduler.mjs');
const PIDFILE = process.env.XQB_SUP_PIDFILE || '';
const BACKOFF = Number(process.env.XQB_SUP_BACKOFF_MS || 5000);
const PERMANENT = new Set([0, 2, 3]);   // 正常结束 / 参数错误 / 生产门禁

let child = null;
let stopping = false;
let restarts = 0;

function writePid(pid) {
  if (!PIDFILE) return;
  try { fs.writeFileSync(PIDFILE, String(pid)); } catch (e) { console.error('[supervisor] PID 写入失败', e.message); }
}

function start() {
  child = spawn(process.execPath, [CHILD], { env: process.env, stdio: 'inherit' });
  writePid(child.pid);
  console.log(`[supervisor] 启动调度子进程 pid=${child.pid}`);

  child.on('exit', (code, signal) => {
    console.log(`[supervisor] 子进程退出 code=${code} signal=${signal}`);
    child = null;
    if (stopping) return;
    if (code !== null && PERMANENT.has(code)) {
      console.log(`[supervisor] 退出码 ${code} 属永久性错误，不再重启`);
      process.exit(code);
    }
    restarts++;
    console.log(`[supervisor] 异常退出，${BACKOFF}ms 后第 ${restarts} 次重启`);
    setTimeout(() => { if (!stopping) start(); }, BACKOFF);
  });
}

function shutdown(sig) {
  if (stopping) return;
  stopping = true;
  console.log(`[supervisor] 收到 ${sig}，停止并清理子进程`);
  if (child) { try { child.kill('SIGTERM'); } catch { /* ignore */ } }
  setTimeout(() => process.exit(0), 300);
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

start();
