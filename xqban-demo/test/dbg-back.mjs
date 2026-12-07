/** 诊断返回按钮 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9376; const PROFILE = 'D:\\123\\_cdp_back';
fs.rmSync(PROFILE, { recursive: true, force: true });
const chrome = spawn(CHROME, ['--headless=new','--disable-gpu','--no-first-run',`--remote-debugging-port=${PORT}`,`--user-data-dir=${PROFILE}`,'--window-size=1400,1000','about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let wsUrl=null;
for (let i=0;i<40&&!wsUrl;i++){ try{const l=await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();const p=l.find(t=>t.type==='page');if(p)wsUrl=p.webSocketDebuggerUrl;}catch{} if(!wsUrl)await sleep(300); }
const ws=new WebSocket(wsUrl); await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
let id=1;const pending=new Map();const errors=[];
ws.onmessage=(ev)=>{const m=JSON.parse(ev.data); if(m.id&&pending.has(m.id)){pending.get(m.id)(m.result);pending.delete(m.id);} if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text);};
const send=(method,params={})=>new Promise((r)=>{const i=id++;pending.set(i,r);ws.send(JSON.stringify({id:i,method,params}));});
const evalx=async(e)=>(await send('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true})).result?.value;

await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate',{url:'http://127.0.0.1:8011/?demo=home'}); await sleep(3000);
console.log('初始', await evalx("JSON.stringify({t:(document.querySelector('.m-nav-title')||{}).textContent||'',back:!!document.querySelector('.m-back')})"));

// 进入服务 → 事项详情
await evalx("document.querySelector('.m-tab[data-tab=\"services\"]').click()");
await sleep(1200);
await evalx("document.querySelector('[data-act=\"service\"][data-svc=\"cert\"]').click()");
await sleep(2000);
console.log('目录页', await evalx("JSON.stringify({t:(document.querySelector('.m-nav-title')||{}).textContent||'',back:!!document.querySelector('.m-back')})"));

const before = await evalx("(document.querySelector('.m-nav-title')||{}).textContent||''");
const clicked = await evalx("(()=>{const b=document.querySelector('.m-back');if(!b)return 'no-btn';b.click();return 'clicked';})()");
await sleep(1500);
const after = await evalx("(document.querySelector('.m-nav-title')||{}).textContent||''");
console.log('点击返回:', clicked, '| 前:', before, '| 后:', after, '| 异常:', errors.length);
ws.close(); chrome.kill();
