/** 服务入口白屏验收：连续 20 次点击 + 进入详情返回 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9354;
const PROFILE = 'D:\\123\\_cdp_p0c';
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

let pass = 0, fail = 0;
const rec = (ok, n, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' :: ' + d : ''}`); };

await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=home' });
await sleep(4000);

// 1) 单次点击
await evalx("document.querySelector('.m-tab[data-tab=\"services\"]').click()");
await sleep(1500);
const s1 = await evalx("(()=>{const b=document.querySelector('.m-body');return JSON.stringify({t:(document.querySelector('.m-nav-title')||{}).textContent||'',n:document.querySelectorAll('.circ').length,len:b?b.innerHTML.length:0});})()");
rec(/服务大厅/.test(s1) && JSON.parse(s1).n === 10, '点击服务进入服务大厅', s1);

// 2) 连续 20 次
let allOk = true;
for (let i = 0; i < 20; i++) {
  await evalx("document.querySelector('.m-tab[data-tab=\"services\"]').click()");
  await sleep(120);
  const n = await evalx("document.querySelectorAll('.circ').length");
  if (n !== 10) { allOk = false; break; }
}
rec(allOk, '连续 20 次点击不白屏', `circles=${await evalx("document.querySelectorAll('.circ').length")}`);

// 3) 进入事项详情再返回
await evalx("document.querySelector('[data-act=\"service\"][data-svc=\"cert\"]').click()");
await sleep(2500);
const catTitle = await evalx("(document.querySelector('.page-h2')||{}).textContent||''");
rec(/社保/.test(catTitle), '进入事项目录', catTitle);
await evalx("document.querySelector('[data-act=\"catalog-item\"]')?.click()");
await sleep(2000);
const itemTitle = await evalx("(document.querySelector('.page-h2')||{}).textContent||''");
rec(itemTitle.length > 0, '进入事项详情', itemTitle);
await evalx("document.querySelector('.m-back')?.click()");
await sleep(1200);
const backTitle = await evalx("(document.querySelector('.m-nav-title')||{}).textContent||''");
const backText = await evalx("(()=>{const b=document.querySelector('.m-body');return b?b.textContent.replace(/\\s+/g,' ').trim().slice(0,40):'';})()");
rec(/事项|社保|办理/.test(backTitle + backText), '返回后页面正常', backTitle + ' / ' + backText);

// 4) 刷新
await send('Page.reload');
await sleep(3500);
const afterReload = await evalx("(()=>{const b=document.querySelector('.m-body');return JSON.stringify({t:(document.querySelector('.m-nav-title')||{}).textContent||'',len:b?b.innerHTML.length:0,text:b?b.textContent.replace(/\\s+/g,' ').trim().slice(0,90):''});})()");
rec(JSON.parse(afterReload).len > 500, '刷新后不白屏', afterReload);

// 5) 大字模式
await evalx("(()=>{const b=document.querySelector('[data-act=\"toggle-big\"]');if(b){b.click();b.click();}return true;})()");
await sleep(600);
const overflow = await evalx("(()=>{const b=document.querySelector('.m-body');return b? b.scrollWidth - b.clientWidth : -1;})()");
rec(overflow <= 1, '大字模式无横向溢出', `overflow=${overflow}`);

rec(errors.length === 0, '无未处理异常', `${errors.length} 条`);
console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
ws.close(); chrome.kill();
process.exit(fail ? 1 : 0);
