/** 验证：获取验证码 → 自动填充 → 登录成功，且无未处理异常 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9337;
const PROFILE = 'D:\\123\\_cdp_login';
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

let id = 1; const pending = new Map(); const exceptions = []; const apiErrors = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails.text);
  if (m.method === 'Network.responseReceived' && /\/api\//.test(m.params.response.url)) {
    apiErrors.push(m.params.response.url.split('/api/')[1] + ':' + m.params.response.status);
  }
};
const send = (method, params = {}) => new Promise((r) => { const i = id++; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evalx = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.value;

await send('Runtime.enable');
await send('Network.enable');
await send('Page.enable');
await send('Page.navigate', { url: 'http://127.0.0.1:8011/' });
await sleep(2500);

// 清掉本地会话，确保停在登录页
await evalx("localStorage.clear()");
await send('Page.navigate', { url: 'http://127.0.0.1:8011/' });
await sleep(2500);
console.log('当前标题：', await evalx("(document.querySelector('.m-nav-title')||{}).textContent||''"));

await evalx("(()=>{const e=document.querySelector('#fPhone');if(e){e.value='13800138000';e.dispatchEvent(new Event('input',{bubbles:true}));}return true;})()");
await evalx("(()=>{const e=document.querySelector('[data-act=\"send-code\"]');if(e)e.click();return true;})()");
await sleep(1200);

const codeVal = await evalx("(document.querySelector('#fCode')||{}).value || ''");
const toastText = await evalx("(document.querySelector('#toast')||{}).textContent || ''");
const toastVisible = await evalx("(()=>{const t=document.querySelector('#toast');return !!t && t.classList.contains('on');})()");
console.log('自动填入的验证码：', codeVal);
console.log('提示文案：', toastText, '| 可见:', toastVisible);

await evalx("(()=>{const e=document.querySelector('[data-act=\"login\"]');if(e)e.click();return true;})()");
await sleep(2500);
const title = await evalx("(document.querySelector('.m-nav-title')||{}).textContent||''");
console.log('登录后标题：', title);
console.log('未处理异常：', exceptions.length);
exceptions.slice(0, 3).forEach((e) => console.log(' !', e));
console.log('API 响应：', apiErrors.slice(-4).join(' '));

const ok = codeVal === '123456' && exceptions.length === 0 && !/登录/.test(title);
console.log(ok ? 'PASS 登录链路正常' : 'FAIL 登录链路异常');
ws.close(); chrome.kill();
process.exit(ok ? 0 : 1);
