/** R14.5.1 五角色可见性 + 交互 + 稳定性审计（v2） */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9374;
const PROFILE = 'D:\\123\\_cdp_v2';
const SHOT_DIR = 'D:\\123\\shots-v2';
fs.rmSync(PROFILE, { recursive: true, force: true });
fs.mkdirSync(SHOT_DIR, { recursive: true });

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

let id = 1; const pending = new Map(); const errors = []; let netFail = [];
let curNet = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') {
    const d = m.params.exceptionDetails;
    errors.push((d.exception && d.exception.description || d.text || '').split('\n')[0]);
  }
  if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
    curNet.push(m.params.response.status + ' ' + m.params.response.url.replace(/^.*\/api\/v1\//, ''));
  }
};
const send = (method, params = {}) => new Promise((r) => { const i = id++; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evalx = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.value;
const shot = async (f) => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(f, Buffer.from(r.data, 'base64')); };

// 可见性判定：页面自身 + 祖先链
const VIS = `(() => {
  const page = document.querySelector('.m-body > .page') || document.querySelector('.m-body > *');
  if (!page) return JSON.stringify({ ok:false, why:'no-page' });
  let el = page; const chain = [];
  while (el && el !== document.documentElement) {
    const s = getComputedStyle(el);
    chain.push({ tag: el.className || el.tagName, op: s.opacity, vis: s.visibility, disp: s.display });
    if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) <= 0.05) {
      return JSON.stringify({ ok:false, why:'hidden-in-chain', at: el.className || el.tagName, chain });
    }
    el = el.parentElement;
  }
  const r = page.getBoundingClientRect();
  const ok = Number(getComputedStyle(page).opacity) > 0.95 && r.width > 0 && r.height > 30 && page.innerText.trim().length > 0;
  return JSON.stringify({ ok, w: Math.round(r.width), h: Math.round(r.height), len: page.innerText.trim().length,
    op: getComputedStyle(page).opacity });
})()`;

const snap = async () => {
  await sleep(1100);
  const vis = JSON.parse(await evalx(VIS));
  const title = await evalx("(document.querySelector('.m-nav-title')||{}).textContent||''");
  return { vis, title };
};

await send('Runtime.enable'); await send('Network.enable'); await send('Page.enable');

const roles = [
  ['elder', ['home', 'services', 'orders', 'me']],
  ['family', ['familyHome', 'familyOrders', 'familyMe']],
  ['doctor', ['staffHome', 'staffTasks', 'staffMe']],
  ['nurse', ['staffHome', 'staffTasks', 'staffMe']],
  ['village', ['villageHome', 'villageOrders', 'staffMe']],
];

const lines = [];
const stats = { total: 0, visible: 0, interactive: 0, netOk: 0, shots: 0 };
let unstable = 0;

for (const [role, tabs] of roles) {
  await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=home' });
  await sleep(2200);
  await evalx(`localStorage.setItem('xqban.role','${role}'); localStorage.removeItem('xqban.route'); location.hash='';`);
  await send('Page.reload');
  await sleep(3200);
  lines.push(`\n## ${role}`);

  for (const tb of tabs) {
    curNet = [];
    const errBefore = errors.length;
    const clicked = await evalx(`(()=>{const el=document.querySelector('.m-tab[data-tab="${tb}"]');if(!el)return false;el.click();return true;})()`);
    const s = await snap();
    const bad = !clicked || !s.vis.ok || errors.length > errBefore || curNet.length > 0;
    stats.total++;
    if (s.vis.ok) stats.visible++;
    if (clicked && s.vis.ok && curNet.length === 0) stats.interactive++;
    if (curNet.length === 0) stats.netOk++;
    lines.push(`  ${bad ? '✗' : '✓'} tab:${tb} 可见=${s.vis.ok} 标题=${s.title} 尺寸=${s.vis.w}x${s.vis.h} 文字=${s.vis.len} 接口失败=${curNet.length}`);
    if (bad) {
      const f = `${SHOT_DIR}\\${role}-${tb}.png`;
      await shot(f); stats.shots++;
      lines.push(`     截图: ${f}  ${s.vis.why ? '原因:' + s.vis.why : ''} ${curNet.join(' ')}`);
    }

    // 页面内可见按钮（最多 4 个）逐个点击验证
    const acts = await evalx("Array.from(document.querySelectorAll('.m-body [data-act]')).map(e=>e.dataset.act).filter((v,i,a)=>a.indexOf(v)===i).slice(0,4).join(',')");
    for (const act of (acts || '').split(',').filter(Boolean)) {
      curNet = [];
      const eb = errors.length;
      await evalx(`(()=>{const el=document.querySelector('[data-act="${act}"]');if(el)el.click();return true;})()`);
      const s2 = await snap();
      const bad2 = !s2.vis.ok || errors.length > eb || curNet.length > 0;
      stats.total++;
      if (s2.vis.ok) stats.visible++;
      if (s2.vis.ok && curNet.length === 0) stats.interactive++;
      if (curNet.length === 0) stats.netOk++;
      lines.push(`    ${bad2 ? '✗' : '✓'} ${act} → ${s2.title} 可见=${s2.vis.ok} 文字=${s2.vis.len} 接口失败=${curNet.length}`);
      if (bad2) {
        const f = `${SHOT_DIR}\\${role}-${tb}-${act}.png`;
        await shot(f); stats.shots++;
        lines.push(`       截图: ${f} ${s2.vis.why ? '原因:' + s2.vis.why : ''} ${curNet.join(' ')}`);
      }
      await evalx("document.querySelector('.m-back')?.click()");
      await sleep(500);
    }
  }

  // 稳定性：20 次快速切换
  const eb = errors.length;
  for (let i = 0; i < 20; i++) {
    const tb = tabs[i % tabs.length];
    await evalx(`(()=>{const el=document.querySelector('.m-tab[data-tab="${tb}"]');if(el)el.click();return true;})()`);
    await sleep(90);
  }
  const s = await snap();
  if (!s.vis.ok || errors.length > eb) unstable++;
  lines.push(`  稳定性: 20 次切换后 可见=${s.vis.ok} 新增异常=${errors.length - eb}`);

  // 刷新恢复
  await send('Page.reload');
  await sleep(2800);
  const s3 = await snap();
  lines.push(`  刷新后: 可见=${s3.vis.ok} 标题=${s3.title}`);
  if (!s3.vis.ok) {
    await shot(`${SHOT_DIR}\\${role}-after-reload.png`); stats.shots++;
  }
}

lines.push(`\n== 汇总 ==`);
lines.push(`页面/动作检查点: ${stats.total}`);
lines.push(`可见率: ${(stats.visible / stats.total * 100).toFixed(1)}% (${stats.visible}/${stats.total})`);
lines.push(`交互通过: ${stats.interactive}/${stats.total}`);
lines.push(`接口无失败: ${stats.netOk}/${stats.total}`);
lines.push(`未处理异常: ${errors.length}`);
lines.push(`不稳定角色数: ${unstable}`);
lines.push(`失败截图: ${stats.shots} 张，目录 ${SHOT_DIR}`);
if (errors.length) lines.push('异常样例: ' + errors.slice(0, 5).join(' | '));

const out = lines.join('\n');
fs.writeFileSync('D:\\123\\role-audit-v2.txt', out, 'utf8');
console.log(out);
ws.close(); chrome.kill();
process.exit(errors.length || unstable ? 1 : 0);
