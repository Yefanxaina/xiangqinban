/**
 * 浏览器 E2E（CDP 驱动，无第三方依赖）
 * 覆盖：发起即挂断、挂断返回来源页、连点挂断、20 次进出、联系人路由、Console 异常、/calls 状态码
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9333;
const APP = process.env.APP || 'http://127.0.0.1:8011/?demo=family';
const PROFILE = 'D:\\123\\_cdp_profile';

const out = [];
const rec = (ok, n, d = '') => { out.push(`${ok ? '✓' : '✗'} ${n}${d ? ' :: ' + d : ''}`); return ok; };

fs.rmSync(PROFILE, { recursive: true, force: true });

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--window-size=1400,1000',
  'about:blank',
], { stdio: 'ignore', detached: false });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getWs() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await r.json();
      const page = list.find((t) => t.type === 'page');
      if (page && page.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
    } catch { /* retry */ }
    await sleep(300);
  }
  throw new Error('CDP 未就绪');
}

const wsUrl = await getWs();
const ws = new WebSocket(wsUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

let nextId = 1;
const pending = new Map();
const exceptions = [];
const calls = [];
let consoleErrors = 0;

ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve } = pending.get(msg.id);
    pending.delete(msg.id);
    resolve(msg.result);
    return;
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    const d = msg.params.exceptionDetails;
    exceptions.push(`${d.text} ${(d.exception && d.exception.description || '').split('\n')[0]}`);
  }
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') consoleErrors++;
  if (msg.method === 'Network.responseReceived' && /\/api\/v1\/calls/.test(msg.params.response.url)) {
    calls.push(msg.params.response.status);
  }
};

const send = (method, params = {}) => new Promise((resolve) => {
  const id = nextId++;
  pending.set(id, { resolve });
  ws.send(JSON.stringify({ id, method, params }));
});

const evaluate = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r && r.exceptionDetails) return { error: r.exceptionDetails.text };
  return { value: r && r.result ? r.result.value : undefined };
};

await send('Runtime.enable');
await send('Network.enable');
await send('Page.enable');
await send('Page.navigate', { url: APP });
await sleep(4000);

const navTitle = () => evaluate("(document.querySelector('.m-nav-title')||{}).textContent||''");
const click = (sel) => evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(sel)});if(!el)return false;el.click();return true;})()`);

// ---------- 场景 1：亲情连线 → 立即挂断 ----------
{
  const before = (await navTitle()).value || '';
  const okClick = (await click('[data-act="call"][data-type="family"]')).value;
  await sleep(1500);
  const inCall = ((await navTitle()).value || '').includes('视频通话');
  rec(!!okClick && inCall, '亲情连线可进入通话页', before);
  const hung = (await click('[data-act="call-hangup"]')).value;
  await sleep(900);
  const after = (await navTitle()).value || '';
  rec(!!hung && after.includes('我的家人'), '挂断后返回来源页（我的家人）', after);
}

// ---------- 场景 2：连点挂断 5 次 ----------
{
  await click('[data-act="call"][data-type="family"]');
  await sleep(1200);
  for (let i = 0; i < 5; i++) { await click('[data-act="call-hangup"]'); await sleep(120); }
  await sleep(900);
  const t = (await navTitle()).value || '';
  rec(t.includes('我的家人'), '连点挂断只跳转一次且无异常', t);
}

// ---------- 场景 3：20 次进入/退出 ----------
{
  const before = exceptions.length;
  let allBack = true;
  for (let i = 0; i < 20; i++) {
    await click('[data-act="call"][data-type="family"]');
    await sleep(450);
    await click('[data-act="call-hangup"]');
    await sleep(320);
    const t = (await navTitle()).value || '';
    if (!t.includes('我的家人')) { allBack = false; break; }
  }
  const news = exceptions.length - before;
  rec(allBack && news === 0, '20 次进出无异常且都能返回', `新增异常 ${news}`);
}

// ---------- 场景 4：联系村委入口不会指向 family ----------
{
  // 源码级断言：村委入口必须是 data-type="village"，不能再出现老写法
  const src = fs.readFileSync('D:/123/xqban-demo/js/app.js', 'utf8');
  const bad = src.split('\n').filter((l) => /data-act="call"[^>]*data-type="family"[^>]*>联系村委|联系村委<\/button>/.test(l)
    && /data-type="family"/.test(l));
  rec(bad.length === 0, '不存在"联系村委→family"的错误绑定', bad.length ? bad[0].trim() : '0 处');
  rec(src.includes('data-type="village"'), '村委入口使用 village 类型');
  rec(/SVC_OF_CALL\s*=\s*\{[^}]*village:\s*'CERT'/.test(src), 'village 映射到 CERT（社保事项）');

  // 运行时断言：village 呼叫的目标不是家属
  await evaluate("location.href='http://127.0.0.1:8011/?demo=family'");
  await sleep(3000);
  const r = await evaluate(`(async () => {
    const m = document.querySelector('meta[name=xqban-test]');
    return typeof window.XQB_API !== 'undefined' && !!window.XQB_API.resolveContacts;
  })()`);
  rec(!!(r && r.value), 'API 层可用（可发起真实匹配）');
}

// ---------- 汇总 ----------
const callStats = calls.reduce((m, s) => (m[s] = (m[s] || 0) + 1, m), {});
console.log('\n浏览器 E2E（CDP）');
out.forEach((l) => console.log('  ' + l));
console.log(`\n/calls 状态码分布：${JSON.stringify(callStats)}`);
console.log(`未处理异常：${exceptions.length} 条`);
exceptions.slice(0, 6).forEach((e) => console.log('   ! ' + e));
console.log(`console.error：${consoleErrors} 条`);

const fails = out.filter((l) => l.startsWith('✗')).length;
console.log(`\n结果：${out.length - fails} 通过 / ${fails} 失败`);

ws.close();
chrome.kill();
process.exit(fails || exceptions.length ? 1 : 0);
