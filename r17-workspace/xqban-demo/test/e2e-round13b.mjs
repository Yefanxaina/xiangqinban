/** R13.1：六入口遍历 + 医保独立链路 + 刷新一致性 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9342;
const PROFILE = 'D:\\123\\_cdp_r131';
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
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text);
};
const send = (method, params = {}) => new Promise((r) => { const i = id++; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evalx = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.value;

let pass = 0, fail = 0;
const rec = (ok, n, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' :: ' + d : ''}`); };
const waitSel = async (sel, timeout = 8000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (await evalx(`!!document.querySelector(${JSON.stringify(sel)})`)) return true;
    await sleep(150);
  }
  return false;
};
const clickSvc = async (svc) => {
  await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=services' });
  await sleep(3000);
  return evalx(`(()=>{const b=document.querySelector('[data-act="service"][data-svc="${svc}"]');if(!b)return false;b.click();return true;})()`);
};
const h2 = () => evalx("(document.querySelector('.page-h2')||{}).textContent||''");
const rows = () => evalx("Array.from(document.querySelectorAll('[data-act=\"catalog-item\"] .lr-main b')).map(e=>e.textContent).join(' | ')");

await send('Runtime.enable'); await send('Page.enable');

// ---------- 1. 六入口遍历 ----------
const entries = [
  ['clinic', '远程问诊'],
  ['cert', '社保服务'],
  ['medical', '医保服务'],
  ['subsidy', '养老服务'],
  ['agri', '惠农服务'],
  ['industry', '产业服务'],
];
for (const [svc, expect] of entries) {
  const ok = await clickSvc(svc);
  await waitSel('[data-act="catalog-item"]', 6000);
  const title = await h2();
  const list = await rows();
  rec(!!ok && title.includes(expect.replace('服务', '')) && list.length > 0, `入口 ${svc} → ${expect}`, `${title} :: ${list || '(空)'}`);
}

// ---------- 2. 医保独立链路 ----------
await clickSvc('medical');
await waitSel('[data-act="catalog-item"]');
const medRows = await evalx("Array.from(document.querySelectorAll('[data-act=\"catalog-item\"]')).map(e=>e.dataset.code).join(',')");
console.log('医保事项:', medRows);
await evalx("(()=>{const el=document.querySelector('[data-act=\"catalog-item\"][data-code=\"MED_REIMB\"]')||document.querySelector('[data-act=\"catalog-item\"]');el.click();return true;})()");
await waitSel('[data-act="item-submit"]');
const medTitle = await h2();
await evalx("document.querySelector('[data-act=\"item-submit\"]').click()");
await sleep(3000);
const medProgress = await h2();
const pText = await evalx("(document.querySelector('.page-p')||{}).textContent||''");
const kv = await evalx("Array.from(document.querySelectorAll('.kv')).map(e=>e.textContent).join(' | ')");
rec(/医保/.test(medTitle), '医保事项详情', medTitle);
rec(pText.includes('XQB'), '医保生成真实工单', pText.trim());
rec(/赵春梅/.test(kv), '医保负责人为赵春梅', kv.split('|')[0]);

// ---------- 3. 刷新后状态一致 ----------
const no = (pText.match(/XQB\d+/) || [])[0];
await send('Page.reload');
await sleep(3500);
const afterReload = await evalx("(document.querySelector('.page-p')||{}).textContent||''");
rec(afterReload.includes(no), '刷新后仍是同一工单', afterReload.trim());

// ---------- 4. 无岗位事项（养老）进入待分派 ----------
await clickSvc('subsidy');
await waitSel('[data-act="catalog-item"]');
const civil = await evalx("(()=>{const el=document.querySelector('[data-act=\"catalog-item\"]');if(!el)return null;return el.textContent.replace(/\\s+/g,' ').trim();})()");
console.log('养老入口首项:', civil);
rec(/待分派|可办理/.test(civil || ''), '养老事项展示分派状态', civil || '(无)');

console.log('\n未处理异常:', errors.length);
errors.slice(0, 3).forEach((e) => console.log(' !', e));
rec(errors.length === 0, '无未处理异常');

console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
ws.close(); chrome.kill();
process.exit(fail ? 1 : 0);
