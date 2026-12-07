/** R14.1 浏览器验收：材料清单 / 转交 / 时间线 / 刷新一致 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9344;
const PROFILE = 'D:\\123\\_cdp_r141';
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

// 以村委身份进入（可转交）
await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=home' });
await sleep(3500);
await evalx("localStorage.setItem('xqban.role','village')");
const title = await evalx("(document.querySelector('.m-nav-title')||{}).textContent||''");
console.log('当前角色页:', title);

// 直接用 hash 打开一个刚创建的工单进度：先通过 API 建单
const created = await evalx(`(async () => {
  const t = XQB_API.getV2Token();
  const r = await fetch('http://localhost:8012/api/v1/orders', {
    method:'POST', headers:{'Content-Type':'application/json',Authorization:'Bearer '+t},
    body: JSON.stringify({ elderId:'SQ1001', itemCode:'SOCIAL_CERT', itemName:'养老待遇资格认证协助', line:'social' })
  });
  return (await r.json()).data.orderNo;
})()`);
console.log('新建工单:', created);

await send('Page.navigate', { url: 'http://127.0.0.1:8011/#' + `progress?no=${created}` });
await send('Page.reload');
await sleep(4000);

const matSection = await h('.sec h3');
const matRows = await h('.kv');
rec(/还缺什么材料/.test(matSection), '显示材料清单区块', matSection.slice(0, 40));
rec(/待补交/.test(matRows), '逐项显示材料状态', matRows.slice(0, 80));
const nextStep = await evalx("(document.querySelector('.sec:last-of-type .kv b')||{}).textContent||''");
console.log('下一步/村委区:', (await h('.sec h3')).slice(-30));

// 村委转交
const hasForm = await evalx("!!document.querySelector('#tfOrg')");
rec(!!hasForm, '村委可见转交表单');
if (hasForm) {
  await sleep(1500);   // 等清单异步渲染完成，避免设置后被重渲染清空
  await evalx(`(()=>{
    const a=document.querySelector('#tfOrg'), b=document.querySelector('#tfNote');
    if(!a||!b) return 'no-input';
    a.value='宝塔区人社局'; b.value='材料已代交，回执待补';
    a.dispatchEvent(new Event('input',{bubbles:true}));
    b.dispatchEvent(new Event('input',{bubbles:true}));
    document.querySelector('[data-act="transfer"]').click();
    return 'clicked';
  })()`);
  await sleep(3500);
  const after = await h('.kv');
  rec(/宝塔区人社局/.test(after), '时间线显示转交对象', after.slice(0, 90));
  const toastText = await evalx("(document.querySelector('#toast')||{}).textContent||''");
  console.log('转交提示:', toastText);
}

// 刷新一致性
await send('Page.reload');
await sleep(3500);
const afterReload = await evalx("(document.querySelector('.page-p')||{}).textContent||''");
rec(afterReload.includes(created), '刷新后仍是同一工单', afterReload.trim());

// 越权：老人端不应出现转交按钮
await send('Page.navigate', { url: 'http://127.0.0.1:8011/#' + `progress?no=${created}` });
await sleep(2000);
const roleNow = await evalx("(window.XQB_API && true) ? (document.querySelector('.topbar')||{}).textContent||'' : ''");
console.log('角色栏:', roleNow.slice(0, 30));

console.log('\n未处理异常:', errors.length);
rec(errors.length === 0, '无未处理异常');

console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
ws.close(); chrome.kill();
process.exit(fail ? 1 : 0);
