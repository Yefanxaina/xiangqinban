/** 验证：底部 tab 可点击 + 页面无异常（证明事件绑定没被 JS 报错打断） */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9336;
const PROFILE = 'D:\\123\\_cdp_tab';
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

let id = 1; const pending = new Map(); const exceptions = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails.text);
};
const send = (method, params = {}) => new Promise((r) => { const i = id++; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evalx = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.value;

await send('Runtime.enable');
await send('Page.enable');
await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=home' });
await sleep(3500);

console.log('启动异常数：', exceptions.length);
const tabs = await evalx("Array.from(document.querySelectorAll('.m-tab')).map(e=>e.dataset.tab).join(',')");
console.log('tab 列表：', tabs);

for (const t of ['services', 'orders', 'me']) {
  const hit = await evalx("(()=>{const el=document.querySelector('.m-tab[data-tab=\"" + t + "\"]');if(!el)return 'no-el';el.click();return document.querySelector('.m-nav-title')?.textContent||'';})()");
  await sleep(600);
  const title = await evalx("(document.querySelector('.m-nav-title')||{}).textContent||''");
  console.log(`点击 ${t} → 标题：${title}`);
}

console.log('累计异常：', exceptions.length);
exceptions.slice(0, 5).forEach((e) => console.log(' !', e));
ws.close(); chrome.kill();
process.exit(exceptions.length ? 1 : 0);
