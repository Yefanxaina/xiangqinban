/** R14.5.2 五角色 × 三档字号 全链路审计（v3） */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9382;
const PROFILE = 'D:\\123\\_cdp_v3';
const OUT = 'D:\\123\\xqban-demo\\reports\\r1452-large-mode';
fs.rmSync(PROFILE, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let wsUrl = null;
for (let i = 0; i < 40 && !wsUrl; i++) {
  try {
    const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const p = l.find((t) => t.type === 'page');
    if (p) wsUrl = p.webSocketDebuggerUrl;
  } catch {}
  if (!wsUrl) await sleep(300);
}
const ws = new WebSocket(wsUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });

let id = 1; const pending = new Map(); const errors = []; let curNet = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text);
  if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
    curNet.push(m.params.response.status + ' ' + m.params.response.url.replace(/^.*\/api\/v1\//, ''));
  }
};
const send = (method, params = {}) => new Promise((r) => { const i = id++; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evalx = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.value;
const shot = async (f) => { fs.mkdirSync(path.dirname(f), { recursive: true }); const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(f, Buffer.from(r.data, 'base64')); };

const PROBE = `(() => {
  const page = document.querySelector('.m-body > .page');
  if (!page) return JSON.stringify({ ok:false, why:'no-page' });
  let el = page;
  while (el && el !== document.documentElement) {
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) <= 0.05)
      return JSON.stringify({ ok:false, why:'hidden:' + (el.className || el.tagName) });
    el = el.parentElement;
  }
  const cs = getComputedStyle(page);
  const r = page.getBoundingClientRect();
  const visible = Number(cs.opacity) > 0.95 && r.height > 30 && page.innerText.trim().length > 0;

  const body = document.querySelector('.m-body');
  const overflow = {
    html: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    body: document.body.scrollWidth - document.body.clientWidth,
    mbody: body ? body.scrollWidth - body.clientWidth : 0,
  };
  let cardOverflow = 0;
  document.querySelectorAll('.card, .kv, .list-row').forEach((n) => {
    const d = n.scrollWidth - n.clientWidth;
    if (d > cardOverflow) cardOverflow = d;
  });

  const targets = [];
  document.querySelectorAll('.m-back, .m-tab, .btn-block, .circ, .qbtn, [data-act="call"], .mini-btn').forEach((n) => {
    const b = n.getBoundingClientRect();
    if (b.width > 0 && b.height > 0) targets.push({ cls: (n.className||'').toString().slice(0,18), w: Math.round(b.width), h: Math.round(b.height) });
  });
  const smallTargets = targets.filter((t) => t.w < 44 || t.h < 44);

  let clipped = 0;
  document.querySelectorAll('.kv span, .kv b, .list-row .lr-main b, .page-h2, .btn-block').forEach((n) => {
    if (n.scrollWidth > n.clientWidth + 2) clipped++;
  });

  return JSON.stringify({ ok: visible, overflow, cardOverflow, targets: targets.length, small: smallTargets.slice(0,5), smallCount: smallTargets.length, clipped,
    textLen: page.innerText.trim().length, h: Math.round(r.height) });
})()`;

await send('Runtime.enable'); await send('Network.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

const MODES = [[0, 'standard'], [1, 'large'], [2, 'xlarge']];
const ROLES = [
  ['elder', ['home', 'services', 'orders', 'me']],
  ['family', ['familyHome', 'familyOrders', 'familyMe']],
  ['doctor', ['staffHome', 'staffTasks', 'staffMe']],
  ['nurse', ['staffHome', 'staffTasks', 'staffMe']],
  ['village', ['villageHome', 'villageOrders', 'staffMe']],
];

const lines = [];
const summary = { groups: 0, pages: 0, visible: 0, overflowBad: 0, tapBad: 0, clipBad: 0, exceptions: 0, netFail: 0, shots: 0 };

for (const [role, tabs] of ROLES) {
  for (const [fs, name] of MODES) {
    await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=home' });
    await sleep(2000);
    await evalx(`localStorage.setItem('xqban.role','${role}'); localStorage.setItem('xqban.big','${fs}'); localStorage.setItem('xqban.fs','${fs}'); localStorage.removeItem('xqban.route'); location.hash='';`);
    await send('Page.reload');
    await sleep(2600);
    summary.groups++;
    lines.push(`\n## ${role} / ${name}`);
    for (const tb of tabs) {
      curNet = [];
      const eb = errors.length;
      await evalx(`(()=>{const el=document.querySelector('.m-tab[data-tab="${tb}"]');if(el)el.click();return !!el;})()`);
      await sleep(1000);
      const p = JSON.parse(await evalx(PROBE));
      summary.pages++;
      if (p.ok) summary.visible++;
      if (p.overflow && (p.overflow.html > 0 || p.overflow.mbody > 0) || p.cardOverflow > 0) summary.overflowBad++;
      if (p.smallCount) summary.tapBad++;
      if (p.clipped) summary.clipBad++;
      if (errors.length > eb) summary.exceptions++;
      if (curNet.length) summary.netFail++;

      const bad = !p.ok || p.smallCount > 0 || (p.overflow && p.overflow.mbody > 0);
      lines.push(`  ${bad ? '✗' : '✓'} ${tb} 可见=${p.ok} 高=${p.h} 文字=${p.textLen} 溢出(html/mbody/卡片)=${p.overflow ? p.overflow.html + '/' + p.overflow.mbody + '/' + p.cardOverflow : '?'} 小热区=${p.smallCount} 截断=${p.clipped} 接口失败=${curNet.length}`);
      if (p.small && p.small.length) lines.push(`     小热区样例: ${JSON.stringify(p.small)}`);
      if (bad) {
        const f = path.join(OUT, role, `${name}-${tb}.png`);
        await shot(f); summary.shots++;
        lines.push(`     截图: ${f}`);
      }
    }
    // 大字模式下的返回导航
    await evalx("document.querySelector('.m-tab')?.click()"); await sleep(600);
    await evalx("(()=>{const el=document.querySelector('[data-to]');if(el)el.click();return !!el;})()");
    await sleep(1200);
    const hasBack = await evalx("!!document.querySelector('.m-back')");
    if (hasBack) {
      const box = JSON.parse(await evalx("(()=>{const b=document.querySelector('.m-back');const r=b.getBoundingClientRect();return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2});})()"));
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 });
      await sleep(1000);
      const backOk = JSON.parse(await evalx(PROBE)).ok;
      lines.push(`  返回导航: ${backOk ? '✓' : '✗'} 可见=${backOk}`);
      if (!backOk) { await shot(path.join(OUT, role, `${name}-back.png`)); summary.shots++; }
    } else {
      lines.push(`  返回导航: - 该页无返回按钮`);
    }
  }
}

lines.push('\n== 汇总 ==');
lines.push(`角色×字号组: ${summary.groups}`);
lines.push(`页面检查点: ${summary.pages}`);
lines.push(`可见率: ${(summary.visible / summary.pages * 100).toFixed(1)}% (${summary.visible}/${summary.pages})`);
lines.push(`横向溢出页: ${summary.overflowBad}`);
lines.push(`热区不达标页: ${summary.tapBad}`);
lines.push(`文字截断页: ${summary.clipBad}`);
lines.push(`未处理异常: ${errors.length}`);
lines.push(`接口失败页: ${summary.netFail}`);
lines.push(`失败截图: ${summary.shots}`);

const txt = lines.join('\n');
fs.writeFileSync(path.join(OUT, 'summary.txt'), txt, 'utf8');
console.log(txt);
ws.close(); chrome.kill();
process.exit(errors.length || summary.tapBad ? 1 : 0);
