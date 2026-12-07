/** 验证：紧急呼叫名单完整 + 政策分类不被吞 + 大字尺寸 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9338;
const PROFILE = 'D:\\123\\_cdp_r12';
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
const shot = async (file) => {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
};

await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=home' });
await sleep(3500);

// 大字维度
await evalx("(()=>{const b=document.querySelector('[data-act=\"toggle-big\"]');if(b){b.click();b.click();}return true;})()");
await sleep(500);
const bigInfo = await evalx(`(()=>{
  const el=document.querySelector('.circ-lb')||document.querySelector('.btn-block');
  const c=getComputedStyle(document.querySelector('.phone')||document.body);
  const call=document.querySelector('.em-call');
  return JSON.stringify({
    phoneClass: (document.querySelector('.phone')||{}).className||'',
    labelSize: el?getComputedStyle(el).fontSize:null,
    callBtn: call?getComputedStyle(call).height:null,
  });
})()`);
console.log('大字模式:', bigInfo);

// 紧急呼叫
await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=rescue' });
await sleep(3500);
const rows = await evalx("Array.from(document.querySelectorAll('.rs-name')).map(e=>e.textContent.trim()).join(' | ')");
console.log('紧急呼叫名单:', rows);
await shot('D:\\123\\_r12_rescue.png');

// 政策播报
await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=policyList' });
await sleep(3000);
const tagInfo = await evalx(`(()=>{
  const bar=document.querySelector('.filter-bar.scroll');
  if(!bar) return 'no-bar';
  const items=Array.from(bar.querySelectorAll('.filter'));
  return JSON.stringify({count:items.length, scrollW:bar.scrollWidth, clientW:bar.clientWidth,
    widths:items.slice(0,3).map(i=>i.getBoundingClientRect().width)});
})()`);
console.log('政策分类行:', tagInfo);
await shot('D:\\123\\_r12_policy.png');

console.log('异常:', errors.length);
ws.close(); chrome.kill();
process.exit(0);
