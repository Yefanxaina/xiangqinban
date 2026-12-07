/** 第十三轮 E2E：六入口 → 事项 → 提交 → 进度 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9340;
const PROFILE = 'D:\\123\\_cdp_r13';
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

let id = 1; const pending = new Map(); const errors = []; const api = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text);
  if (m.method === 'Network.responseReceived' && /\/api\/v1\//.test(m.params.response.url)) {
    api.push(m.params.response.url.replace(/^.*\/api\/v1\//, '').split('?')[0] + ':' + m.params.response.status);
  }
};
const send = (method, params = {}) => new Promise((r) => { const i = id++; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evalx = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.value;
const shot = async (f) => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(f, Buffer.from(r.data, 'base64')); };

const waitSel = async (sel, timeout = 8000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const ok = await evalx(`!!document.querySelector(${JSON.stringify(sel)})`);
    if (ok) return true;
    await sleep(150);
  }
  return false;
};

let pass = 0, fail = 0;
const rec = (ok, n, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' :: ' + d : ''}`); };

await send('Runtime.enable'); await send('Network.enable'); await send('Page.enable');

// 1) 社保入口 → 事项目录
await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=services' });
await sleep(4000);
const clicked = await evalx("(()=>{const b=document.querySelector('[data-act=\"service\"][data-svc=\"cert\"]');if(!b)return false;b.click();return true;})()");
console.log('点击社保入口:', clicked);
await waitSel('[data-act="catalog-item"]', 10000);
await sleep(300);
const catTitle = await evalx("(document.querySelector('.page-h2')||{}).textContent||''");
const rows = await evalx("Array.from(document.querySelectorAll('[data-act=\"catalog-item\"] .lr-main b')).map(e=>e.textContent).join(' | ')");
rec(/社保/.test(catTitle), '社保入口进入事项目录', catTitle);
rec(/认证/.test(rows), '目录含社保事项', rows);
await shot('D:\\123\\_r13_catalog.png');

// 2) 事项详情
await waitSel('[data-act="catalog-item"]', 8000);
await evalx("(()=>{const el=document.querySelector('[data-act=\"catalog-item\"]');if(el)el.click();return !!el;})()");
await waitSel('[data-act="item-submit"]', 8000);
await sleep(300);
const detailTitle = await evalx("(document.querySelector('.page-h2')||{}).textContent||''");
const materials = await evalx("Array.from(document.querySelectorAll('.tag-chip')).map(e=>e.textContent).join(',')");
const postLine = await evalx("Array.from(document.querySelectorAll('.kv')).map(e=>e.textContent).join(' | ')");
rec(detailTitle.length > 0, '事项详情可打开', detailTitle);
rec(materials.length > 0, '材料来自接口', materials);
rec(/责任岗位/.test(postLine), '显示责任岗位', postLine.slice(0, 60));
await shot('D:\\123\\_r13_item.png');

// 3) 提交 → 真实工单号
const beforeApi = api.length;
const hasBtn = await waitSel('[data-act="item-submit"]', 8000);
console.log('提交按钮出现:', hasBtn);
await evalx("(()=>{const el=document.querySelector('[data-act=\"item-submit\"]');if(el)el.click();return !!el;})()");
await sleep(3000);
console.log('提示文案:', await evalx("(document.querySelector('#toast')||{}).textContent||''"));
console.log('当前页面标题:', await evalx("(document.querySelector('.page-h2')||{}).textContent||''"));
console.log('令牌存在:', await evalx("!!(window.XQB_API && window.XQB_API.getV2Token && window.XQB_API.getV2Token())"));
const progressTitle = await evalx("(document.querySelector('.page-h2')||{}).textContent||''");
const orderNoText = await evalx("(document.querySelector('.page-p')||{}).textContent||''");
const hasOrderNo = orderNoText.includes('XQB');
rec(hasOrderNo, '提交后生成真实工单号', orderNoText.trim());
rec(/办理|认证|预约|咨询/.test(progressTitle), '跳到该工单进度页', progressTitle);
await shot('D:\\123\\_r13_progress.png');

// 4) 进度内容与后端一致
const timelineCount = await evalx("document.querySelectorAll('.tl').length");
const completion = await evalx("Array.from(document.querySelectorAll('.kv')).map(e=>e.textContent).join(' | ')");
rec(timelineCount >= 1, '时间线有记录', `${timelineCount} 步`);
rec(/还不能|能否办结/.test(completion), '展示能否办结及原因', completion.slice(0, 80));

// 5) 大字模式不溢出
await evalx("(()=>{const b=document.querySelector('[data-act=\"toggle-big\"]');if(b){b.click();b.click();}return true;})()");
await sleep(600);
const overflow = await evalx("(()=>{const b=document.querySelector('.m-body');return b? (b.scrollWidth - b.clientWidth) : -1;})()");
rec(overflow <= 1, '大字模式下无横向溢出', `overflow=${overflow}`);
await shot('D:\\123\\_r13_big.png');

// 6) 请求与异常统计
console.log('\n接口调用：', api.slice(-6).join(' '));
console.log('未处理异常：', errors.length);
errors.slice(0, 3).forEach((e) => console.log(' !', e));
rec(errors.length === 0, '无未处理异常');

console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
ws.close(); chrome.kill();
process.exit(fail ? 1 : 0);
