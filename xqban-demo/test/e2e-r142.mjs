/** R14.2 浏览器验收：上传 → 待核验 → 村委核验 → 缺失更新 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9346;
const PROFILE = 'D:\\123\\_cdp_r142';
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
const h = (sel) => evalx(`Array.from(document.querySelectorAll(${JSON.stringify(sel)})).map(e=>e.textContent.replace(/\\s+/g,' ').trim()).join(' | ')`);

let pass = 0, fail = 0;
const rec = (ok, n, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' :: ' + d : ''}`); };

await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=home' });
await sleep(3500);

// 老人：建单
const created = await evalx(`(async () => {
  const t = XQB_API.getV2Token();
  const r = await fetch('http://localhost:8012/api/v1/orders', {
    method:'POST', headers:{'Content-Type':'application/json',Authorization:'Bearer '+t},
    body: JSON.stringify({ elderId:'SQ1001', itemCode:'SOCIAL_CERT', itemName:'养老待遇资格认证协助', line:'social' })
  });
  return (await r.json()).data.orderNo;
})()`);
console.log('工单:', created);

await send('Page.navigate', { url: 'http://127.0.0.1:8011/#' + `progress?no=${created}` });
await send('Page.reload');
await sleep(4000);

rec(!!(await evalx("!!document.querySelector('#upFile')")), '老人可见上传控件');
const before = await h('.kv');
rec(/身份证待补交/.test(before) || /待补交/.test(before), '上传前材料缺失', before.slice(0, 60));

// 上传（通过 File 对象注入）
const up = await evalx(`(async () => {
  const png = atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==');
  const bytes = new Uint8Array(png.length);
  for (let i=0;i<png.length;i++) bytes[i]=png.charCodeAt(i);
  const file = new File([bytes], 'id.png', { type: 'image/png' });
  const dt = new DataTransfer(); dt.items.add(file);
  const el = document.querySelector('#upFile');
  el.files = dt.files;
  document.querySelector('[data-act="upload-material"]').click();
  return 'clicked';
})()`);
await sleep(4000);
const toastAfter = await evalx("(document.querySelector('#toast')||{}).textContent||''");
console.log('上传提示:', toastAfter, '| 触发:', up);
rec(/已上传/.test(toastAfter), '上传成功并提示待核验', toastAfter);

const afterUp = await h('.kv');
rec(/待核验/.test(afterUp), '材料显示为待核验（未核验不算补齐）', afterUp.slice(0, 80));

// 切村委核验
await evalx("localStorage.setItem('xqban.role','village')");
await send('Page.reload');
await sleep(4000);
const hasVerify = await evalx("!!document.querySelector('[data-act=\"verify-ev\"]')");
rec(!!hasVerify, '村委可见核验按钮');
if (hasVerify) {
  await evalx("document.querySelector('[data-act=\"verify-ev\"]').click()");
  await sleep(3500);
  const verifiedText = await h('.kv');
  rec(/已核验/.test(verifiedText), '核验后状态更新', verifiedText.slice(0, 80));
}

console.log('\n未处理异常:', errors.length);
rec(errors.length === 0, '无未处理异常');
console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
ws.close(); chrome.kill();
process.exit(fail ? 1 : 0);
