/** 按角色复核「服务」是否白屏 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9352;
const PROFILE = 'D:\\123\\_cdp_p0b';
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
  if (m.method === 'Runtime.exceptionThrown') {
    const d = m.params.exceptionDetails;
    errors.push((d.exception && d.exception.description || d.text || '').split('\n').slice(0, 2).join(' | '));
  }
};
const send = (method, params = {}) => new Promise((r) => { const i = id++; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evalx = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.value;

await send('Runtime.enable'); await send('Page.enable');

for (const role of ['elder', 'family', 'doctor', 'nurse', 'village']) {
  await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=home' });
  await sleep(2500);
  await evalx(`localStorage.setItem('xqban.role','${role}'); localStorage.removeItem('xqban.route');`);
  await send('Page.reload');
  await sleep(3000);
  const before = errors.length;
  const hasTab = await evalx("!!document.querySelector('.m-tab[data-tab=\"services\"]')");
  if (hasTab) await evalx("document.querySelector('.m-tab[data-tab=\"services\"]').click()");
  await sleep(1200);
  const snap = await evalx(`(()=>{const b=document.querySelector('.m-body');return JSON.stringify({title:(document.querySelector('.m-nav-title')||{}).textContent||'',len:b?b.innerHTML.length:-1,circles:document.querySelectorAll('.circ').length});})()`);
  console.log(role, '| tab:', hasTab, '|', snap, '| 新增异常:', errors.length - before);
}
errors.slice(0, 6).forEach((e) => console.log('  !', e));
ws.close(); chrome.kill();
