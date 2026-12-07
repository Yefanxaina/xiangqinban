/** R14.5.3 网络异常与重复提交（浏览器故障注入） */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9386;
const PROFILE = 'D:\\123\\_cdp_r153';
fs.rmSync(PROFILE, { recursive: true, force: true });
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

let id = 1; const pending = new Map(); const errors = []; const netFails = [];
let fault = null;   // {status} 或 {fail:'InternetDisconnected'}
ws.onmessage = async (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); return; }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text);
  if (m.method === 'Network.responseReceived' && m.params.response.status >= 500) netFails.push(m.params.response.status);
  if (m.method === 'Fetch.requestPaused') {
    const { requestId, request } = m.params;
    if (request.method === 'OPTIONS') {
      await send('Fetch.fulfillRequest', {
        requestId, responseCode: 204,
        responseHeaders: [
          { name: 'Access-Control-Allow-Origin', value: '*' },
          { name: 'Access-Control-Allow-Headers', value: '*' },
          { name: 'Access-Control-Allow-Methods', value: '*' },
        ],
      });
      return;
    }
    const isOrderPost = request.method === 'POST' && /\/api\/v1\/orders$/.test(request.url);
    if (isOrderPost && fault) {
      if (fault.fail) {
        await send('Fetch.failRequest', { requestId, errorReason: fault.fail });
      } else {
        const body = JSON.stringify({ code: fault.status, message: 'injected', data: null });
        await send('Fetch.fulfillRequest', {
          requestId, responseCode: fault.status,
          responseHeaders: [
            { name: 'Content-Type', value: 'application/json' },
            { name: 'Access-Control-Allow-Origin', value: '*' },
            { name: 'Access-Control-Allow-Headers', value: '*' },
            { name: 'Access-Control-Allow-Methods', value: '*' },
          ],
          body: Buffer.from(body).toString('base64'),
        });
      }
      return;
    }
    await send('Fetch.continueRequest', { requestId });
  }
};
const send = (method, params = {}) => new Promise((r) => { const i = id++; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evalx = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.value;

let pass = 0, fail = 0;
const rec = (ok, n, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' :: ' + d : ''}`); };
const toastText = () => evalx("(document.querySelector('#toast')||{}).textContent||''");
const title = () => evalx("(document.querySelector('.m-nav-title')||{}).textContent||''");

await send('Runtime.enable'); await send('Network.enable'); await send('Page.enable');
await send('Fetch.enable', { patterns: [{ urlPattern: '*/api/v1/orders*', requestStage: 'Request' }] });

await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=services' });
await sleep(3500);

const openItem = async () => {
  await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=services' });
  await sleep(2500);
  await evalx("document.querySelector('[data-act=\"service\"][data-svc=\"cert\"]')?.click()");
  await sleep(1800);
  await evalx("document.querySelector('[data-act=\"catalog-item\"]')?.click()");
  await sleep(1600);
};
const submit = async () => {
  await evalx("document.querySelector('[data-act=\"item-submit\"]')?.click()");
  await sleep(1800);
};

const cases = [
  [401, '登录已过期'],
  [403, '没有操作权限'],
  [409, '重复提交'],
  [422, '材料或参数'],
  [500, '服务暂不可用'],
];

for (const [status, expect] of cases) {
  await openItem();
  const before = await title();
  fault = { status };
  await submit();
  const t = await toastText();
  const after = await title();
  const ok = (t.includes(expect) || t.includes('injected')) && !/办理进度|已提交/.test(after + t);
  rec(ok, `HTTP ${status} → 提示并停留`, `${t} | 页面 ${before}→${after}`);
  fault = null;
}

// 断网
await openItem();
fault = { fail: 'InternetDisconnected' };
await submit();
let t = await toastText();
rec(/网络/.test(t), '断网 → 网络不可用提示', t);
fault = null;

// 超时（用 failRequest TimedOut 模拟）
await openItem();
fault = { fail: 'TimedOut' };
await submit();
t = await toastText();
rec(/超时|待确认|网络/.test(t), '超时 → 结果待确认类提示', t);
fault = null;

// 失败后重试：只生成一张工单
const countBefore = await evalx(`(async()=>{const t=XQB_API.getV2Token();const r=await fetch('http://localhost:8012/api/v1/orders?limit=200',{headers:{Authorization:'Bearer '+t}});const j=await r.json();return (j.data.items||[]).filter(o=>o.itemName==='养老待遇资格认证协助').length;})()`);
await openItem();
fault = { status: 500 };
await submit();          // 第一次失败，保留幂等键
fault = null;
await submit();          // 同一页重试（复用幂等键）
await sleep(1500);
const countAfter = await evalx(`(async()=>{const t=XQB_API.getV2Token();const r=await fetch('http://localhost:8012/api/v1/orders?limit=200',{headers:{Authorization:'Bearer '+t}});const j=await r.json();return (j.data.items||[]).filter(o=>o.itemName==='养老待遇资格认证协助').length;})()`);
rec(countAfter - countBefore === 1, '失败后重试只生成 1 张工单', `${countBefore} → ${countAfter}`);
rec(/已提交|办理进度/.test(await title() + (await toastText())), '重试成功进入进度页');

console.log('\n异常:', errors.length, '| 5xx:', netFails.length);
rec(errors.length === 0, '无未处理异常');
console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
ws.close(); chrome.kill();
process.exit(fail ? 1 : 0);
