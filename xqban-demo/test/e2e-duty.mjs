/** 验证：loading 不再遮白页面；排班页可读 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9368;
const PROFILE = 'D:\\123\\_cdp_load';
fs.rmSync(PROFILE, { recursive: true, force: true });
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let wsUrl = null;
for (let i = 0; i < 40 && !wsUrl; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const p = list.find((t) => t.type === 'page');
    if (p) wsUrl = p.webSocketDebuggerUrl;
  } catch {}
  if (!wsUrl) await sleep(300);
}
const ws = new WebSocket(wsUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 1; const pending = new Map(); const errors = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text);
};
const send = (method, params = {}) => new Promise((r) => { const i = id++; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evalx = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.value;

let pass = 0, fail = 0;
const rec = (ok, n, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' :: ' + d : ''}`); };
const shot = async (f) => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(f, Buffer.from(r.data, 'base64')); };

await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=home' });
await sleep(3000);
await evalx("localStorage.setItem('xqban.role','doctor')");
await send('Page.reload');
await sleep(3500);

// 进入排班
await evalx("(()=>{const el=document.querySelector('.m-tab[data-tab=\"staffMe\"]');if(el)el.click();return true;})()");
await sleep(1000);
await evalx("(()=>{const el=document.querySelector('[data-to=\"duty\"]');if(el)el.click();return true;})()");
await sleep(2000);

const title = await evalx("(document.querySelector('.m-nav-title')||{}).textContent||''");
const rows = await evalx("document.querySelectorAll('.list-row').length");
const overlay = await evalx("(()=>{const l=document.querySelector('#loading');if(!l)return 'no-el';const s=getComputedStyle(l);return JSON.stringify({on:l.classList.contains('on'),display:s.display,bg:s.backgroundColor});})()");
rec(/排班/.test(title), '进入值班与排班页', title);
rec(rows >= 3, '排班列表有数据', `${rows} 行`);
rec(!JSON.parse(overlay).on, 'loading 蒙层未常驻', overlay);

await shot('D:\\123\\_duty.png');
console.log('异常:', errors.length);
rec(errors.length === 0, '无未处理异常');
console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
ws.close(); chrome.kill();
process.exit(fail ? 1 : 0);
