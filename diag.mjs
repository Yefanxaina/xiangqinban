import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const NODE = process.execPath;
const ROOT = 'D:/123/xqban-v2';
const DB = path.join(ROOT, 'server', 'data', `diag-${process.pid}.db`);
const PORT = 8019;
const BASE = `http://127.0.0.1:${PORT}/api/v1`;

const srv = spawn(NODE, [path.join(ROOT, 'server', 'server.js')], {
  env: { ...process.env, PORT: String(PORT), XQB_DB: DB, XQB_DEMO_LOGIN: '1', XQB_LOGIN_LIMIT: '500' },
  stdio: 'ignore',
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const call = async (m, p, b, t) => {
  const r = await fetch(BASE + p, {
    method: m,
    headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) },
    body: b ? JSON.stringify(b) : undefined,
  });
  return { status: r.status, json: await r.json().catch(() => ({})) };
};

try {
  for (let i = 0; i < 30; i++) {
    try { const r = await fetch(BASE + '/health'); if (r.ok) break; } catch {}
    await sleep(300);
  }

  const login = async (p) => (await call('POST', '/auth/login', { phone: p, password: 'xqban@2026' })).json.data.token;
  const elder = await login('13800000001');
  const village = await login('13800000003');

  const s = await call('POST', '/orders', { elderId: 'SQ1001', itemCode: 'SOCIAL_CERT', itemName: '养老金资格认证', line: 'social' }, elder);
  console.log('创建社保单:', s.status, JSON.stringify(s.json.data));

  const m = await call('POST', '/orders', { elderId: 'SQ1001', itemCode: 'MED_INS_PAY', itemName: '医保缴费', line: 'medical' }, elder);
  console.log('创建医保单:', m.status, JSON.stringify(m.json.data).slice(0, 200));

  const a = await call('POST', `/orders/${s.json.data.orderNo}/assign`, { userId: 'U1003', reason: 'diag' }, village);
  console.log('手动分派:', a.status, JSON.stringify(a.json));

  const med = await call('GET', '/orders?category=medical&limit=100', null, village);
  console.log('医保筛选 count:', med.json.data && med.json.data.items.length, '第一类:', med.json.data && med.json.data.items.map((x) => x.category).join(','));
} finally {
  srv.kill();
  await sleep(600);
  try { fs.rmSync(DB); } catch {}
}
