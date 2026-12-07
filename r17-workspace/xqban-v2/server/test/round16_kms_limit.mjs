/** R14.6.6-A/B：KMS 双模式 + 独立实例限流 */
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';

const NODE = process.execPath;
const ROOT = 'D:/123/xqban-v2';
let pass = 0, fail = 0;
const rec = (ok, n, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' :: ' + d : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- A. KMS 双模式（进程内直接调用，不经 HTTP） ----------
{
  process.env.XQB_MASTER_KEY = crypto.randomBytes(32).toString('base64');
  const { getKMS, MockKMS } = await import(path.join(ROOT, 'server', 'kms.js').replace(/\\/g, '/')).catch(async () => {
    const m = await import('node:module');
    const require = m.createRequire(import.meta.url);
    return require(path.join(ROOT, 'server', 'kms.js'));
  });
  const kms = getKMS();
  rec(kms instanceof MockKMS || kms.label === 'mock', '默认使用 mock provider');
  const dek = crypto.randomBytes(32);
  const w = await kms.wrapKey(dek);
  rec(w.provider === 'mock' && !!w.keyVersion, 'wrap DEK 返回包装值与版本', w.keyVersion);
  const back = await kms.unwrapKey(w.wrapped);
  rec(back.equals(dek), 'unwrap 还原 DEK');
  const health = await kms.healthCheck();
  rec(health.ok === true, 'healthCheck 通过');

  // 切换 aliyun：缺 SDK/KeyId 必须明确失败，不能降级
  process.env.XQB_KMS_PROVIDER = 'aliyun';
  delete process.env.XQB_KMS_KEY_ID;
  const kms2 = getKMS();
  let err = null;
  try { await kms2.wrapKey(dek); } catch (e) { err = e.message; }
  rec(!!err && /XQB_KMS_KEY_ID|SDK/.test(err), 'aliyun 缺配置时明确失败（不降级）', err);
}

// ---------- B. 独立实例限流 ----------
{
  const DB = path.join(ROOT, 'server', 'data', `limit-${Date.now()}.db`);
  const PORT = 8033;
  const BASE = `http://127.0.0.1:${PORT}/api/v1`;
  const srv = spawn(NODE, [path.join(ROOT, 'server', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), XQB_DB: DB, XQB_DEMO_LOGIN: '1',
      XQB_KMS_PROVIDER: 'mock', XQB_MASTER_KEY: crypto.randomBytes(32).toString('base64'),
      XQB_UPLOAD_LIMIT: '2', XQB_UPLOAD_CONCURRENCY: '1' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 40; i++) { try { if ((await fetch(BASE + '/health')).ok) break; } catch {} await sleep(250); }

  const call = async (m, p, b, t) => {
    const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined });
    return { s: r.status, j: await r.json().catch(() => ({})) };
  };
  const login = async (p) => (await call('POST', '/auth/login', { phone: p, password: 'xqban@2026' })).j.data.token;
  const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

  const village = await login('13800000003');
  const doctor = await login('13800000005');
  const elder = await login('13800000001');
  const o = (await call('POST', '/orders', { elderId: 'SQ1001', itemCode: 'SOCIAL_CERT', itemName: '养老待遇资格认证协助', line: 'social' }, elder)).j.data.orderNo;

  const up = (mat) => call('POST', '/evidence/upload', { orderNo: o, material: mat, mime: 'image/png', dataBase64: PNG }, village);
  rec((await up('A')).s === 200, '第 1 次上传 200');
  rec((await up('B')).s === 200, '第 2 次上传 200');
  rec((await up('C')).s === 429, '第 3 次上传 429（限额 2）');

  // 账号隔离：B 账号不受影响
  const o2 = (await call('POST', '/orders', { elderId: 'SQ1001', itemCode: 'MED_REIMB', itemName: '医保报销协助', line: 'medical' }, elder)).j.data.orderNo;
  const other = await call('POST', '/evidence/upload', { orderNo: o2, material: '身份证', mime: 'image/png', dataBase64: PNG }, doctor);
  rec([200, 403].includes(other.s) && other.s !== 429, '其他账号不被 A 的限额影响', `[${other.s}]`);

  srv.kill('SIGKILL');
  await sleep(500);
  try { fs.rmSync(DB, { force: true }); } catch {}
}

console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
