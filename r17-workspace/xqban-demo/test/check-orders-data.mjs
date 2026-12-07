/** R14.7.3.2 工单数据四层核查：DB / 权限 / 接口 / DOM */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9422;
const PROFILE = 'D:\\123\\_cdp_data';
const DB = process.env.XQB_DB || 'D:\\123\\xqban-v2\\server\\data\\xqban.db';
const API = 'http://127.0.0.1:8012/api/v1';
const OUT = 'D:\\123\\xqban-demo\\reports\\R14.7.3.2_data_check';
fs.rmSync(PROFILE, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- 1) DB 层 ----------
const db = new DatabaseSync(DB, { readOnly: true });
const dbTotal = db.prepare('SELECT COUNT(*) AS n FROM service_order').get().n;
const dbSample = db.prepare('SELECT no, elder_id, platform_state, created_at FROM service_order ORDER BY created_at DESC LIMIT 5').all();
const dbByPlatform = db.prepare('SELECT platform_state, COUNT(*) AS n FROM service_order GROUP BY platform_state').all();

// ---------- 2) 接口层 ----------
const call = async (m, p, b, t) => {
  const r = await fetch(API + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined });
  return { status: r.status, json: await r.json().catch(() => ({})) };
};
const login = async (phone) => (await call('POST', '/auth/login', { phone, password: 'xqban@2026' })).json?.data?.token;

const tokens = {};
for (const [role, phone] of [['elder', '13800000001'], ['family', '13800000004'], ['village', '13800000003']]) {
  tokens[role] = await login(phone);
}
const apiResult = {};
for (const role of Object.keys(tokens)) {
  const r = await call('GET', '/orders?limit=100', null, tokens[role]);
  const items = r.json?.data?.items || [];
  apiResult[role] = { status: r.status, count: items.length, sample: items.slice(0, 3).map((o) => o.orderNo || o.no) };
}

// ---------- 3) DOM 层 ----------
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--window-size=1400,1200', 'about:blank'], { stdio: 'ignore' });
let wsUrl = null;
for (let i = 0; i < 40 && !wsUrl; i++) {
  try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); const p = l.find((t) => t.type === 'page'); if (p) wsUrl = p.webSocketDebuggerUrl; } catch {}
  if (!wsUrl) await sleep(300);
}
const ws = new WebSocket(wsUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 1; const pending = new Map();
ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } };
const send = (me, p = {}) => new Promise((r) => { const i = id++; pending.set(i, r); ws.send(JSON.stringify({ id: i, method: me, params: p })); });
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true })).result?.value;

await send('Runtime.enable'); await send('Page.enable');

const dom = {};
for (const [role, tab] of [['elder', 'orders'], ['family', 'familyOrders'], ['village', 'villageOrders']]) {
  await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=home' });
  await sleep(1800);
  await ev(`localStorage.setItem('xqban.role','${role}'); localStorage.removeItem('xqban.route'); location.hash='';`);
  await send('Page.reload');
  await sleep(2600);
  const tabs = await ev("document.querySelectorAll('.m-tab').length");
  if (Number(tabs) > 0) {
    const box = await ev(`(()=>{const e=document.querySelector('.m-tab[data-tab="${tab}"]');if(!e)return null;const r=e.getBoundingClientRect();return JSON.stringify({x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)});})()`);
    if (box) { const b = JSON.parse(box); await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: b.x, y: b.y, button: 'left', clickCount: 1 }); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x, y: b.y, button: 'left', clickCount: 1 }); await sleep(2000); }
  }
  dom[role] = JSON.parse(await ev(`JSON.stringify({
    listRows: document.querySelectorAll('.m-body .list-row').length,
    cards: document.querySelectorAll('.m-body .card').length,
    orderNos: (document.querySelector('.m-body').innerText.match(/XQB\\d+/g)||[]).length,
    firstCardClass: (document.querySelector('.m-body .card')||{}).className || null,
    bodyText: (document.querySelector('.m-body').innerText||'').replace(/\\s+/g,' ').slice(0,80)
  })`));
}
ws.close(); chrome.kill();

const report = { ranAt: new Date().toISOString(), db: { total: dbTotal, byPlatform: dbByPlatform, sample: dbSample }, api: apiResult, dom };
fs.writeFileSync(path.join(OUT, 'data-check.json'), JSON.stringify(report, null, 2), 'utf8');

console.log(`DB 工单总数: ${dbTotal}`);
console.log('DB 状态分布:', JSON.stringify(dbByPlatform));
console.log('DB 样例:', dbSample.map((r) => `${r.no}/${r.elder_id}/${r.platform_state}`).join(', '));
console.log('---');
for (const role of Object.keys(apiResult)) console.log(`接口 ${role}: status=${apiResult[role].status} count=${apiResult[role].count} 样例=${apiResult[role].sample.join(',')}`);
console.log('---');
for (const role of Object.keys(dom)) console.log(`DOM ${role}: listRow=${dom[role].listRows} card=${dom[role].cards} XQB文本=${dom[role].orderNos} 文本="${dom[role].bodyText}"`);
