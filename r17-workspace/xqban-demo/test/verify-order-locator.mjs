/** R14.7.3.3 定位器修复复核：工单卡片 / 筛选 / 两个 Tab */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9424;
const PROFILE = 'D:\\123\\_cdp_loc';
const OUT = 'D:\\123\\xqban-demo\\reports\\R14.7.3.3_locator_fix';
fs.rmSync(PROFILE, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--window-size=1400,1200', 'about:blank'], { stdio: 'ignore' });
let wsUrl = null;
for (let i = 0; i < 40 && !wsUrl; i++) {
  try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); const p = l.find((t) => t.type === 'page'); if (p) wsUrl = p.webSocketDebuggerUrl; } catch {}
  if (!wsUrl) await sleep(300);
}
const ws = new WebSocket(wsUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 1; const pending = new Map(); const errors = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.text || '').slice(0, 60));
};
const send = (me, p = {}) => new Promise((r) => { const i = id++; pending.set(i, r); ws.send(JSON.stringify({ id: i, method: me, params: p })); });
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true })).result?.value;

const snap = async () => JSON.parse(await ev(`JSON.stringify({
  title:(document.querySelector('.m-nav-title')||{}).textContent||'',
  tab:(document.querySelector('.m-tab.on')||{}).dataset?.tab||'',
  hash:location.hash,
  filters:[...document.querySelectorAll('.m-body .filter.on, .m-body .filter-btn.on')].map(e=>e.textContent.trim()).join(','),
  cards:document.querySelectorAll('.m-body [data-act="order-detail"]').length,
  nos:(document.querySelector('.m-body').innerText.match(/XQB\\d+/g)||[]).length
})`));

async function clickEl(expr) {
  const box = await ev(`(()=>{const el=${expr}; if(!el) return null; el.scrollIntoView({block:'center'});
    const r=el.getBoundingClientRect(); const cx=Math.round(r.left+r.width/2), cy=Math.round(r.top+r.height/2);
    const top=document.elementFromPoint(cx,cy); return JSON.stringify({x:cx,y:cy,hit:!!top&&(el===top||el.contains(top)),w:Math.round(r.width),h:Math.round(r.height)});})()`);
  if (!box) return { ok: false, why: 'not-found' };
  const b = JSON.parse(box);
  if (!b.hit) return { ok: false, why: 'not-hit', b };
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: b.x, y: b.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x, y: b.y, button: 'left', clickCount: 1 });
  return { ok: true, b };
}

await send('Runtime.enable'); await send('Page.enable');
const results = [];

async function enter(role, tab) {
  await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=home' });
  await sleep(1800);
  await ev(`localStorage.setItem('xqban.role','${role}'); localStorage.removeItem('xqban.route'); location.hash='';`);
  await send('Page.reload');
  await sleep(2600);
  if (tab) {
    await clickEl(`document.querySelector('.m-tab[data-tab="${tab}"]')`);
    await sleep(1500);
  }
}

// 1) 老人：工单卡片 → 详情 → 返回
for (let i = 0; i < 3; i++) {
  await enter('elder', 'orders');
  const before = await snap();
  const c = await clickEl(`document.querySelector('[data-act="order-detail"]')`);
  await sleep(1500);
  const after = await snap();
  const pass = c.ok && after.title !== before.title && after.nos > 0;
  results.push({ case: 'elder 工单卡片→详情', run: i + 1, pass, before: before.title, after: after.title, cards: before.cards, nos: after.nos, click: c.ok ? 'ok' : c.why });
  if (pass) {
    const back = await clickEl(`document.querySelector('.m-back')`);
    await sleep(1200);
    const backTitle = (await snap()).title;
    results.push({ case: 'elder 详情→返回', run: i + 1, pass: backTitle !== after.title, after: backTitle });
  }
}

// 2) 老人：三个筛选
for (const label of ['办理中', '已办结']) {
  await enter('elder', 'orders');
  const before = await snap();
  const c = await clickEl(`[...document.querySelectorAll('.m-body *')].find(e=>e.dataset.act==='order-filter' && e.innerText.trim().includes('${label}'))`);
  await sleep(1200);
  const after = await snap();
  const pass = c.ok && (after.filters !== before.filters || after.cards !== before.cards || after.nos !== before.nos);
  results.push({ case: `elder 筛选 ${label}`, pass, beforeCards: before.cards, afterCards: after.cards, filters: after.filters, click: c.ok ? 'ok' : c.why });
}

// 3) 家属 / 村委 内容区 Tab
for (const [role, base, act] of [['family', 'familyHome', 'familyOrders'], ['village', 'villageHome', 'villageOrders']]) {
  await enter(role, base);
  const before = await snap();
  const c = await clickEl(`document.querySelector('[data-act="tab"][data-tab="${act}"]')`);
  await sleep(1500);
  const after = await snap();
  results.push({ case: `${role} 内容区 Tab → ${act}`, pass: c.ok && after.tab === act, before: before.tab, after: after.tab, cards: after.cards, click: c.ok ? 'ok' : c.why });
}

fs.writeFileSync(path.join(OUT, 'locator-fix.json'), JSON.stringify({ ranAt: new Date().toISOString(), errors: errors.length, results }, null, 2), 'utf8');
for (const r of results) console.log(`${r.pass ? '✓' : '✗'} ${r.case} ${JSON.stringify(r).slice(0, 130)}`);
console.log(`\n通过 ${results.filter((r) => r.pass).length}/${results.length} ｜ 异常 ${errors.length}`);
ws.close(); chrome.kill();
