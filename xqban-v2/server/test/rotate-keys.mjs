/** R14.6.6 K1→K2 真实密钥轮换（起停三次独立服务） */
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const NODE = process.execPath;
const ROOT = 'D:/123/xqban-v2';
const DB = path.join(ROOT, 'server', 'data', `rotate-${Date.now()}.db`);
const PORT = 8021;
const BASE = `http://127.0.0.1:${PORT}/api/v1`;
const K1 = crypto.randomBytes(32).toString('base64');
const K2 = crypto.randomBytes(32).toString('base64');
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const rec = (ok, n, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' :: ' + d : ''}`); };

async function start(env) {
  const srv = spawn(NODE, [path.join(ROOT, 'server', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), XQB_DB: DB, XQB_DEMO_LOGIN: '1', ...env },
    stdio: 'ignore',
  });
  for (let i = 0; i < 40; i++) {
    try { if ((await fetch(BASE + '/health')).ok) return srv; } catch {}
    await sleep(250);
  }
  throw new Error('服务未就绪');
}
async function stop(srv) { srv.kill('SIGKILL'); await sleep(600); }

async function call(method, p, body, token) {
  const r = await fetch(BASE + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const ct = r.headers.get('content-type') || '';
  return { status: r.status, json: ct.includes('json') ? await r.json().catch(() => ({})) : {}, buf: ct.includes('json') ? null : Buffer.from(await r.arrayBuffer()) };
}
const login = async (p) => (await call('POST', '/auth/login', { phone: p, password: 'xqban@2026' })).json.data.token;

async function newOrder(elder) {
  const o = (await call('POST', '/orders', { elderId: 'SQ1001', itemCode: 'SOCIAL_CERT', itemName: '养老待遇资格认证协助', line: 'social' }, elder)).json.data;
  return o.orderNo;
}

async function main() {
  // A：K1 上传 A
  let srv = await start({ XQB_MASTER_KEY: K1, XQB_KMS_KEY_VERSION: 'k1' });
  let elder = await login('13800000001');
  let village = await login('13800000003');
  let no = await newOrder(elder);
  const evA = (await call('POST', '/evidence/upload', { orderNo: no, material: '身份证', mime: 'image/png', dataBase64: PNG }, village)).json.data.evidenceId;
  const dA1 = await call('GET', `/evidence/${evA}/file`, null, elder);
  rec(dA1.status === 200, 'K1 环境上传 A 并可解密');
  await stop(srv);

  // B：K2 + K1_OLD，上传 B
  srv = await start({ XQB_MASTER_KEY: K2, XQB_MASTER_KEY_OLD: K1, XQB_KMS_KEY_VERSION: 'k2' });
  elder = await login('13800000001');
  village = await login('13800000003');
  no = await newOrder(elder);
  const evB = (await call('POST', '/evidence/upload', { orderNo: no, material: '社保卡', mime: 'image/png', dataBase64: PNG }, village)).json.data.evidenceId;
  const dA2 = await call('GET', `/evidence/${evA}/file`, null, elder);
  const dB2 = await call('GET', `/evidence/${evB}/file`, null, elder);
  rec(dA2.status === 200, 'K2+K1 环境旧文件 A 仍可解密');
  rec(dB2.status === 200, 'K2 环境新文件 B 可解密');

  // C：rewrap 后移除 K1
  const rw = (await call('POST', '/admin/rewrap', {}, village)).json.data;
  rec(rw.rewrapped >= 2, 'rewrap 成功', `rewrapped=${rw.rewrapped}/${rw.total}`);
  await stop(srv);

  srv = await start({ XQB_MASTER_KEY: K2, XQB_KMS_KEY_VERSION: 'k2' });
  elder = await login('13800000001');
  const dA3 = await call('GET', `/evidence/${evA}/file`, null, elder);
  const dB3 = await call('GET', `/evidence/${evB}/file`, null, elder);
  rec(dA3.status === 200 && dA3.buf && dA3.buf[1] === 0x50, '仅 K2：迁移后的 A 正常解密（非损坏）');
  rec(dB3.status === 200, '仅 K2：B 正常解密');

  // D：负向——未 rewrap 的文件在缺 K1 时必须明确失败
  village = await login('13800000003');
  no = await newOrder(elder);
  const evC = (await call('POST', '/evidence/upload', { orderNo: no, material: '回执', mime: 'image/png', dataBase64: PNG }, village)).json.data;
  await stop(srv);

  srv = await start({ XQB_MASTER_KEY: crypto.randomBytes(32).toString('base64'), XQB_KMS_KEY_VERSION: 'k3' });
  elder = await login('13800000001');
  const dC = await call('GET', `/evidence/${evC.evidenceId}/file`, null, elder);
  rec(dC.status === 409, '缺旧密钥时明确拒绝（不是损坏文件）', `[${dC.status}] ${dC.json && dC.json.message || ''}`);
  await stop(srv);

  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  try { fs.rmSync(DB, { force: true }); } catch {}
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('中断：', e.message); process.exit(1); });
