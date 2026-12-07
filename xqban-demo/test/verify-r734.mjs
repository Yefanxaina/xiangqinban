/** R14.7.3.4 家属/村委 DOM 发现 + 老人筛选真实性 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9426;
const PROFILE = 'D:\\123\\_cdp_r734';
const OUT = 'D:\\123\\xqban-demo\\reports\\R14.7.3.4';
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

async function clickExpr(expr) {
  const box = await ev(`(()=>{const el=${expr}; if(!el) return null; el.scrollIntoView({block:'center'});
    const r=el.getBoundingClientRect(); const cx=Math.round(r.left+r.width/2), cy=Math.round(r.top+r.height/2);
    const top=document.elementFromPoint(cx,cy); return JSON.stringify({x:cx,y:cy,hit:!!top&&(el===top||el.contains(top))});})()`);
  if (!box) return false;
  const b = JSON.parse(box);
  if (!b.hit) return false;
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: b.x, y: b.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x, y: b.y, button: 'left', clickCount: 1 });
  return true;
}

async function enter(role, tab) {
  await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=home' });
  await sleep(1700);
  await ev(`localStorage.setItem('xqban.role','${role}'); localStorage.removeItem('xqban.route'); location.hash='';`);
  await send('Page.reload');
  await sleep(2400);
  if (tab) { await clickExpr(`document.querySelector('.m-tab[data-tab="${tab}"]')`); await sleep(1600); }
}

const DUMP = (tabName) => `(() => {
  const body = document.querySelector('.m-body');
  const acts = {};
  [...body.querySelectorAll('[data-act]')].forEach(e => {
    const k = e.dataset.act + (e.dataset.to ? '>' + e.dataset.to : '');
    acts[k] = (acts[k] || 0) + 1;
  });
  const firstCard = [...body.querySelectorAll('[data-act]')].find(e => /XQB\\d+/.test(e.innerText));
  return JSON.stringify({
    tab: '${tabName}',
    acts,
    hasXQB: /XQB\\d+/.test(body.innerText),
    xqbCount: (body.innerText.match(/XQB\\d+/g) || []).length,
    cardTag: firstCard ? firstCard.tagName : null,
    cardClass: firstCard ? (firstCard.className || '') : null,
    cardAct: firstCard ? (firstCard.dataset.act || '') : null,
    cardNo: firstCard ? (firstCard.dataset.no || firstCard.dataset.code || '') : null,
    cardText: firstCard ? firstCard.innerText.replace(/\\s+/g,' ').slice(0, 60) : null
  });
})()`;

const LIST = `(() => {
  const cards = [...document.querySelectorAll('.m-body [data-act="order-detail"]')];
  return JSON.stringify(cards.map(c => {
    const t = c.innerText.replace(/\\s+/g, ' ');
    const no = (t.match(/XQB\\d+/) || [''])[0];
    const state = /已办结|已完成/.test(t) ? 'done' : (/办理中|进行中|待确认|受理中/.test(t) ? 'doing' : 'other');
    return { no, state };
  }));
})()`;

await send('Runtime.enable'); await send('Page.enable');
const out = { ranAt: new Date().toISOString(), dom: {}, filters: {} };

// 1) 家属 / 村委 DOM 发现
for (const [role, tab] of [['family', 'familyOrders'], ['village', 'villageOrders']]) {
  await enter(role, tab);
  out.dom[role] = JSON.parse(await ev(DUMP(tab)));
  console.log(`[DOM] ${role}/${tab}:`, JSON.stringify(out.dom[role]));
}

// 2) 老人筛选真实性
await enter('elder', 'orders');
const before = JSON.parse(await ev(LIST));
const clickFilter = async (label) => clickExpr(`[...document.querySelectorAll('.m-body *')].find(e=>e.dataset.act==='order-filter' && e.innerText.trim().includes('${label}'))`);

let afterDoing = [];
if (await clickFilter('办理中')) { await sleep(1300); afterDoing = JSON.parse(await ev(LIST)); }
let afterDone = [];
if (await clickFilter('已办结')) { await sleep(1300); afterDone = JSON.parse(await ev(LIST)); }

const badDoing = afterDoing.filter((x) => x.state === 'done').length;
const badDone = afterDone.filter((x) => x.state !== 'done').length;
out.filters = {
  before: { count: before.length, states: before.reduce((m, x) => (m[x.state] = (m[x.state] || 0) + 1, m), {}) },
  doing: { count: afterDoing.length, badCount: badDoing },
  done: { count: afterDone.length, badCount: badDone },
  beforeNos: before.map((x) => x.no).slice(0, 5),
  doingNos: afterDoing.map((x) => x.no).slice(0, 5),
  doneNos: afterDone.map((x) => x.no).slice(0, 5),
};
console.log('[FILTER]', JSON.stringify(out.filters, null, 1));

out.errors = errors.length;
fs.writeFileSync(path.join(OUT, 'dom-discovery.json'), JSON.stringify({ dom: out.dom, filters: out.filters, errors }, null, 2), 'utf8');
ws.close(); chrome.kill();
