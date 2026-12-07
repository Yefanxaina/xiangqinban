/** 全量页面可达性审计：逐个 data-to / data-tab 点击，检测空页与异常 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9356;
const PROFILE = 'D:\\123\\_cdp_audit';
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

const snap = () => evalx(`(()=>{const b=document.querySelector('.m-body');return JSON.stringify({t:(document.querySelector('.m-nav-title')||{}).textContent||'',len:b?b.innerHTML.length:0});})()`);

await send('Runtime.enable'); await send('Page.enable');

const problems = [];
for (const role of ['elder', 'family']) {
  await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=home' });
  await sleep(2500);
  await evalx(`localStorage.setItem('xqban.role','${role}'); localStorage.removeItem('xqban.route'); location.hash='';`);
  await send('Page.reload');
  await sleep(3000);

  const targets = await evalx("Array.from(document.querySelectorAll('[data-to]')).map(e=>e.dataset.to).filter((v,i,a)=>a.indexOf(v)===i).join(',')");
  const tabs = await evalx("Array.from(document.querySelectorAll('.m-tab')).map(e=>e.dataset.tab).join(',')");
  console.log(`\n[${role}] data-to: ${targets} | tabs: ${tabs}`);

  for (const t of (targets || '').split(',').filter(Boolean)) {
    const before = errors.length;
    await evalx(`(()=>{const el=document.querySelector('[data-to="${t}"]');if(el)el.click();return !!el;})()`);
    await sleep(1100);
    const s = JSON.parse(await snap());
    const bad = s.len < 400 || errors.length > before;
    console.log(`  ${bad ? '✗' : '✓'} ${t} → ${s.t} (${s.len})`);
    if (bad) problems.push(`${role}:${t}:${s.t}:${s.len}`);
    // 回首页继续下一个
    await evalx("(()=>{const el=document.querySelector('.m-tab[data-tab=\"home\"]')||document.querySelector('.m-tab');if(el)el.click();return true;})()");
    await sleep(700);
  }

  for (const tb of (tabs || '').split(',').filter(Boolean)) {
    await evalx(`(()=>{const el=document.querySelector('.m-tab[data-tab="${tb}"]');if(el)el.click();return !!el;})()`);
    await sleep(1100);
    const s = JSON.parse(await snap());
    const bad = s.len < 400;
    console.log(`  ${bad ? '✗' : '✓'} tab:${tb} → ${s.t} (${s.len})`);
    if (bad) problems.push(`${role}:tab:${tb}:${s.len}`);
  }
}

console.log('\n异常总数:', errors.length);
errors.slice(0, 5).forEach((e) => console.log(' !', e));
console.log('问题页:', problems.length ? problems.join(' | ') : '无');
ws.close(); chrome.kill();
