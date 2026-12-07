/** 五角色底部 Tab 诊断：结构化失败原因 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9420;
const PROFILE = 'D:\\123\\_cdp_tabdiag';
const OUT = 'D:\\123\\xqban-demo\\reports\\R14.7.3.1_V3.3_bottom_tab_diag';
fs.rmSync(PROFILE, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--window-size=1400,1200', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1200, deviceScaleFactor: 1, mobile: false });

const CASES = {
  elder: ['services', 'orders', 'me'],
  family: ['familyOrders', 'familyMe'],
  doctor: ['staffTasks', 'staffMe'],
  nurse: ['staffTasks', 'staffMe'],
  village: ['villageOrders', 'staffMe'],
};

const results = [];

for (const [role, tabs] of Object.entries(CASES)) {
  await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=home' });
  await sleep(2000);
  await ev(`localStorage.setItem('xqban.role','${role}'); localStorage.removeItem('xqban.route'); location.hash='';`);
  await send('Page.reload');
  await sleep(2600);

  for (const tab of tabs) {
    const rec = { role, tab, steps: {} };
    // 1) 原始坐标与可见性
    const pre = await ev(`(() => {
      const el = document.querySelector('.m-tab[data-tab="${tab}"]');
      if (!el) return JSON.stringify({ found:false });
      const r = el.getBoundingClientRect();
      const vw = innerWidth, vh = innerHeight;
      return JSON.stringify({ found:true, x:Math.round(r.left), y:Math.round(r.top), w:Math.round(r.width), h:Math.round(r.height),
        inViewport: r.top >= 0 && r.left >= 0 && r.bottom <= vh && r.right <= vw, vw, vh,
        position: getComputedStyle(el).position, parentPos: getComputedStyle(el.parentElement).position });
    })()`);
    rec.steps.pre = JSON.parse(pre || '{}');
    if (!rec.steps.pre.found) { rec.verdict = 'ELEMENT_NOT_FOUND'; results.push(rec); continue; }

    // 2) 滚动到视口内并等待布局
    await ev(`(() => { const el = document.querySelector('.m-tab[data-tab="${tab}"]'); if (el) el.scrollIntoView({ block:'center' }); })()`);
    await sleep(350);
    const post = await ev(`(() => {
      const el = document.querySelector('.m-tab[data-tab="${tab}"]');
      const r = el.getBoundingClientRect();
      const cx = Math.round(r.left + r.width/2), cy = Math.round(r.top + r.height/2);
      const top = document.elementFromPoint(cx, cy);
      return JSON.stringify({ x:cx, y:cy, w:Math.round(r.width), h:Math.round(r.height),
        inViewport: r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth,
        topClass: top ? (top.className || top.tagName) : null,
        hit: !!top && (el === top || el.contains(top)) });
    })()`);
    rec.steps.post = JSON.parse(post || '{}');

    if (rec.steps.post.w < 6 || rec.steps.post.h < 6) { rec.verdict = 'ZERO_SIZE'; results.push(rec); continue; }
    if (!rec.steps.post.inViewport) { rec.verdict = 'OUT_OF_VIEWPORT'; results.push(rec); continue; }
    if (!rec.steps.post.hit) { rec.verdict = 'OBSTRUCTED'; results.push(rec); continue; }

    // 3) CDP 真实鼠标点击
    const { x, y } = rec.steps.post;
    const before = JSON.parse(await ev("JSON.stringify({tab:(document.querySelector('.m-tab.on')||{}).dataset?.tab||'', title:(document.querySelector('.m-nav-title')||{}).textContent||''})"));
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });

    // 4) 轮询 active
    let changed = false; let after = before;
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      after = JSON.parse(await ev("JSON.stringify({tab:(document.querySelector('.m-tab.on')||{}).dataset?.tab||'', title:(document.querySelector('.m-nav-title')||{}).textContent||''})"));
      if (after.tab === tab) { changed = true; break; }
    }
    rec.steps.click = { before, after, changed };
    rec.verdict = changed ? 'PASS' : 'CLICK_NO_STATE_CHANGE';
    results.push(rec);
  }
}

const tally = results.reduce((m, r) => (m[r.verdict] = (m[r.verdict] || 0) + 1, m), {});
fs.writeFileSync(path.join(OUT, 'bottom-tab-diag.json'), JSON.stringify({ ranAt: new Date().toISOString(), viewport: '1400x1200', tally, results }, null, 2), 'utf8');

console.log('角色/目标            判定                     状态');
for (const r of results) {
  const s = r.steps.post ? `rect=${r.steps.post.w}x${r.steps.post.h} inVP=${r.steps.post.inViewport} hit=${r.steps.post.hit} top=${r.steps.post.topClass}` : '';
  console.log(`${r.role}/${r.tab}`.padEnd(22), (r.verdict || '').padEnd(24), s);
}
console.log('\n统计:', JSON.stringify(tally));
ws.close(); chrome.kill();
