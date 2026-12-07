/** P0 诊断：点击「服务」是否白屏；采集 hash / DOM / 异常 / 网络 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9350;
const PROFILE = 'D:\\123\\_cdp_p0';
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

let id = 1; const pending = new Map(); const errors = []; const net = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') {
    const d = m.params.exceptionDetails;
    errors.push((d.exception && d.exception.description || d.text || '').split('\n').slice(0, 3).join(' | '));
  }
  if (m.method === 'Network.loadingFailed') net.push('FAIL ' + m.params.errorText);
  if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
    net.push(m.params.response.status + ' ' + m.params.response.url);
  }
};
const send = (method, params = {}) => new Promise((r) => { const i = id++; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evalx = async (e) => {
  const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true });
  if (r && r.exceptionDetails) return { __err: r.exceptionDetails.text };
  return r && r.result ? r.result.value : undefined;
};

await send('Runtime.enable');
await send('Network.enable');
await send('Page.enable');
await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=home' });
await sleep(4000);

const snap = () => evalx(`(()=>{
  const body=document.querySelector('.m-body');
  return JSON.stringify({
    hash: location.hash,
    title: (document.querySelector('.m-nav-title')||{}).textContent||'',
    bodyLen: body? body.innerHTML.length : -1,
    bodyText: body? body.textContent.replace(/\\s+/g,' ').trim().slice(0,60) : '',
    circles: document.querySelectorAll('.circ').length,
  });
})()`);

console.log('初始:', await snap());

const clicked = await evalx("(()=>{const b=document.querySelector('.m-tab[data-tab=\"services\"]');if(!b)return 'no-tab';b.click();return 'ok';})()");
await sleep(2500);
console.log('点击服务:', clicked);
console.log('点击后:', await snap());
console.log('异常:', errors.length);
errors.slice(0, 4).forEach((e) => console.log('  !', e));
console.log('网络异常:', net.slice(0, 5).join(' | ') || '无');

// 再点第 2、3 次，看重试/连续点击
for (let i = 0; i < 3; i++) {
  await evalx("document.querySelector('.m-tab[data-tab=\"services\"]').click()");
  await sleep(600);
}
console.log('连点后:', await snap());
console.log('累计异常:', errors.length);

ws.close(); chrome.kill();
