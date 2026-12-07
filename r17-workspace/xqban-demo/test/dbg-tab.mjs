/** 最小复现：点服务 tab 后是否真的切换 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9358;
const PROFILE = 'D:\\123\\_cdp_dbg';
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
let id = 1; const pending = new Map();
ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise((r) => { const i = id++; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evalx = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.value;

await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=home' });
await sleep(4000);

const st = () => evalx("JSON.stringify({h:location.hash,t:(document.querySelector('.m-nav-title')||{}).textContent||'',n:document.querySelectorAll('.circ').length,len:(document.querySelector('.m-body')||{innerHTML:''}).innerHTML.length})");
console.log('初始', await st());
console.log('tab 数', await evalx("document.querySelectorAll('.m-tab').length"), await evalx("Array.from(document.querySelectorAll('.m-tab')).map(e=>e.dataset.tab).join(',')"));
await evalx("document.querySelector('.m-tab[data-tab=\"services\"]').click()");
await sleep(1500);
console.log('点服务后', await st());
await evalx("document.querySelector('.m-tab[data-tab=\"orders\"]').click()");
await sleep(1200);
console.log('点办理后', await st());
ws.close(); chrome.kill();
