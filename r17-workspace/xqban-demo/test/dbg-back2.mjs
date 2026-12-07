/** 真实鼠标点击返回：检查是否被遮挡 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9378; const PROFILE = 'D:\\123\\_cdp_back2';
fs.rmSync(PROFILE, { recursive: true, force: true });
const chrome = spawn(CHROME, ['--headless=new','--disable-gpu','--no-first-run',`--remote-debugging-port=${PORT}`,`--user-data-dir=${PROFILE}`,'--window-size=1400,1000','about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let wsUrl=null;
for (let i=0;i<40&&!wsUrl;i++){ try{const l=await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();const p=l.find(t=>t.type==='page');if(p)wsUrl=p.webSocketDebuggerUrl;}catch{} if(!wsUrl)await sleep(300); }
const ws=new WebSocket(wsUrl); await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
let id=1;const pending=new Map();
ws.onmessage=(ev)=>{const m=JSON.parse(ev.data); if(m.id&&pending.has(m.id)){pending.get(m.id)(m.result);pending.delete(m.id);}};
const send=(method,params={})=>new Promise((r)=>{const i=id++;pending.set(i,r);ws.send(JSON.stringify({id:i,method,params}));});
const evalx=async(e)=>(await send('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true})).result?.value;

await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate',{url:'http://127.0.0.1:8011/?demo=home'}); await sleep(3000);
await evalx("document.querySelector('.m-tab[data-tab=\"services\"]').click()"); await sleep(1000);
await evalx("document.querySelector('[data-act=\"service\"][data-svc=\"cert\"]').click()"); await sleep(1800);

const box = await evalx(`(()=>{const b=document.querySelector('.m-back');const r=b.getBoundingClientRect();const cs=getComputedStyle(b);
  const top=document.elementFromPoint(r.left+r.width/2, r.top+r.height/2);
  return JSON.stringify({x:Math.round(r.left+r.width/2), y:Math.round(r.top+r.height/2), w:Math.round(r.width), h:Math.round(r.height),
    pe:cs.pointerEvents, topEl: top? (top.className||top.tagName):'none'});})()`);
console.log('返回按钮:', box);
const { x, y } = JSON.parse(box);

const before = await evalx("(document.querySelector('.m-nav-title')||{}).textContent||''");
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
await sleep(1500);
const after = await evalx("(document.querySelector('.m-nav-title')||{}).textContent||''");
console.log('真实鼠标点击 前:', before, '后:', after, before !== after ? 'PASS' : 'FAIL 未响应');
ws.close(); chrome.kill();
