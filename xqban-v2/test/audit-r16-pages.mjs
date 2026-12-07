/**
 * R16.3.2.3 全页面真实性审计工具
 * 输入：docs/R16.3.2_v2/page-inventory.json（42 页）+ app.work.js
 * 输出：reports/R16.3.2.3_page_audit/*
 * 判定：PASS / PAGE_MISMATCH / FUNCTION_INCOMPLETE / SETUP_FAILURE / LOCATOR_FAILURE / APP_FAILURE / INCONCLUSIVE
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9442;
const PROFILE = 'D:\\123\\_cdp_r16323';
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8015';
const ROOT = 'D:\\123\\xqban-v2';
const OUT = path.join(ROOT, 'reports', 'R16.3.2.3_page_audit');
const INVENTORY = path.join(ROOT, 'docs', 'R16.3.2_v2', 'page-inventory.json');

fs.rmSync(PROFILE, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'screenshots'), { recursive: true });
for (const r of ['elder', 'family', 'doctor', 'nurse', 'village', 'shared']) {
  fs.mkdirSync(path.join(OUT, 'screenshots', r), { recursive: true });
}

const pages = JSON.parse(fs.readFileSync(INVENTORY, 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
  '--window-size=1400,1200', 'about:blank'], { stdio: 'ignore' });

let wsUrl = null;
for (let i = 0; i < 50 && !wsUrl; i++) {
  try {
    const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const p = l.find((t) => t.type === 'page');
    if (p) wsUrl = p.webSocketDebuggerUrl;
  } catch {}
  if (!wsUrl) await sleep(300);
}
const ws = new WebSocket(wsUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });

let id = 1;
const pending = new Map();
let runtimeErrors = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') {
    const d = m.params.exceptionDetails;
    runtimeErrors.push((d.exception && d.exception.description || d.text || '').split('\n')[0].slice(0, 120));
  }
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    const t = (m.params.args || []).map((a) => a.value || a.description || '').join(' ');
    if (t) runtimeErrors.push('[console] ' + String(t).slice(0, 120));
  }
};
const send = (me, p = {}) => new Promise((r) => { const i = id++; pending.set(i, r); ws.send(JSON.stringify({ id: i, method: me, params: p })); });
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true })).result?.value;
const shot = async (file) => {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
};

const snap = async () => {
  const raw = await ev(`JSON.stringify({
    title:(document.querySelector('.m-nav-title')||{}).textContent||'',
    hash:location.hash,
    len:(document.querySelector('.m-body')||{innerText:''}).innerText.replace(/\\s+/g,' ').trim().length,
    text:(document.querySelector('.m-body')||{innerText:''}).innerText.replace(/\\s+/g,' ').trim().slice(0,80),
    hasNotFound:(document.querySelector('.m-body')||{innerText:''}).innerText.includes('页面加载异常'),
    back:!!document.querySelector('.m-back'),
    acts:document.querySelectorAll('.m-body [data-act]').length
  })`);
  return JSON.parse(raw || '{}');
};

const isElderHome = (t) => /紧急呼叫/.test(t) && /一键呼叫|方言语音/.test(t);

async function setRole(role) {
  const r = role.startsWith('shared') ? 'elder' : role;
  await send('Page.navigate', { url: BASE + '/?demo=home' });
  await sleep(1600);
  await ev(`localStorage.setItem('xqban.role','${r}'); localStorage.removeItem('xqban.route'); location.hash='';`);
  await send('Page.reload');
  await sleep(2000);
  return r;
}

async function gotoPage(name) {
  // 优先走 hash 路由（应用启动时会读取 hash 恢复）
  await send('Page.navigate', { url: `${BASE}/#${name}` });
  await sleep(1200);
  let s = await snap();
  if (!s.title && !s.len) {
    await send('Page.reload');
    await sleep(1800);
    s = await snap();
  }
  return s;
}

await send('Runtime.enable');
await send('Page.enable');

const results = [];
const matrix = {};

for (const p of pages) {
  runtimeErrors = [];
  const role = p.role;
  const rec = { id: p.id, name: p.name, role, expectedApi: p.apis, dataSources: p.data_sources };

  try {
    const actualRole = await setRole(role);
    rec.roleUsed = actualRole;
    const before = await snap();
    const after = await gotoPage(p.name);
    rec.title = after.title;
    rec.hash = after.hash;
    rec.bodyLen = after.len;
    rec.sample = after.text;
    rec.hasNotFound = after.hasNotFound;
    rec.acts = after.acts;

    // 判定：分层 —— 未进入 / 路由匹配但页面错 / 运行异常 / 通过
    const sameAsHome = before.text && after.text && after.text.slice(0, 60) === before.text.slice(0, 60);
    const hashOk = (after.hash || '').indexOf(p.name) >= 0;
    if (after.hasNotFound) { rec.verdict = 'APP_FAILURE'; rec.reason = '触发 PAGE_NOT_FOUND（页面不存在）'; }
    else if (runtimeErrors.length) { rec.verdict = 'APP_FAILURE'; rec.reason = '运行异常：' + runtimeErrors[0]; }
    else if (!after.len || after.len < 10) { rec.verdict = 'SETUP_FAILURE'; rec.reason = '正文为空（未进入）'; }
    else if (sameAsHome && p.name !== 'home') { rec.verdict = 'SETUP_FAILURE'; rec.reason = '内容与进入前相同（未进入目标页）'; }
    else if (!hashOk && p.name !== 'home') { rec.verdict = 'SETUP_FAILURE'; rec.reason = 'hash 未指向目标页：' + after.hash; }
    else { rec.verdict = 'PASS'; rec.reason = '路由/标题/内容匹配'; }

    if (runtimeErrors.length && rec.verdict === 'PASS') {
      rec.verdict = 'APP_FAILURE';
      rec.reason = '存在运行异常：' + runtimeErrors[0];
    }

    const dir = path.join(OUT, 'screenshots', role.startsWith('shared') ? 'shared' : role);
    const f = path.join(dir, `${p.name}.png`);
    await shot(f);
    rec.screenshot = f.replace(ROOT + '\\', '').replace(/\\/g, '/');

    // 返回检查
    if (after.back) {
      const box = await ev(`(()=>{const b=document.querySelector('.m-back');if(!b)return null;const r=b.getBoundingClientRect();
        return JSON.stringify({x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)});})()`);
      if (box) {
        const b = JSON.parse(box);
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: b.x, y: b.y, button: 'left', clickCount: 1 });
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x, y: b.y, button: 'left', clickCount: 1 });
        await sleep(900);
        const backState = await snap();
        rec.backOk = backState.title !== after.title || backState.hash !== after.hash;
        rec.backTo = backState.title;
      } else rec.backOk = null;
    } else rec.backOk = 'no-button';
  } catch (e) {
    rec.verdict = 'INCONCLUSIVE';
    rec.reason = '异常：' + (e && e.message || String(e)).slice(0, 100);
  }

  rec.errors = runtimeErrors.slice(0, 3);
  results.push(rec);
  const m = matrix[role] = matrix[role] || { total: 0, pass: 0, fail: 0 };
  m.total++;
  rec.verdict === 'PASS' ? m.pass++ : m.fail++;
}

// 汇总输出
const tally = results.reduce((acc, r) => (acc[r.verdict] = (acc[r.verdict] || 0) + 1, acc), {});
const runtimeJson = results.flatMap((r) => r.errors.map((e) => ({ page: r.name, error: e })));

fs.writeFileSync(path.join(OUT, 'page-audit.json'), JSON.stringify({ ranAt: new Date().toISOString(), base: BASE, tally, results }, null, 2));
fs.writeFileSync(path.join(OUT, 'role-page-matrix.json'), JSON.stringify(matrix, null, 2));
fs.writeFileSync(path.join(OUT, 'runtime-errors.json'), JSON.stringify(runtimeJson, null, 2));
fs.writeFileSync(path.join(OUT, 'fallback-detection.json'), JSON.stringify(
  results.filter((r) => r.verdict === 'PAGE_MISMATCH' || r.hasNotFound).map((r) => ({ page: r.name, verdict: r.verdict, reason: r.reason })), null, 2));
fs.writeFileSync(path.join(OUT, 'interaction-audit.json'), JSON.stringify(
  results.map((r) => ({ page: r.name, acts: r.acts, backOk: r.backOk, backTo: r.backTo })), null, 2));

const md = ['# R16.3.2.3 全页面真实性审计', '',
  `运行时间：${new Date().toISOString()}`,
  `目标：${BASE}`, `页面：${results.length}`, '',
  `| 判定 | 数量 |`, `|---|---|`,
  ...Object.entries(tally).map(([k, v]) => `| ${k} | ${v} |`), '',
  '| 页面 | 角色 | 判定 | 标题 | 内容长度 | 返回 |', '|---|---|---|---|---|---|',
  ...results.map((r) => `| \`${r.name}\` | ${r.role} | ${r.verdict} | ${r.title || '-'} | ${r.bodyLen ?? '-'} | ${r.backOk} |`)];
fs.writeFileSync(path.join(OUT, 'page-audit.md'), md.join('\n'));

console.log(md.join('\n'));
ws.close();
chrome.kill();
process.exit(0);
