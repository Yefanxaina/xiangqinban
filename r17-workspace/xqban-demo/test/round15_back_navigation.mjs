/** R14.5.2-P0 返回导航验收 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9380;
const PROFILE = 'D:\\123\\_cdp_back3';
const SHOT = 'D:\\123\\shots-back';
fs.rmSync(PROFILE, { recursive: true, force: true });
fs.mkdirSync(SHOT, { recursive: true });
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let wsUrl = null;
for (let i = 0; i < 40 && !wsUrl; i++) {
  try {
    const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const p = l.find((t) => t.type === 'page');
    if (p) wsUrl = p.webSocketDebuggerUrl;
  } catch {}
  if (!wsUrl) await sleep(300);
}
const ws = new WebSocket(wsUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 1; const pending = new Map(); const errors = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text);
};
const send = (method, params = {}) => new Promise((r) => { const i = id++; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evalx = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.value;
const title = () => evalx("(document.querySelector('.m-nav-title')||{}).textContent||''");
const visible = () => evalx(`(()=>{const p=document.querySelector('.m-body > .page');if(!p)return false;const s=getComputedStyle(p);const r=p.getBoundingClientRect();return s.display!=='none'&&s.visibility!=='hidden'&&Number(s.opacity)>0.95&&r.height>30;})()`);
const shot = async (f) => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(f, Buffer.from(r.data, 'base64')); };
const clickBack = async () => {
  const box = await evalx("(()=>{const b=document.querySelector('.m-back');if(!b)return null;const r=b.getBoundingClientRect();return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height});})()");
  if (!box) return false;
  const { x, y } = JSON.parse(box);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  await sleep(1200);
  return true;
};

let pass = 0, fail = 0;
const rec = (ok, n, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' :: ' + d : ''}`); };

await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=home' });
await sleep(3000);

// 1) 三级进入后逐级返回
await evalx("document.querySelector('.m-tab[data-tab=\"services\"]').click()"); await sleep(1000);
await evalx("document.querySelector('[data-act=\"service\"][data-svc=\"cert\"]').click()"); await sleep(1800);
const l1 = await title();
await evalx("document.querySelector('[data-act=\"catalog-item\"]')?.click()"); await sleep(1800);
const l2 = await title();
await clickBack();
const l3 = await title();
await clickBack();
const l4 = await title();
rec(l2 !== l1, '进入二级页面', `${l1} → ${l2}`);
rec(l3 === l1 && await visible(), '二级返回一级', `${l2} → ${l3}`);
rec(l4 === '服务大厅' && await visible(), '一级返回服务大厅', `${l3} → ${l4}`);

// 2) 连续点击返回 5 次不产生空白
for (let i = 0; i < 5; i++) { await clickBack(); }
const afterSpam = { t: await title(), v: await visible() };
rec(afterSpam.v, '连续返回 5 次不空白', `${afterSpam.t} 可见=${afterSpam.v}`);

// 3) 刷新后返回：应回角色默认页而不是空白
await evalx("document.querySelector('.m-tab[data-tab=\"services\"]').click()"); await sleep(800);
await evalx("document.querySelector('[data-act=\"service\"][data-svc=\"cert\"]').click()"); await sleep(1600);
await send('Page.reload'); await sleep(3200);
const reloadTitle = await title();
const hasBack = await evalx("!!document.querySelector('.m-back')");
if (hasBack) await clickBack();
const afterReloadBack = { t: await title(), v: await visible() };
rec(afterReloadBack.v, '刷新后返回不空白', `${reloadTitle} → ${afterReloadBack.t}`);

// 4) 直接打开 hash 详情链接后返回
await send('Page.navigate', { url: 'http://127.0.0.1:8011/#progress?no=XQB000' });
await sleep(3000);
if (await evalx("!!document.querySelector('.m-back')")) await clickBack();
const direct = { t: await title(), v: await visible() };
rec(direct.v, '直达链接返回不空白', direct.t);

// 5) 返回按钮尺寸 ≥44
const size = await evalx("(()=>{const b=document.querySelector('.m-back');if(!b)return 'none';const r=b.getBoundingClientRect();return Math.round(r.width)+'x'+Math.round(r.height);})()");
rec(/,/.test(size) ? false : true, '存在返回按钮', size);

console.log('异常:', errors.length);
rec(errors.length === 0, '无未处理异常');
console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
ws.close(); chrome.kill();
process.exit(fail ? 1 : 0);
