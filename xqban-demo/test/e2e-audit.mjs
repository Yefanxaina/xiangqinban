/** R14.4 浏览器验收：审计区块（村委详细 / 老人简化）+ 导出入口 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9366;
const PROFILE = 'D:\\123\\_cdp_audit2';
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
const text = () => evalx("(()=>{const b=document.querySelector('.m-body');return b?b.textContent.replace(/\\s+/g,' ').trim():'';})()");

let pass = 0, fail = 0;
const rec = (ok, n, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' :: ' + d : ''}`); };

await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=home' });
await sleep(3500);
await evalx("localStorage.setItem('xqban.role','village')");
await send('Page.reload');
await sleep(3500);

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const no = await evalx(`(async () => {
  const t = XQB_API.getV2Token(); const h = {'Content-Type':'application/json', Authorization:'Bearer '+t};
  const o = await (await fetch('http://localhost:8012/api/v1/orders', {method:'POST',headers:h,body:JSON.stringify({elderId:'SQ1001',itemCode:'SOCIAL_CERT',itemName:'养老待遇资格认证协助',line:'social'})})).json();
  const n = o.data.orderNo;
  for (const m of ['身份证','社保卡']) {
    const ev = await (await fetch('http://localhost:8012/api/v1/evidence/upload', {method:'POST',headers:h,body:JSON.stringify({orderNo:n,material:m,mime:'image/png',dataBase64:'${PNG}'})})).json();
    await fetch('http://localhost:8012/api/v1/evidence/'+ev.data.evidenceId+'/verify', {method:'POST',headers:h,body:'{}'});
  }
  const rc = await (await fetch('http://localhost:8012/api/v1/evidence/upload', {method:'POST',headers:h,body:JSON.stringify({orderNo:n,material:'回执',mime:'image/png',dataBase64:'${PNG}'})})).json();
  const r = await (await fetch('http://localhost:8012/api/v1/orders/'+n+'/receipts', {method:'POST',headers:h,body:JSON.stringify({source:'宝塔区人社局',bizNo:'BZ-UI-'+Date.now(),result:'success',evidenceId:rc.data.evidenceId})})).json();
  await fetch('http://localhost:8012/api/v1/receipts/'+r.data.receiptId+'/verify', {method:'POST',headers:h,body:JSON.stringify({note:'核对一致'})});
  return n;
})()`);
console.log('工单:', no);

await send('Page.navigate', { url: 'http://127.0.0.1:8011/#' + `progress?no=${no}` });
await send('Page.reload');
await sleep(4500);

const tv = await text();
rec(/08 办理全过程/.test(tv), '村委可见审计区块');
rec(/(分派|回执登记|已核验)/.test(tv), '村委看到详细流水', (tv.match(/(分派|回执登记)[^ ]*/) || [''])[0]);
rec(/导出审计记录/.test(tv), '村委有导出入口');

// 切老人
await evalx("localStorage.setItem('xqban.role','elder')");
await send('Page.reload');
await sleep(4000);
const te = await text();
rec(/08 办理全过程/.test(te), '老人可见审计区块');
rec(!/导出审计记录/.test(te), '老人无导出入口');
const elderLines = (te.match(/办理|核验/g) || []).length;
rec(elderLines > 0, '老人看到简化办理节点', `${elderLines} 处`);

console.log('\n异常:', errors.length);
rec(errors.length === 0, '无未处理异常');
console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
ws.close(); chrome.kill();
process.exit(fail ? 1 : 0);
