/** 家属端逐按钮点击检查 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9360;
const PROFILE = 'D:\\123\\_cdp_fam';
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
    errors.push((d.exception && d.exception.description || d.text || '').split('\n')[0]);
  }
};
const send = (method, params = {}) => new Promise((r) => { const i = id++; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evalx = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.value;
const snap = () => evalx("JSON.stringify({t:(document.querySelector('.m-nav-title')||{}).textContent||'',len:(document.querySelector('.m-body')||{innerHTML:''}).innerHTML.length})");

await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=family' });
await sleep(4000);
console.log('起始', await snap());

const acts = await evalx("Array.from(document.querySelectorAll('.m-body [data-act]')).map(e=>e.dataset.act+':'+(e.dataset.to||e.dataset.tab||e.dataset.type||e.dataset.cid||'')).filter((v,i,a)=>a.indexOf(v)===i).join(' | ')");
console.log('可点元素:', acts);

for (const a of (acts || '').split(' | ').filter(Boolean).slice(0, 8)) {
  const [act, arg] = a.split(':');
  const before = errors.length;
  await evalx(`(()=>{const el=document.querySelector('[data-act="${act}"]');if(!el)return false;el.click();return true;})()`);
  await sleep(1200);
  const s = JSON.parse(await snap());
  const bad = s.len < 300 || errors.length > before;
  console.log(`  ${bad ? '✗' : '✓'} ${a} → ${s.t} (${s.len})`);
  await evalx("document.querySelector('.m-back')?.click()");
  await sleep(600);
}
console.log('异常:', errors.length);
errors.slice(0, 4).forEach((e) => console.log(' !', e));
ws.close(); chrome.kill();
