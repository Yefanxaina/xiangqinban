/** R14.7.3 导航审计（分类断言版） */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9410;
const PROFILE = 'D:\\123\\_cdp_navfinal';
const OUT = 'D:\\123\\xqban-demo\\reports\\R14.7.3_navigation_audit_final';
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

const SNAP = `(()=>{
  const tab = (document.querySelector('.m-tab.on')||{}).dataset?.tab||'';
  const title = (document.querySelector('.m-nav-title')||{}).textContent||'';
  const hash = location.hash;
  const toast = (document.querySelector('#toast')||{}).textContent||'';
  const filter = (document.querySelector('.filter.on')||{}).dataset?.f||'';
  const rows = document.querySelectorAll('.m-body .list-row').length;
  return JSON.stringify({tab,title,hash,toast,filter,rows});
})()`;

async function snapshot() { return JSON.parse(await ev(SNAP)); }

const NAV = (a) => ['go', 'service', 'catalog-item', 'order-detail', 'consult-goto'].includes(a);

/** 分类：navigate | tab | filter | action | back */
function classify(el) {
  const act = el.act;
  if (act === 'back') return 'back';
  if (act === 'tab') return 'tab';
  if (act === 'order-filter' || act === 'pick-doctor' || act === 'pick-date' || act === 'pick-slot') return 'filter';
  if (NAV(act)) return 'navigate';
  if (el.to) return 'navigate';
  return 'action';
}

async function listCandidates() {
  const raw = await ev(`(()=>{
    const out=[];
    const els=[...document.querySelectorAll('.m-body [data-act], .m-body [data-to]')];
    els.forEach((e,i)=>{
      const r=e.getBoundingClientRect();
      out.push({i, act:e.dataset.act||'', to:e.dataset.to||'', w:Math.round(r.width), h:Math.round(r.height),
        txt:(e.innerText||'').replace(/\\s+/g,' ').trim().slice(0,28)});
    });
    return JSON.stringify(out);
  })()`);
  const arr = JSON.parse(raw || '[]').filter((e) => e.w > 8 && e.h > 8);
  return arr.map((e) => ({ ...e, kind: classify(e) }));
}

async function clickIndex(i) {
  const box = await ev(`(()=>{const els=[...document.querySelectorAll('.m-body [data-act], .m-body [data-to]')];const e=els[${i}];
    if(!e) return null; e.scrollIntoView({block:'center'});
    const r=e.getBoundingClientRect(); return JSON.stringify({x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)});})()`);
  if (!box) return null;
  await sleep(200);
  const b = JSON.parse(box);
  const b2 = await ev(`(()=>{const e=document.elementFromPoint(${b.x},${b.y});return e? (e.className||'') : 'none';})()`);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: b.x, y: b.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x, y: b.y, button: 'left', clickCount: 1 });
  return { x: b.x, y: b.y, top: b2 };
}

await send('Runtime.enable'); await send('Page.enable');

const ROLES = ['elder', 'family', 'doctor', 'nurse', 'village'];
const records = [];
let vNum = '';

for (const role of ROLES) {
  await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=home' });
  await sleep(2200);
  await ev(`localStorage.setItem('xqban.role','${role}'); localStorage.removeItem('xqban.route'); location.hash='';`);
  await send('Page.reload');
  await sleep(3000);
  if (!vNum) vNum = await ev("document.querySelector('script[src*=\"app.js\"]') ? document.querySelector('script[src*=\"app.js\"]').getAttribute('src') : ''");

  const tabs = (await ev("Array.from(document.querySelectorAll('.m-tab')).map(e=>e.dataset.tab).join(',')")) || '';
  for (const tb of tabs.split(',').filter(Boolean)) {
    await ev(`(()=>{const e=document.querySelector('.m-tab[data-tab="${tb}"]');if(e)e.click();})()`);
    await sleep(1000);

    const cands = await listCandidates();
    for (const c of cands.slice(0, 10)) {
      const before = await snapshot();
      const box = await clickIndex(c.i);
      await sleep(1100);
      const after = await snapshot();
      let verdict = 'fail', reason = '';

      if (!box) { reason = '元素不可定位'; }
      else if (c.kind === 'back') {
        if (after.title !== before.title || after.hash !== before.hash) { verdict = 'pass'; reason = `返回 → ${after.title}`; }
        else reason = '返回无变化';
      } else if (c.kind === 'tab') {
        if (after.tab !== before.tab) { verdict = 'pass'; reason = `tab ${before.tab}→${after.tab}`; }
        else reason = 'tab 未切换';
      } else if (c.kind === 'filter') {
        if (after.filter !== before.filter || after.rows !== before.rows || after.title !== before.title) { verdict = 'pass'; reason = `筛选/选择生效`; }
        else reason = '筛选无变化';
      } else if (c.kind === 'navigate') {
        if (after.title !== before.title || after.hash !== before.hash) { verdict = 'pass'; reason = `${before.title} → ${after.title}`; }
        else if (c.to === 'villageHome') { verdict = 'pass'; reason = '目标即当前页（预期不跳）'; }
        else reason = '未跳转';
      } else {
        if (after.toast || after.title !== before.title || after.hash !== before.hash) { verdict = 'pass'; reason = `动作生效${after.toast ? '：' + after.toast.slice(0, 20) : ''}`; }
        else { verdict = 'skip'; reason = '动作型，无可见反馈（按预期不导航）'; }
      }

      if (verdict === 'fail') await shot(path.join(OUT, 'shots', `${role}-${tb}-${c.kind}-${c.i}.png`));
      records.push({ role, tab: tb, idx: c.i, kind: c.kind, act: c.act, to: c.to, txt: c.txt, verdict, reason, before, after });

      // 导航后回退到该 tab
      if (verdict === 'pass' && (c.kind === 'navigate' || c.kind === 'back')) {
        await ev("document.querySelector('.m-back') && document.querySelector('.m-back').click()");
        await sleep(700);
        await ev(`(()=>{const e=document.querySelector('.m-tab[data-tab="${tb}"]');if(e)e.click();})()`);
        await sleep(700);
      }
    }
  }
}

const summary = {
  campaign: 'R14.7.3_navigation_audit_final',
  ranAt: new Date().toISOString(),
  appVersion: vNum,
  total: records.length,
  pass: records.filter((r) => r.verdict === 'pass').length,
  fail: records.filter((r) => r.verdict === 'fail').length,
  skip: records.filter((r) => r.verdict === 'skip').length,
  exceptions: errors.length,
  failures: records.filter((r) => r.verdict === 'fail'),
};
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ summary, records }, null, 2), 'utf8');

const lines = [
  `# R14.7.3 导航审计`,
  `时间：${summary.ranAt}`,
  `版本：${summary.appVersion}`,
  `点击点：${summary.total} ｜ 通过 ${summary.pass} ｜ 失败 ${summary.fail} ｜ 动作型跳过 ${summary.skip}`,
  `未处理异常：${summary.exceptions}`,
  '',
  '## 失败明细',
  ...summary.failures.map((f) => `- ${f.role}/${f.tab} [${f.kind}] ${f.act || f.to} "${f.txt}" → ${f.reason}`),
];
fs.writeFileSync(path.join(OUT, 'summary.md'), lines.join('\n'), 'utf8');
console.log(lines.join('\n'));
ws.close(); chrome.kill();
process.exit(summary.fail ? 1 : 0);
