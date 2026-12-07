/** R14.7.2 远程问诊浏览器闭环：老人预约 → 村医确认 → 双方一致 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9390;
const PROFILE = 'D:\\123\\_cdp_r172';
fs.rmSync(PROFILE, { recursive: true, force: true });
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let wsUrl = null;
for (let i = 0; i < 40 && !wsUrl; i++) {
  try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); const p = l.find((t) => t.type === 'page'); if (p) wsUrl = p.webSocketDebuggerUrl; } catch {}
  if (!wsUrl) await sleep(300);
}
const ws = new WebSocket(wsUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 1; const pending = new Map(); const errors = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text);
};
const send = (m, p = {}) => new Promise((r) => { const i = id++; pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p })); });
const evalx = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.value;
const text = () => evalx("(()=>{const b=document.querySelector('.m-body');return b?b.textContent.replace(/\\s+/g,' ').trim():'';})()");

let pass = 0, fail = 0;
const rec = (ok, n, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' :: ' + d : ''}`); };

await send('Runtime.enable'); await send('Page.enable');

// 老人：预约
await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=home' });
await sleep(3000);
await evalx("localStorage.setItem('xqban.role','elder')");
await send('Page.navigate', { url: 'http://127.0.0.1:8011/#consult?mode=book' });
await send('Page.reload');
await sleep(4000);
let t1 = await text();
rec(/预约卫生室医生/.test(t1), '老人端预约页可见');
rec(/李建国/.test(t1), '显示在册医生');
rec(/上午|下午/.test(t1), '显示真实时段');
rec(/余 \d+ 位|已约满/.test(t1), '显示服务端余量');

// 选择可用时段并提交
const submitted = await evalx(`(async () => {
  const slot = Array.from(document.querySelectorAll('[data-act="pick-slot"]')).find(el => !/约满/.test(el.textContent));
  if (!slot) return 'no-slot';
  slot.click();
  await new Promise(r => setTimeout(r, 400));
  document.querySelector('#czSymptom').value = '头晕两天，血压偏高';
  document.querySelector('#czPhone').value = '13800000001';
  document.querySelector('[data-act="consult-submit"]').click();
  return 'ok';
})()`);
await sleep(3500);
let t2 = await text();
rec(submitted === 'ok', '选择时段并提交', submitted);
rec(/我的预约/.test(t2) && /待确认/.test(t2), '提交后进入我的预约且为待确认', (t2.match(/CA\d+/) || [''])[0]);
const apNo = (t2.match(/CA\d+/) || [''])[0];

// 村医：确认
await evalx("localStorage.setItem('xqban.role','doctor')");
await send('Page.navigate', { url: 'http://127.0.0.1:8011/#consult?mode=work' });
await send('Page.reload');
await sleep(4000);
let t3 = await text();
rec(new RegExp(apNo).test(t3), '村医工作台出现同一笔预约', apNo);
await evalx("document.querySelector('[data-act=\"consult-confirm\"]')?.click()");
await sleep(3000);
let t4 = await text();
rec(/已确认/.test(t4), '村医确认后状态变为已确认');

// 老人刷新：状态同步
await evalx("localStorage.setItem('xqban.role','elder')");
await send('Page.navigate', { url: 'http://127.0.0.1:8011/#consult?mode=mine' });
await send('Page.reload');
await sleep(4000);
let t5 = await text();
rec(/已确认/.test(t5), '老人刷新后看到已确认');

// 村医完成
await evalx("localStorage.setItem('xqban.role','doctor')");
await send('Page.navigate', { url: 'http://127.0.0.1:8011/#consult?mode=work' });
await send('Page.reload');
await sleep(4000);
await evalx("document.querySelector('[data-act=\"consult-complete\"]')?.click()");
await sleep(3000);
let t6 = await text();
rec(/已完成/.test(t6), '村医完成后状态为已完成');

// 老人再次刷新
await evalx("localStorage.setItem('xqban.role','elder')");
await send('Page.navigate', { url: 'http://127.0.0.1:8011/#consult?mode=mine' });
await send('Page.reload');
await sleep(4000);
let t7 = await text();
rec(/已完成/.test(t7), '老人看到已完成（双方一致）');

console.log('\n异常:', errors.length);
rec(errors.length === 0, '无未处理异常');
console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
ws.close(); chrome.kill();
process.exit(fail ? 1 : 0);
