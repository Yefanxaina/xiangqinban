/**
 * 第十一轮收尾：守护器故障注入验收
 * 原则：守护器（supervisor.mjs）负责重启，测试只观察 + 注入故障，绝不自己重启调度器。
 */
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const BASE = process.env.BASE || 'http://localhost:8013/api/v1';
const NODE = process.execPath;
const ROOT = 'D:/123/xqban-v2';
const DB = process.env.XQB_DB;
const PIDFILE = path.join(os.tmpdir(), `xqb-sup-${process.pid}.pid`);

let pass = 0, fail = 0;
const out = [];
const rec = (ok, n, d = '') => { ok ? pass++ : fail++; out.push(`${ok ? '✓' : '✗'} ${n}${d ? ' :: ' + d : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function raw(method, p, body, token) {
  const r = await fetch(BASE + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, json: await r.json().catch(() => ({})) };
}
const login = async (p) => (await raw('POST', '/auth/login', { phone: p, password: 'xqban@2026' })).json.data.token;

function readPid() {
  try { return Number(fs.readFileSync(PIDFILE, 'utf8').trim()); } catch { return null; }
}
function alive(pid) {
  try { process.kill(pid, 0); return true; } catch { return false; }
}
async function waitFor(fn, timeoutMs, label) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const v = await fn();
    if (v) return v;
    await sleep(120);
  }
  throw new Error(`等待超时：${label}`);
}

try { fs.unlinkSync(PIDFILE); } catch {}

// 守护器启动（被测对象）
const sup = spawn(NODE, [path.join(ROOT, 'server', 'tools', 'supervisor.mjs')], {
  env: { ...process.env, XQB_DB: DB, XQB_SUP_PIDFILE: PIDFILE, XQB_SUP_BACKOFF_MS: '400',
    XQB_SCHED_INTERVAL_MS: '300', XQB_EMG_TIMEOUT_MS: '600', XQB_EMG_HANDLING_MS: '600',
    XQB_EMG_SUPERVISE_MS: '500', XQB_EMG_MAX_SUPERVISE: '2' },
  stdio: 'ignore',
});

async function main() {
  const elder = await login('13800000001');
  const village = await login('13800000003');

  // S01 守护器拉起调度子进程
  const pidA = await waitFor(() => readPid(), 8000, '子进程 PID');
  rec(!!pidA && alive(pidA), 'S01 守护器启动调度进程（PID-A 存在）', `pidA=${pidA}`);

  // S02 强制终止 PID-A
  const killedAt = Date.now();
  process.kill(pidA, 'SIGKILL');
  await waitFor(() => !alive(pidA), 5000, 'PID-A 退出');
  rec(!alive(pidA), 'S02 强制终止后子进程确实退出', `pidA=${pidA}`);

  // S03 守护器自动拉起新子进程（PID 变化）
  const pidB = await waitFor(() => {
    const p = readPid();
    return p && p !== pidA && alive(p) ? p : null;
  }, 10000, 'PID-B 出现');
  const recoverMs = Date.now() - killedAt;
  rec(pidB !== pidA && alive(pidB), 'S03 守护器自动拉起新进程（PID 变化）', `pidA=${pidA} pidB=${pidB} 用时${recoverMs}ms`);

  // S04 恢复后继续扫描：新建事件应自动升级（不手动触发扫描）
  const ev = (await raw('POST', '/emergencies', { level: 'critical' }, elder)).json.data;
  const escalated = await waitFor(async () => {
    const items = ((await raw('GET', '/notifications', null, village)).json.data.items || [])
      .filter((n) => n.ref_no === ev.eventId && n.template === 'emergency_escalated');
    return items.length === 1 ? items : null;
  }, 15000, '自动升级记录');
  rec(escalated.length === 1, 'S04 恢复后扫描继续工作（事件自动升级）');

  // S06 停止守护器，不留孤儿
  sup.kill('SIGTERM');
  await sleep(900);
  const pidAfter = readPid();
  rec(!pidAfter || !alive(pidAfter), 'S06 停止守护器后不遗留调度子进程', `pid=${pidAfter}`);
}

async function s05() {
  // S05 永久配置错误不重启：正式环境 + 秒级阈值 → 退出码 3，且不会进入重启循环
  const pidfile2 = PIDFILE + '.bad';
  try { fs.unlinkSync(pidfile2); } catch {}
  const bad = spawn(NODE, [path.join(ROOT, 'server', 'tools', 'supervisor.mjs')], {
    env: { ...process.env, XQB_DB: DB, XQB_SUP_PIDFILE: pidfile2, XQB_SUP_BACKOFF_MS: '300',
      XQB_ENV: 'production', XQB_EMG_TIMEOUT_MS: '800', XQB_EMG_HANDLING_MS: '800' },
    stdio: 'ignore',
  });
  const code = await new Promise((res) => bad.on('exit', (c) => res(c)));
  await sleep(1200);
  const restarted = bad.exitCode === null && alive(bad.pid);
  rec(code === 3, 'S05 配置错误以退出码 3 结束', `exit=${code}`);
  rec(!restarted, 'S05 永久错误不进入无限重启');
  const pidfile2Val = (() => { try { return Number(fs.readFileSync(pidfile2, 'utf8')); } catch { return null; } })();
  rec(!pidfile2Val || !alive(pidfile2Val), 'S05 未遗留子进程', `pid=${pidfile2Val}`);
}

await main().catch((e) => { rec(false, '守护器主流程', e.message); });
if (!sup.killed) { try { sup.kill('SIGKILL'); } catch {} }
await s05().catch((e) => rec(false, 'S05 配置错误拒绝重启', e.message));

console.log('\nV2.2 第十一轮守护器故障注入');
out.forEach((l) => console.log('  ' + l));
console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
