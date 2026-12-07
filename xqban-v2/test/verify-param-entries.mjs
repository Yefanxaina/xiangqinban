/** R16.3.2.5.3 三个参数页真实进入：catalog / itemDetail / orderDetail */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9444, PROFILE = 'D:\\123\\_cdp_param';
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8015';
const OUT = 'D:\\123\\xqban-v2\\docs\\R16.3.2_v2\\runtime-entry-values.json';
fs.rmSync(PROFILE, { recursive: true, force: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ch = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--window-size=1400,1200', 'about:blank'], { stdio: 'ignore' });
let u = null;
for (let i = 0; i < 50 && !u; i++) {
  try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); const p = l.find(t => t.type === 'page'); if (p) u = p.webSocketDebuggerUrl; } catch {}
  if (!u) await sleep(300);
}
const ws = new WebSocket(u);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 1; const pend = new Map(); const errs = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result); pend.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails; errs.push((d.exception && d.exception.description || d.text || '').split('\n')[0].slice(0, 80)); }
};
const send = (me, p = {}) => new Promise(r => { const i = id++; pend.set(i, r); ws.send(JSON.stringify({ id: i, method: me, params: p })); });
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true })).result?.value;
const snap = async () => JSON.parse(await ev(`JSON.stringify({title:(document.querySelector('.m-nav-title')||{}).textContent||'',hash:location.hash,
  text:(document.querySelector('.m-body')||{innerText:''}).innerText.replace(/\\s+/g,' ').trim().slice(0,70)})`));
async function tap(sel, idx = 0) {
  const box = await ev(`(() => { const els=[...document.querySelectorAll(${JSON.stringify(sel)})].filter(e=>{const r=e.getBoundingClientRect();return r.width>6&&r.height>6;});
    const e=els[${idx}]; if(!e) return null; e.scrollIntoView({block:'center'});
    const r=e.getBoundingClientRect(); const cx=Math.round(r.left+r.width/2), cy=Math.round(r.top+r.height/2);
    const top=document.elementFromPoint(cx,cy);
    return JSON.stringify({x:cx,y:cy,hit:!!top&&(e===top||e.contains(top)),code:e.dataset.code||null,no:e.dataset.no||null,svc:e.dataset.svc||null});})()`);
  if (!box) return { ok: false, why: 'not-found' };
  const b = JSON.parse(box);
  if (!b.hit) return { ok: false, why: 'not-hit', b };
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: b.x, y: b.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x, y: b.y, button: 'left', clickCount: 1 });
  return { ok: true, b };
}

await send('Runtime.enable'); await send('Page.enable');
const result = { ranAt: new Date().toISOString(), base: BASE };

// 初始化老人角色
await send('Page.navigate', { url: BASE + '/?demo=home' });
await sleep(2600);
await ev("localStorage.setItem('xqban.role','elder'); localStorage.removeItem('xqban.route'); location.hash=''");
await send('Page.reload'); await sleep(2400);

// A. services → 社保服务 → catalog
await tap('.m-tab[data-tab="services"]'); await sleep(1200);
const beforeSvc = await snap();
const svc = await tap('[data-act="service"]', 1);
await sleep(1600);
const cat = await snap();
result.catalog = { source: 'services', before: beforeSvc.title, hash: cat.hash, title: cat.title,
  svcData: svc.ok ? svc.b.svc : null, runtimeValue: (cat.hash.match(/category=([\w-]+)/) || [null, null])[1],
  text: cat.text, verified: /事项|目录/.test(cat.text) && !!cat.hash.includes('catalog') };

// B. catalog → 第一张事项卡 → itemDetail
const item = await tap('.m-body [data-act="catalog-item"]', 0);
await sleep(1600);
const det = await snap();
result.itemDetail = { source: 'catalog', hash: det.hash, title: det.title, cardCode: item.ok ? item.b.code : null,
  runtimeValue: (det.hash.match(/code=([\w-]+)/) || [null, null])[1], text: det.text,
  verified: /详情|材料|办理/.test(det.text) && !!det.hash.includes('itemDetail') };

// C. orders → 第一条工单 → orderDetail
await tap('.m-tab[data-tab="orders"]'); await sleep(1500);
const ord = await snap();
const card = await tap('.m-body [data-act="order-detail"]', 0);
await sleep(1600);
const od = await snap();
result.orderDetail = { source: 'orders', listText: ord.title, hash: od.hash, title: od.title,
  cardNo: card.ok ? card.b.no : null,
  runtimeValue: (od.hash.match(/no=([\w-]+)/) || [null, null])[1], text: od.text,
  verified: /办理详情|工单/.test(od.text) && !!od.hash.includes('orderDetail') };

result.exceptions = errs.slice(0, 3);
fs.writeFileSync(OUT, JSON.stringify(result, null, 2), 'utf8');
console.log(JSON.stringify(result, null, 2).slice(0, 2000));
ws.close(); ch.kill();
