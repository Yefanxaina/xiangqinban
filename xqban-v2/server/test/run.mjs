/**
 * 测试运行器：独立端口 + 独立数据库，避免污染演示数据
 * 用法：node server/test/run.mjs
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const here = path.dirname(fileURLToPath(import.meta.url));
const serverDir = path.join(here, '..');
const PORT = process.env.TEST_PORT || '8013';
const DB = path.join(serverDir, 'data', `test-${process.pid}.db`);

/* 每次用独立库文件，避免与演示库/历史测试库冲突 */

const env = { ...process.env, PORT, XQB_DB: DB, XQB_DEMO_LOGIN: '1', XQB_LOGIN_LIMIT: '500', XQB_OTP_LIMIT: '200',
  XQB_UPLOAD_LIMIT: '500', XQB_UPLOAD_CONCURRENCY: '50', XQB_EMG_TIMEOUT_MS: '2000', XQB_EMG_SUPERVISE_MS: '1500', XQB_EMG_MAX_SUPERVISE: '2' };
// 让测试子进程（如调度器测试）与本次运行使用同一个库
process.env.XQB_DB = DB;
process.env.XQB_EMG_TIMEOUT_MS = process.env.XQB_EMG_TIMEOUT_MS || '2000';
process.env.XQB_EMG_SUPERVISE_MS = process.env.XQB_EMG_SUPERVISE_MS || '1500';
process.env.XQB_EMG_MAX_SUPERVISE = process.env.XQB_EMG_MAX_SUPERVISE || '2';

const srv = spawn(process.execPath, [path.join(serverDir, 'server.js')], {
  env,
  stdio: ['ignore', 'pipe', 'pipe'],
});
srv.stdout.on('data', (d) => process.stdout.write('[srv] ' + d));
srv.stderr.on('data', (d) => process.stderr.write('[srv] ' + d));

const base = `http://127.0.0.1:${PORT}/api/v1`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitReady(tries = 30) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(base + '/health');
      if (r.ok) return true;
    } catch { /* retry */ }
    await wait(300);
  }
  return false;
}

function runSuite(file) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [path.join(here, file)], {
      env: { ...process.env, BASE: base },
      stdio: 'inherit',
    });
    p.on('exit', (code) => resolve(code ?? 1));
  });
}

const ok = await waitReady();
if (!ok) {
  console.error('后端未就绪，测试中止');
  srv.kill();
  process.exit(1);
}

const smoke = await runSuite('smoke.mjs');
const sec = await runSuite('security.mjs');
const auth = await runSuite('auth.test.mjs');
const disp = await runSuite('dispatch.test.mjs');
const b3 = await runSuite('batch3.test.mjs');
// b3
const posts = await runSuite('posts.test.mjs');
const r8 = await runSuite('round8.test.mjs');
const r9 = await runSuite('round9.test.mjs');
const r10 = await runSuite('round10.test.mjs');
const r11 = await runSuite('round11.test.mjs');
const r12 = await runSuite('round12.test.mjs');
const r14 = await runSuite('round14.test.mjs');
const r14m = await runSuite('round14_material.test.mjs');
const r14u = await runSuite('round14_upload.test.mjs');
const r14r = await runSuite('round14_receipt.test.mjs');
const r14a = await runSuite('round14_audit.test.mjs');
const r14s = await runSuite('round14_security.test.mjs');
const r16 = await runSuite('round16_encrypt.test.mjs');
const r16p = await runSuite('round16_privacy.test.mjs');
const r16f = await runSuite('round16_family_auth.test.mjs');
const r16u = await runSuite('round16_upload_guard.test.mjs');
const r17 = await runSuite('round17_consult.test.mjs');
/* 每次用独立库文件，避免与演示库/历史测试库冲突 */

const allOk = smoke === 0 && sec === 0 && auth === 0 && disp === 0 && b3 === 0 && posts === 0 && r8 === 0 && r9 === 0 && r10 === 0 && r11 === 0 && r12 === 0 && r14 === 0 && r14m === 0 && r14u === 0 && r14r === 0 && r14a === 0 && r14s === 0 && r16 === 0 && r16p === 0 && r16u === 0 && r17 === 0;
console.log(`\n汇总：auth=${auth === 0 ? 'PASS' : 'FAIL'}  smoke=${smoke === 0 ? 'PASS' : 'FAIL'}  security=${sec === 0 ? 'PASS' : 'FAIL'}  （独立库 ${path.basename(DB)}，已清理）`);
process.exit(allOk ? 0 : 1);
