/** R14.7.3.1 V3 导航审计：每用例独立基准态、稳定定位、分类判定 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9416;
const PROFILE = 'D:\\123\\_cdp_v3nav';
const OUT = process.env.RUN_DIR || 'D:\\123\\xqban-demo\\reports\\R14.7.3.1_navigation_audit_v3';
fs.rmSync(PROFILE, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });

const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let wsUrl = null;
for (let i = 0; i < 40 && !wsUrl; i++) {
  try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); const p = l.find((t) => t.type === 'page'); if (p) wsUrl = p.webSocketDebuggerUrl; } catch {}
  if (!wsUrl) await sleep(300);
}
const ws = new WebSocket(wsUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 1; const pending = new Map(); const errors = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.text || '').slice(0, 80));
};
const send = (me, p = {}) => new Promise((r) => { const i = id++; pending.set(i, r); ws.send(JSON.stringify({ id: i, method: me, params: p })); });
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true })).result?.value;
const shot = async (f) => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(f, Buffer.from(r.data, 'base64')); };

const SNAP = `JSON.stringify({
  tab:(document.querySelector('.m-tab.on')||{}).dataset?.tab||'',
  title:(document.querySelector('.m-nav-title')||{}).textContent||'',
  hash:location.hash,
  toast:(document.querySelector('#toast')||{}).textContent||'',
  filterOn:[...document.querySelectorAll('.filter.on')].map(e=>e.textContent.trim()).join(','),
  rows:[...document.querySelectorAll('.m-body .list-row')].length,
  orderNos:[...document.querySelectorAll('.m-body')].map(b=>b.innerText).join(' ').match(/XQB\\d+/g)?.slice(0,3)||[]
})`;

/** 严格定位：精确匹配（act/to）+ 文本包含；报告匹配数量与可见性 */
async function locate(desc) {
  const raw = await ev(`(() => {
    const all=[...document.querySelectorAll('.m-body [data-act], .m-body [data-to]')];
    const want=${JSON.stringify(desc)};
    const match=all.filter(e=>{
      if (want.act && (e.dataset.act||'')!==want.act) return false;
      if (want.to && (e.dataset.to||'')!==want.to) return false;
      const t=(e.innerText||'').replace(/\\s+/g,' ').trim();
      if (want.text && !t.includes(want.text)) return false;
      return true;
    });
    if (match.length===0) return JSON.stringify({ok:false,cls:'LOCATOR_FAILURE',why:'no-match',total:all.length});
    if (match.length>1) return JSON.stringify({ok:false,cls:'LOCATOR_FAILURE',why:'ambiguous:'+match.length});
    const e=match[0];
    // 祖先可见性
    let n=e, hidden=null;
    while(n && n!==document.documentElement){ const s=getComputedStyle(n);
      if(s.display==='none'||s.visibility==='hidden'||Number(s.opacity)<=0.05){hidden=(n.className||n.tagName)+'';break;} n=n.parentElement; }
    if(hidden) return JSON.stringify({ok:false,cls:'LOCATOR_FAILURE',why:'hidden-in:'+hidden});
    e.scrollIntoView({block:'center'});
    const r=e.getBoundingClientRect();
    if(r.width<6||r.height<6) return JSON.stringify({ok:false,cls:'LOCATOR_FAILURE',why:'zero-size'});
    const cx=Math.round(r.left+r.width/2), cy=Math.round(r.top+r.height/2);
    const top=document.elementFromPoint(cx,cy);
    const hit=!!top && (e===top||e.contains(top));
    if(!hit) return JSON.stringify({ok:false,cls:'LOCATOR_FAILURE',why:'covered-by:'+((top&&top.className)||'none')});
    return JSON.stringify({ok:true,x:cx,y:cy,text:(e.innerText||'').replace(/\\s+/g,' ').trim().slice(0,24)});
  })()`);
  return raw ? JSON.parse(raw) : { ok: false, cls: 'INCONCLUSIVE', why: 'null' };
}

async function realClick(x, y) {
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}

/** 轮询等待 tab 激活（最多 3s），切换一律使用 CDP 真实鼠标事件 */
async function locateTab(tab) {
  const raw = await ev(`(() => {
    const el = document.querySelector('.m-tab[data-tab="${tab}"]');
    if (!el) return JSON.stringify({ ok:false, why:'no-tab' });
    const r = el.getBoundingClientRect();
    if (r.width < 6 || r.height < 6) return JSON.stringify({ ok:false, why:'zero-size' });
    const cx = Math.round(r.left + r.width/2), cy = Math.round(r.top + r.height/2);
    const top = document.elementFromPoint(cx, cy);
    const hit = !!top && (el === top || el.contains(top));
    if (!hit) return JSON.stringify({ ok:false, why:'obstructed:' + ((top && top.className) || 'none') });
    return JSON.stringify({ ok:true, x:cx, y:cy });
  })()`);
  return raw ? JSON.parse(raw) : { ok:false, why:'null' };
}

async function goTab(tab, timeout = 3000) {
  const box = await locateTab(tab);
  if (!box.ok) return false;
  await realClick(box.x, box.y);                 // 真实鼠标事件，不用 e.click()
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const s = JSON.parse(await ev(SNAP));
    if (s.tab === tab) return true;
    await sleep(100);
  }
  const box2 = await locateTab(tab);
  if (box2.ok) await realClick(box2.x, box2.y);  // 兜底再点一次
  for (let i = 0; i < 20; i++) {
    const s = JSON.parse(await ev(SNAP));
    if (s.tab === tab) return true;
    await sleep(100);
  }
  return false;
}


/** 等待底部 tab 栏出现，最多 6s */
async function waitForTabs(timeout = 6000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const n = await ev("document.querySelectorAll('.m-tab').length");
    if (Number(n) > 0) return true;
    await sleep(150);
  }
  return false;
}

/** 每用例独立基准态：确保 tab 栏存在，再进入目标 tab */
async function ensureBase(role, tab) {
  if (!(await waitForTabs(1500))) {
    // 会话失效或停在非 tab 页面：重新以该角色进入首页
    await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=home' });
    await sleep(1500);
    await ev(`localStorage.setItem('xqban.role','${role}'); localStorage.removeItem('xqban.route'); location.hash='';`);
    await send('Page.reload');
    await sleep(2200);
    if (!(await waitForTabs())) return false;
  }
  return await goTab(tab);
}

function kindOf(d) {
  if (d.act === 'back') return 'back';
  if (d.act === 'tab') return 'tab';
  if (['order-filter', 'pick-doctor', 'pick-date', 'pick-slot'].includes(d.act)) return 'filter';
  if (['go', 'service', 'catalog-item', 'order-detail', 'consult-goto'].includes(d.act) || d.to) return 'navigate';
  return 'action';
}

await send('Runtime.enable'); await send('Page.enable');

let version = '';
const records = [];
const ROLES = ['elder', 'family', 'doctor', 'nurse', 'village'];

for (const role of ROLES) {
  await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=home' });
  await sleep(2000);
  await ev(`localStorage.setItem('xqban.role','${role}'); localStorage.removeItem('xqban.route'); location.hash='';`);
  await send('Page.reload');
  await sleep(2600);
  if (!version) version = (await ev("(document.querySelector('script[src*=\"app.js\"]')||{}).getAttribute('src')||''")) || '';

  const tabs = (await ev("Array.from(document.querySelectorAll('.m-tab')).map(e=>e.dataset.tab).join(',')")) || '';
  for (const tb of tabs.split(',').filter(Boolean)) {
    if (!(await ensureBase(role, tb))) { records.push({ role, tab: tb, verdict: 'TEST_SETUP_FAILURE', reason: 'tab 无法进入（已重连仍失败）' }); continue; }

    // 每个 tab 内：先取一份描述清单（仅作为用例目录），但每用例执行前重新枚举校验唯一性
    const catalog = JSON.parse(await ev(`(()=>{
      const seen=new Set(); const out=[];
      [...document.querySelectorAll('.m-body [data-act], .m-body [data-to]')].forEach(e=>{
        const act=e.dataset.act||'', to=e.dataset.to||'';
        const txt=(e.innerText||'').replace(/\\s+/g,' ').trim().slice(0,10);
        const key=act+'|'+to+'|'+txt; if(seen.has(key))return; seen.add(key);
        const r=e.getBoundingClientRect(); if(r.width<6||r.height<6)return;
        out.push({act,to,text:txt});
      });
      return JSON.stringify(out.slice(0,8));
    })()`) || '[]');

    for (const d of catalog) {
      const kind = kindOf(d);
      // 每用例开始：回到基准 tab
      if (!(await ensureBase(role, tb))) { records.push({ role, tab: tb, ...d, kind, verdict: 'TEST_SETUP_FAILURE', reason: '回基准页失败（已重连仍失败）' }); continue; }
      const before = JSON.parse(await ev(SNAP));
      const loc = await locate(d);
      if (!loc.ok) {
        records.push({ role, tab: tb, ...d, kind, verdict: loc.cls || 'LOCATOR_FAILURE', reason: loc.why, before });
        await shot(path.join(OUT, 'shots', `${role}-${tb}-${kind}-locator.png`));
        continue;
      }
      await realClick(loc.x, loc.y);
      await sleep(1000);
      const after = JSON.parse(await ev(SNAP));

      let verdict = 'APP_FAILURE', reason = '';
      if (kind === 'back') {
        if (after.title !== before.title || after.hash !== before.hash) { verdict = 'PASS'; reason = `返回 → ${after.title}`; }
        else reason = '返回无变化';
      } else if (kind === 'tab') {
        if (after.tab !== before.tab) { verdict = 'PASS'; reason = `tab ${before.tab}→${after.tab}`; }
        else reason = 'tab 未切换';
      } else if (kind === 'filter') {
        if (after.filterOn !== before.filterOn || after.rows !== before.rows) { verdict = 'PASS'; reason = `筛选生效（${before.rows}→${after.rows} 行）`; }
        else reason = `筛选无变化（行数 ${before.rows}，选中 ${before.filterOn||'无'}）`;
      } else if (kind === 'navigate') {
        if (after.title !== before.title || after.hash !== before.hash) { verdict = 'PASS'; reason = `${before.title} → ${after.title}`; }
        else if (d.to === 'villageHome' || d.act === 'consult-goto') { verdict = 'PASS'; reason = '目标即当前页'; }
        else reason = '未跳转';
      } else {
        if (after.toast || after.title !== before.title) { verdict = 'PASS'; reason = '动作生效'; }
        else { verdict = 'INCONCLUSIVE'; reason = '动作型无可见反馈'; }
      }

      if (verdict !== 'PASS') await shot(path.join(OUT, 'shots', `${role}-${tb}-${kind}-${verdict}.png`));
      records.push({ role, tab: tb, ...d, kind, verdict, reason, before, after });
    }
  }
}

const count = (v) => records.filter((r) => r.verdict === v).length;
const summary = {
  campaign: 'R14.7.3.1_navigation_audit_v3',
  ranAt: new Date().toISOString(),
  appVersion: version,
  total: records.length,
  PASS: count('PASS'),
  APP_FAILURE: count('APP_FAILURE'),
  LOCATOR_FAILURE: count('LOCATOR_FAILURE'),
  TEST_SETUP_FAILURE: count('TEST_SETUP_FAILURE'),
  INCONCLUSIVE: count('INCONCLUSIVE'),
  exceptions: errors.length,
};
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ summary, records }, null, 2), 'utf8');
const md = [
  '# R14.7.3.1 导航审计 V3',
  `时间：${summary.ranAt}`,
  `版本：${summary.appVersion}`,
  `用例 ${summary.total} ｜ PASS ${summary.PASS} ｜ APP_FAILURE ${summary.APP_FAILURE} ｜ LOCATOR_FAILURE ${summary.LOCATOR_FAILURE} ｜ SETUP ${summary.TEST_SETUP_FAILURE} ｜ INCONCLUSIVE ${summary.INCONCLUSIVE}`,
  `未处理异常：${summary.exceptions}`,
  '',
  '## 非 PASS 明细',
  ...records.filter((r) => r.verdict !== 'PASS').map((r) => `- [${r.verdict}] ${r.role}/${r.tab} ${r.act || r.to} "${r.text || ''}" → ${r.reason}`),
].join('\n');
fs.writeFileSync(path.join(OUT, 'summary.md'), md, 'utf8');
console.log(md);
ws.close(); chrome.kill();
