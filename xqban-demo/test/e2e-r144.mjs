/** R14.4 发票据链路：村委登记回执 → 核验 → 老人可见 → 办结 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9362;
const PROFILE = 'D:\\123\\_cdp_r144';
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
await sleep(4000);

// 建单 + 上传材料并核验（村委）
const no = await evalx(`(async () => {
  const t = XQB_API.getV2Token();
  const h = {'Content-Type':'application/json', Authorization:'Bearer '+t};
  const o = await (await fetch('http://localhost:8012/api/v1/orders', {method:'POST',headers:h,body:JSON.stringify({elderId:'SQ1001',itemCode:'SOCIAL_CERT',itemName:'养老待遇资格认证协助',line:'social'})})).json();
  return o.data.orderNo;
})()`);
console.log('工单:', no);

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
for (const mat of ['身份证', '社保卡']) {
  await evalx(`(async () => {
    const t = XQB_API.getV2Token();
    const h = {'Content-Type':'application/json', Authorization:'Bearer '+t};
    const ev = await (await fetch('http://localhost:8012/api/v1/evidence/upload', {method:'POST',headers:h,body:JSON.stringify({orderNo:'${no}',material:'${mat}',mime:'image/png',dataBase64:'${png}'})})).json();
    await fetch('http://localhost:8012/api/v1/evidence/'+ev.data.evidenceId+'/verify', {method:'POST',headers:h,body:'{}'});
    return ev.data.evidenceId;
  })()`);
}

await send('Page.navigate', { url: 'http://127.0.0.1:8011/#' + `progress?no=${no}` });
await send('Page.reload');
await sleep(4500);

const t1 = await text();
rec(/官方回执/.test(t1), '页面有官方回执区块');
rec(/登记官方回执/.test(t1), '村委可见登记表单');

// 登记回执
await evalx(`(async () => {
  const png = atob('${png}');
  const bytes = new Uint8Array(png.length);
  for (let i=0;i<png.length;i++) bytes[i]=png.charCodeAt(i);
  const f = new File([bytes], 'rc.png', { type: 'image/png' });
  const dt = new DataTransfer(); dt.items.add(f);
  document.querySelector('#rcFile').files = dt.files;
  document.querySelector('#rcSource').value = '宝塔区人社局';
  document.querySelector('#rcBiz').value = ('BZ-E2E-' + Date.now());
  document.querySelector('#rcResult').value = 'success';
  document.querySelector('[data-act="add-receipt"]').click();
  return 'clicked';
})()`);
await sleep(4500);
console.log('回执提示:', await evalx("(document.querySelector('#toast')||{}).textContent||''"));
const t2 = await text();
rec(/宝塔区人社局/.test(t2), '回执已登记并显示', (t2.match(/宝塔区人社局[^ ]*/) || [''])[0]);
rec(/待核验/.test(t2), '登记后状态为待核验');

// 核验
const hasVerify = await evalx("!!document.querySelector('[data-act=\"verify-receipt\"]')");
rec(!!hasVerify, '核验按钮出现');
if (hasVerify) {
  await evalx(`(()=>{
    const b=document.querySelector('[data-act="verify-receipt"]');
    const id=b.dataset.id;
    document.querySelector('#vnote-'+id).value='核对部门、编号与结论一致';
    b.click();
    return true;
  })()`);
  await sleep(4500);
  const t3 = await text();
  rec(/人工已核验/.test(t3), '核验后显示已人工核验', (t3.match(/人工已核验/) ? 'ok' : t3.slice(0, 60)));
}

// 办结
const beforeClose = await text();
const canClose = /确认办结/.test(beforeClose) && !/暂不能办结/.test(beforeClose);
console.log('可否办结:', canClose);
if (canClose) {
  await evalx("document.querySelector('[data-act=\"close-order\"]').click()");
  await sleep(4000);
  console.log('办结提示:', await evalx("(document.querySelector('#toast')||{}).textContent||''"));
const t4 = await text();
  rec(/已办结|done/.test(t4), '可办结并显示结果', (t4.match(/已办结/) ? '已办结' : t4.slice(0, 50)));
}

// 老人端查看
await evalx("localStorage.setItem('xqban.role','elder')");
await send('Page.reload');
await sleep(4000);
const t5 = await text();
rec(/官方回执/.test(t5), '老人端可查看回执结论');
rec(!/登记官方回执/.test(t5), '老人端无登记入口（权限隔离）');

console.log('\n异常:', errors.length);
rec(errors.length === 0, '无未处理异常');
console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
ws.close(); chrome.kill();
process.exit(fail ? 1 : 0);
