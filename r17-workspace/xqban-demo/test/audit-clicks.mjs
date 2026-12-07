/** 全符号逐一点击审计：真实鼠标事件（坐标命中），逐按钮记录 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9404;
const PROFILE = 'D:\\123\\_cdp_all';
fs.rmSync(PROFILE, { recursive: true, force: true });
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
  if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.text || '').slice(0, 60));
};
const send = (me, p = {}) => new Promise((r) => { const i = id++; pending.set(i, r); ws.send(JSON.stringify({ id: i, method: me, params: p })); });
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true })).result?.value;

const state = () => ev("JSON.stringify({t:(document.querySelector('.m-nav-title')||{}).textContent||'', h:location.hash, vis:!!document.querySelector('.m-body > .page')})");
const clickAt = async (x, y) => {
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
};
// 找到元素中心并真实点击；返回 {hit, changed}
async function tap(sel, idx = 0) {
  await ev(`(()=>{const els=[...document.querySelectorAll('${sel}')].filter(e=>{const r=e.getBoundingClientRect();return r.width>4&&r.height>4;});
    const e=els[${idx}]; if(e && e.scrollIntoView) e.scrollIntoView({block:'center'});})()`);
  await sleep(250);
  const box = await ev(`(()=>{const els=[...document.querySelectorAll('${sel}')].filter(e=>{const r=e.getBoundingClientRect();return r.width>4&&r.height>4;});
    const e=els[${idx}]; if(!e) return null; const r=e.getBoundingClientRect();
    const cx=r.left+r.width/2, cy=r.top+r.height/2;
    const top=document.elementFromPoint(cx,cy);
    return JSON.stringify({x:Math.round(cx),y:Math.round(cy),hit: top? (e===top||e.contains(top)) : false, cls:(e.className||'').toString().slice(0,20)});})()`);
  if (!box) return { ok: false, why: 'not-found' };
  const b = JSON.parse(box);
  const before = JSON.parse(await state());
  const tabBefore = await ev("(document.querySelector('.m-tab.on')||{}).dataset?.tab||''");
  await clickAt(b.x, b.y);
  await sleep(1200);
  const after = JSON.parse(await state());
  const tabAfter = await ev("(document.querySelector('.m-tab.on')||{}).dataset?.tab||''");
  return { ok: before.t !== after.t || before.h !== after.h || tabBefore !== tabAfter, before, after, hit: b.hit, tab: tabBefore + '→' + tabAfter, x: b.x, y: b.y };
}

await send('Runtime.enable'); await send('Page.enable');

const ROLES = ['elder', 'family', 'doctor', 'nurse', 'village'];
const lines = [];
let total = 0, working = 0;
const failures = [];

for (const role of ROLES) {
  await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=home' });
  await sleep(2500);
  await ev(`localStorage.setItem('xqban.role','${role}'); localStorage.removeItem('xqban.route'); location.hash='';`);
  await send('Page.reload');
  await sleep(3000);
  lines.push(`\n## ${role}`);

  const tabs = (await ev("Array.from(document.querySelectorAll('.m-tab')).map(e=>e.dataset.tab).join(',')")) || '';
  for (const tb of tabs.split(',').filter(Boolean)) {
    // 切到该 tab
    await ev(`(()=>{const e=document.querySelector('.m-tab[data-tab="${tb}"]');if(e)e.click();})()`);
    await sleep(1200);
    const title = JSON.parse(await state()).t;

    // 枚举本页可点元素（排除 tab 自身）
    const sels = [
      ['circ', '.circ'],
      ['list-row', '.m-body .list-row'],
      ['data-to', '.m-body [data-to]'],
      ['data-act', '.m-body [data-act]'],
      ['btn', '.m-body .btn'],
    ];
    for (const [label, sel] of sels) {
      const n = await ev(`document.querySelectorAll('${sel}').length`);
      const NAV_ACTS = ['go', 'service', 'catalog-item', 'order-detail', 'tab'];
      for (let i = 0; i < Math.min(Number(n) || 0, 8); i++) {
        total++;
        const kind = await ev(`(()=>{const els=[...document.querySelectorAll('${sel}')].filter(e=>{const r=e.getBoundingClientRect();return r.width>4&&r.height>4;});
          const e=els[${i}]; if(!e) return 'none';
          if (e.dataset.act && !${JSON.stringify(NAV_ACTS)}.includes(e.dataset.act)) return 'action';
          if (e.classList.contains('circ') || e.dataset.to || e.closest('[data-to]')) return 'nav';
          return e.dataset.act ? 'nav' : (sel.includes('list-row') ? 'nav' : 'action');})()`);
        const r = await tap(sel, 0);
        if (!r.ok && kind === 'action') { lines.push(`  - ${sel}[${i}] 动作型控件（筛选/开关等），不要求跳转`); continue; }
        if (!r.ok) {
          failures.push(`${role}/${title} ${label}[${i}] 无跳转 (hit=${r.hit})`);
          lines.push(`  ✗ ${label}[${i}] 无跳转  hit=${r.hit} ${r.why || ''}`);
          continue;
        }
        working++;
        lines.push(`  ✓ ${label}[${i}] ${r.before.t} → ${r.after.t}`);
        // 检查返回
        const backSel = '.m-back';
        const hasBack = await ev(`!!document.querySelector('${backSel}')`);
        if (hasBack) {
          total++;
          const rb = await tap(backSel);
          if (rb.ok) { working++; lines.push(`    ✓ 返回 → ${rb.after.t}`); }
          else { failures.push(`${role}/${title} 返回无效`); lines.push(`    ✗ 返回无效（仍在 ${rb.after.t}）`); }
        }
        // 回到该 tab 继续
        await ev(`(()=>{const e=document.querySelector('.m-tab[data-tab="${tb}"]');if(e)e.click();})()`);
        await sleep(700);
      }
    }
  }
}

const out = [`共检查 ${total} 个点击点，成功 ${working}，失败 ${failures.length}`, ...lines, '', '失败清单:', ...failures.map((f) => ' - ' + f)].join('\n');
fs.writeFileSync('D:\\123\\click-audit.txt', out, 'utf8');
console.log(out.slice(0, 4000));
console.log('\n--- 写入 D:\\123\\click-audit.txt ---');
ws.close(); chrome.kill();
