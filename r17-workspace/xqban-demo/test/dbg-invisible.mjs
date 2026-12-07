/** 诊断：值班页 DOM 有内容但不可见 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9370;
const PROFILE = 'D:\\123\\_cdp_inv';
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
let id = 1; const pending = new Map();
ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise((r) => { const i = id++; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evalx = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.value;

await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url: 'http://127.0.0.1:8011/?demo=home' });
await sleep(2500);
await evalx("localStorage.setItem('xqban.role','doctor'); location.hash='#duty';");
await send('Page.reload');
await sleep(3500);

console.log(await evalx(`(()=>{
  const body=document.querySelector('.m-body');
  const page=document.querySelector('.page')||document.querySelector('.m-body > *');
  const cs=page?getComputedStyle(page):{};
  const bs=body?getComputedStyle(body):{};
  return JSON.stringify({
    bodyLen: body?body.innerHTML.length:-1,
    bodyScrollH: body?body.scrollHeight:-1,
    bodyClientH: body?body.clientHeight:-1,
    bodyOverflow: bs.overflow,
    pageTag: page?page.className:'none',
    pageOpacity: cs.opacity, pageDisplay: cs.display, pageVisibility: cs.visibility,
    pageHeight: page?page.getBoundingClientRect().height:-1,
    pageTop: page?page.getBoundingClientRect().top:-1,
    bodyText: body?body.textContent.replace(/\\s+/g,' ').trim().slice(0,60):'',
  });
})()`));
ws.close(); chrome.kill();
