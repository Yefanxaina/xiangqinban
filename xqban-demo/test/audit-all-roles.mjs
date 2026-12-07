/** 全角色页面截图与点击清单（真实浏览器） */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9364;
const PROFILE = 'D:\\123\\_cdp_roles15';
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
let id = 1; const pending = new Map(); const errors = []; const netFail = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') {
    const d = m.params.exceptionDetails;
    errors.push((d.exception && d.exception.description || d.text || '').split('\n')[0]);
  }
  if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
    netFail.push(m.params.response.status + ' ' + m.params.response.url.replace(/^.*\/api\/v1\//, ''));
  }
};
const send = (method, params = {}) => new Promise((r) => { const i = id++; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evalx = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.value;
const snap = () => evalx("JSON.stringify({t:(document.querySelector('.m-nav-title')||{}).textContent||'',len:(document.querySelector('.m-body')||{innerHTML:''}).innerHTML.length})");

await send('Runtime.enable'); await send('Network.enable'); await send('Page.enable');

const roles = ['elder', 'family', 'doctor', 'nurse', 'village'];
const report = [];

for (const role of roles) {
  await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=home' });
  await sleep(2200);
  await evalx(`localStorage.setItem('xqban.role','${role}'); localStorage.removeItem('xqban.route'); location.hash='';`);
  await send('Page.reload');
  await sleep(3200);

  const tabs = await evalx("Array.from(document.querySelectorAll('.m-tab')).map(e=>e.dataset.tab).join(',')");
  const start = JSON.parse(await snap());
  report.push(`\n## ${role}  起始页=${start.t} len=${start.len}  tabs=${tabs}`);

  for (const tb of (tabs || '').split(',').filter(Boolean)) {
    await evalx(`(()=>{const el=document.querySelector('.m-tab[data-tab="${tb}"]');if(el)el.click();return !!el;})()`);
    await sleep(1200);
    const s = JSON.parse(await snap());
    const acts = await evalx("Array.from(document.querySelectorAll('.m-body [data-act]')).map(e=>e.dataset.act).filter((v,i,a)=>a.indexOf(v)===i).join(',')");
    report.push(`  tab:${tb} → ${s.t} (${s.len}) 可点动作: ${acts || '无'}`);
    if (s.len < 400) report.push(`    ✗ 疑似空白页面`);
  }

  // 逐一点击首页可见动作（data-act=go/service/task/call 等）
  await evalx("document.querySelector('.m-tab')?.click()");
  await sleep(900);
  const actions = await evalx("Array.from(document.querySelectorAll('.m-body [data-act]')).map(e=>e.dataset.act+'|'+(e.dataset.to||e.dataset.svc||e.dataset.tab||e.dataset.type||'')).filter((v,i,a)=>a.indexOf(v)===i).slice(0,10).join(';')");
  for (const a of (actions || '').split(';').filter(Boolean)) {
    const [act, arg] = a.split('|');
    const beforeErr = errors.length; const beforeNet = netFail.length;
    await evalx(`(()=>{const el=document.querySelector('[data-act="${act}"]');if(!el)return false;el.click();return true;})()`);
    await sleep(1400);
    const s = JSON.parse(await snap());
    const bad = s.len < 400 || errors.length > beforeErr || netFail.length > beforeNet;
    report.push(`  ${bad ? '✗' : '✓'} ${act}:${arg} → ${s.t} (${s.len})${netFail.slice(beforeNet).join(' ') ? ' [接口失败 ' + netFail.slice(beforeNet).join(' ') + ']' : ''}`);
    await evalx("document.querySelector('.m-back')?.click()");
    await sleep(700);
  }
}

report.push(`\n未处理异常 ${errors.length} 条`);
report.push(`接口失败 ${netFail.length} 条`);
report.push('异常样例: ' + errors.slice(0, 4).join(' | '));
report.push('接口失败样例: ' + netFail.slice(0, 6).join(' | '));

const out = report.join('\n');
fs.writeFileSync('D:\\123\\role-audit.txt', out, 'utf8');
console.log(out);
ws.close(); chrome.kill();
