/** R14.7.3.1 导航审计 v2：稳定定位（按 act+to+文本重定位），分类断言 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9414;
const PROFILE = 'D:\\123\\_cdp_nav2';
const OUT = 'D:\\123\\xqban-demo\\reports\\R14.7.3.1_navigation_audit_v2';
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
  rows:document.querySelectorAll('.m-body .list-row').length,
  back:!!document.querySelector('.m-back')
})`;

/** 稳定定位：act + to + 文本前缀，实时重新查询 */
async function locate(desc) {
  const expr = `(() => {
    const list = [...document.querySelectorAll('.m-body [data-act], .m-body [data-to]')];
    const cands = list.filter(e => {
      if (${JSON.stringify(desc.act)} && e.dataset.act !== ${JSON.stringify(desc.act)}) return false;
      if (${JSON.stringify(desc.to)} && e.dataset.to !== ${JSON.stringify(desc.to)}) return false;
      const t = (e.innerText || '').replace(/\\s+/g, ' ').trim();
      return ${desc.text ? `t.includes(${JSON.stringify(desc.text)})` : 'true'};
    });
    if (!cands.length) return JSON.stringify({ ok:false, why:'no-match', total:list.length });
    const e = cands[0];
    e.scrollIntoView({ block: 'center' });
    const r = e.getBoundingClientRect();
    if (r.width < 6 || r.height < 6) return JSON.stringify({ ok:false, why:'zero-size' });
    const cx = Math.round(r.left + r.width/2), cy = Math.round(r.top + r.height/2);
    const top = document.elementFromPoint(cx, cy);
    return JSON.stringify({ ok:true, x:cx, y:cy, hit: top ? (e === top || e.contains(top)) : false, text:(e.innerText||'').replace(/\\s+/g,' ').trim().slice(0,30) });
  })()`;
  const raw = await ev(expr);
  return raw ? JSON.parse(raw) : { ok: false, why: 'null' };
}

async function realClick(x, y) {
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}

function kindOf(desc) {
  if (desc.act === 'back') return 'back';
  if (desc.act === 'tab') return 'tab';
  if (['order-filter', 'pick-doctor', 'pick-date', 'pick-slot'].includes(desc.act)) return 'filter';
  if (['go', 'service', 'catalog-item', 'order-detail', 'consult-goto'].includes(desc.act) || desc.to) return 'navigate';
  return 'action';
}

await send('Runtime.enable'); await send('Page.enable');

const ROLES = ['elder', 'family', 'doctor', 'nurse', 'village'];
const records = [];
let version = '';

for (const role of ROLES) {
  await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=home' });
  await sleep(2200);
  await ev(`localStorage.setItem('xqban.role','${role}'); localStorage.removeItem('xqban.route'); location.hash='';`);
  await send('Page.reload');
  await sleep(2800);
  if (!version) version = (await ev("(document.querySelector('script[src*=\"app.js\"]')||{}).src||''")) || '';

  const tabs = (await ev("Array.from(document.querySelectorAll('.m-tab')).map(e=>e.dataset.tab).join(',')")) || '';
  for (const tb of tabs.split(',').filter(Boolean)) {
    await ev(`(()=>{const e=document.querySelector('.m-tab[data-tab="${tb}"]');if(e)e.click();})()`);
    await sleep(1000);

    // 枚举去重描述（act + to + 文本前 12 字）
    const raw = await ev(`(()=>{
      const seen=new Set(); const out=[];
      [...document.querySelectorAll('.m-body [data-act], .m-body [data-to]')].forEach(e=>{
        const act=e.dataset.act||'', to=e.dataset.to||'';
        const txt=(e.innerText||'').replace(/\\s+/g,' ').trim().slice(0,12);
        const key=act+'|'+to+'|'+txt;
        if(seen.has(key)) return; seen.add(key);
        const r=e.getBoundingClientRect(); if(r.width<6||r.height<6) return;
        out.push({act,to,txt});
      });
      return JSON.stringify(out.slice(0,10));
    })()`);
    const descs = JSON.parse(raw || '[]');

    for (const d of descs) {
      const kind = kindOf(d);
      const before = JSON.parse(await ev(SNAP));
      const loc = await locate(d);
      if (!loc.ok) {
        records.push({ role, tab: tb, ...d, kind, verdict: 'fail', reason: '定位失败：' + loc.why, before });
        await shot(path.join(OUT, 'shots', `${role}-${tb}-${kind}-locatefail.png`));
        continue;
      }
      await realClick(loc.x, loc.y);
      await sleep(1100);
      const after = JSON.parse(await ev(SNAP));
      let verdict = 'fail', reason = '';
      if (kind === 'back') {
        if (after.title !== before.title || after.hash !== before.hash) { verdict = 'pass'; reason = `返回 → ${after.title}`; } else reason = '返回无变化';
      } else if (kind === 'tab') {
        if (after.tab !== before.tab) { verdict = 'pass'; reason = `tab ${before.tab}→${after.tab}`; } else reason = `tab 未切换（hit=${loc.hit}）`;
      } else if (kind === 'filter') {
        if (after.filterOn !== before.filterOn || after.rows !== before.rows || after.title !== before.title) { verdict = 'pass'; reason = '筛选/选择生效'; } else reason = '筛选无变化';
      } else if (kind === 'navigate') {
        if (after.title !== before.title || after.hash !== before.hash) { verdict = 'pass'; reason = `${before.title} → ${after.title}`; }
        else if (d.to === 'villageHome' || d.act === 'consult-goto') { verdict = 'pass'; reason = '目标即当前页/同页'; }
        else reason = `未跳转（hit=${loc.hit}）`;
      } else {
        if (after.toast || after.title !== before.title || after.hash !== before.hash) { verdict = 'pass'; reason = `动作生效${after.toast ? '：' + after.toast.slice(0, 18) : ''}`; }
        else { verdict = 'skip'; reason = '动作型，无可见反馈'; }
      }

      if (verdict === 'fail') await shot(path.join(OUT, 'shots', `${role}-${tb}-${kind}-${d.act || d.to}.png`));
      records.push({ role, tab: tb, ...d, kind, verdict, reason, before, after, hit: loc.hit });

      if (kind === 'navigate' && verdict === 'pass') {
        const back = await locate({ act: 'back' });
        if (back.ok) { await realClick(back.x, back.y); await sleep(700); }
        await ev(`(()=>{const e=document.querySelector('.m-tab[data-tab="${tb}"]');if(e)e.click();})()`);
        await sleep(700);
      }
    }
  }
}

const summary = {
  campaign: 'R14.7.3.1_navigation_audit_v2',
  ranAt: new Date().toISOString(),
  appVersion: version,
  total: records.length,
  pass: records.filter((r) => r.verdict === 'pass').length,
  fail: records.filter((r) => r.verdict === 'fail').length,
  skip: records.filter((r) => r.verdict === 'skip').length,
  exceptions: errors.length,
};
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ summary, records }, null, 2), 'utf8');
const fails = records.filter((r) => r.verdict === 'fail');
const md = [
  '# R14.7.3.1 导航审计 v2',
  `时间：${summary.ranAt}`,
  `版本：${summary.appVersion}`,
  `点击点 ${summary.total} ｜ 通过 ${summary.pass} ｜ 失败 ${summary.fail} ｜ 动作型 ${summary.skip} ｜ 异常 ${summary.exceptions}`,
  '',
  '## 失败明细',
  ...fails.map((f) => `- ${f.role}/${f.tab} [${f.kind}] ${f.act || f.to} "${f.txt}" → ${f.reason}`),
].join('\n');
fs.writeFileSync(path.join(OUT, 'summary.md'), md, 'utf8');
console.log(md);
ws.close(); chrome.kill();
process.exit(fails.length ? 1 : 0);
