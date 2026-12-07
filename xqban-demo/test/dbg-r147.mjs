/** 精确复现：服务大厅 → 远程问诊目录页，返回按钮是否生效 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9388; const PROFILE = 'D:\\123\\_cdp_r147';
fs.rmSync(PROFILE, { recursive: true, force: true });
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let wsUrl = null;
for (let i = 0; i < 40 && !wsUrl; i++) {
  try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); const p = l.find((t) => t.type === 'page'); if (p) wsUrl = p.webSocketDebuggerUrl; } catch {}
  if (!wsUrl) await sleep(300);
}
const ws = new WebSocket(wsUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 1; const pending = new Map(); const errors = [];
ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text); };
const send = (m, p = {}) => new Promise((r) => { const i = id++; pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p })); });
const evalx = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.value;

await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=services' });
await sleep(3500);

// 点远程问诊入口（clinic）
await evalx("document.querySelector('[data-act=\"service\"][data-svc=\"clinic\"]')?.click()");
await sleep(2200);
console.log('进入目录:', await evalx("(document.querySelector('.m-nav-title')||{}).textContent||''"), '| hash:', await evalx('location.hash'));

// 打印返回按钮几何与遮挡
console.log('返回按钮:', await evalx(`(()=>{const b=document.querySelector('.m-back');if(!b)return 'no-btn';
  const r=b.getBoundingClientRect();const s=getComputedStyle(b);
  const top=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
  return JSON.stringify({w:Math.round(r.width),h:Math.round(r.height),x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2),
    pe:s.pointerEvents, top: top? (top.className||top.tagName):'none'});})()`));

const box = JSON.parse(await evalx(`(()=>{const b=document.querySelector('.m-back');const r=b.getBoundingClientRect();return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2});})()`));
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 });
await sleep(1500);
console.log('点击后:', await evalx("(document.querySelector('.m-nav-title')||{}).textContent||''"), '| hash:', await evalx('location.hash'), '| 异常:', errors.length);

// 目录页是否只有一张卡片（业务详情页缺失）
const cards = await evalx("document.querySelectorAll('[data-act=\"catalog-item\"]').length");
console.log('目录卡片数:', cards);
ws.close(); chrome.kill();
