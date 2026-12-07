/** R14.7.3.5.2 三层定位：页面状态 / 接口结构 / MOUNT 触发 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9428;
const PROFILE = 'D:\\123\\_cdp_diag735';
fs.rmSync(PROFILE, { recursive: true, force: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--window-size=1400,1200', 'about:blank'], { stdio: 'ignore' });
let wsUrl = null;
for (let i = 0; i < 40 && !wsUrl; i++) {
  try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); const p = l.find((t) => t.type === 'page'); if (p) wsUrl = p.webSocketDebuggerUrl; } catch {}
  if (!wsUrl) await sleep(300);
}
const ws = new WebSocket(wsUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 1; const pending = new Map(); const net = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  if (m.method === 'Network.responseReceived' && /\/api\/v1\/orders/.test(m.params.response.url)) {
    net.push({ url: m.params.response.url, status: m.params.response.status });
  }
};
const send = (me, p = {}) => new Promise((r) => { const i = id++; pending.set(i, r); ws.send(JSON.stringify({ id: i, method: me, params: p })); });
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true })).result?.value;

await send('Runtime.enable'); await send('Network.enable'); await send('Page.enable');
await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=home' });
await sleep(2000);
await ev("localStorage.setItem('xqban.role','elder'); localStorage.removeItem('xqban.route'); location.hash='';");
await send('Page.reload');
await sleep(2600);

// 真实点击「我的办理」
const box = await ev(`(()=>{const e=document.querySelector('.m-tab[data-tab="orders"]');if(!e)return null;const r=e.getBoundingClientRect();return JSON.stringify({x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)});})()`);
if (box) {
  const b = JSON.parse(box);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: b.x, y: b.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x, y: b.y, button: 'left', clickCount: 1 });
}
await sleep(2500);

console.log('① 页面状态文字:', (await ev("document.querySelector('.m-body').innerText.replace(/\\s+/g,' ').trim().slice(0,160)")));
console.log('② 卡片数:', await ev("document.querySelectorAll('[data-act=\"order-detail\"]').length"));
console.log('③ S 状态:', await ev("JSON.stringify({live: Array.isArray((window.__xqbanState||{}).ordersLive) ? (window.__xqbanState.ordersLive||[]).length : 'n/a', loading: (window.__xqbanState||{}).ordersLoading, err: (window.__xqbanState||{}).ordersError})"));
console.log('④ 接口直调:', await ev(`(async()=>{try{const r=await XQB_API.orderList();
  return JSON.stringify({type:typeof r, keys:Object.keys(r||{}), itemsLen:(r&&r.items&&r.items.length)||0,
    dataKeys:r&&r.data?Object.keys(r.data):null, dataItems:r&&r.data&&r.data.items?r.data.items.length:null,
    firstItem:r&&r.items&&r.items[0]?Object.keys(r.items[0]):null});}catch(e){return 'ERROR: '+e.message;}})()`));
console.log('⑤ /orders 网络:', JSON.stringify(net.slice(-4)));
ws.close(); chrome.kill();
