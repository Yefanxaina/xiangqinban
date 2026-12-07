/** 联系村委/社保事项：UI 点击 → 目标联系人核对 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9334;
const PROFILE = 'D:\\123\\_cdp_v';
fs.rmSync(PROFILE, { recursive: true, force: true });

const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--window-size=1400,1000', 'about:blank'],
  { stdio: 'ignore' });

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

let id = 1;
const pending = new Map();
const exceptions = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails.text);
};
const send = (method, params = {}) => new Promise((r) => { const i = id++; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evalx = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.value;

await send('Runtime.enable');
await send('Page.enable');
await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=services' });
await sleep(4000);

const svcBtns = await evalx("Array.from(document.querySelectorAll('[data-svc]')).map(e=>e.dataset.svc).join(',')");
console.log('服务入口：', svcBtns || '(无 data-svc)');

await evalx("(()=>{const el=document.querySelector('[data-svc=\"cert\"]')||document.querySelector('[data-act=\"svc\"][data-svc=\"cert\"]');if(el){el.click();return true;}return false;})()");
await sleep(2500);
const pickNames = await evalx("Array.from(document.querySelectorAll('[data-act=\"v2-call\"]')).map(e=>e.textContent.trim().slice(0,20)).join(' | ')");
console.log('选人页候选：', pickNames || '(空)');

const clicked = await evalx("(()=>{const el=document.querySelector('[data-act=\"v2-call\"]');if(!el)return false;el.click();return true;})()");
await sleep(2000);
const peer = await evalx("(document.querySelector('.cr-name')||{}).textContent||''");
const role = await evalx("(document.querySelector('.cr-role')||{}).textContent||''");
const status = await evalx("(document.querySelector('#callStatus')||{}).textContent||''");
console.log('点击结果：', clicked, '| 通话对象：', peer, '| 角色：', role, '| 状态：', status);
console.log('未处理异常：', exceptions.length);
console.log(peer && !peer.includes('张海燕') ? 'PASS 村委/社保目标正确' : 'FAIL 目标错误或未进入通话页');

ws.close(); chrome.kill();
process.exit(peer && !peer.includes('张海燕') && exceptions.length === 0 ? 0 : 1);
