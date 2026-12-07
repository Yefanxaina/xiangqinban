import { spawn } from 'node:child_process';
import fs from 'node:fs';
const CHROME='C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT=9384; const PROFILE='D:\\123\\_cdp_fs';
fs.rmSync(PROFILE,{recursive:true,force:true});
const chrome=spawn(CHROME,['--headless=new','--disable-gpu','--no-first-run',`--remote-debugging-port=${PORT}`,`--user-data-dir=${PROFILE}`,'--window-size=1400,1000','about:blank'],{stdio:'ignore'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
let wsUrl=null;
for(let i=0;i<40&&!wsUrl;i++){try{const l=await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();const p=l.find(t=>t.type==='page');if(p)wsUrl=p.webSocketDebuggerUrl;}catch{} if(!wsUrl)await sleep(300);}
const ws=new WebSocket(wsUrl); await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
let id=1;const pending=new Map();
ws.onmessage=(ev)=>{const m=JSON.parse(ev.data); if(m.id&&pending.has(m.id)){pending.get(m.id)(m.result);pending.delete(m.id);}};
const send=(m,p={})=>new Promise(r=>{const i=id++;pending.set(i,r);ws.send(JSON.stringify({id:i,method:m,params:p}));});
const evalx=async(e)=>(await send('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true})).result?.value;
await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate',{url:'http://127.0.0.1:8011/?demo=home'}); await sleep(2500);
await evalx("localStorage.setItem('xqban.fs','2'); localStorage.setItem('xqban.big','1'); localStorage.removeItem('xqban.route');");
await send('Page.reload'); await sleep(3000);
console.log(await evalx(`(()=>{const ph=document.querySelector('.phone');const h2=document.querySelector('.page-h2');
 return JSON.stringify({phone:ph?ph.className:'none', fsLS:localStorage.getItem('xqban.fs'), bigLS:localStorage.getItem('xqban.big'),
   h2size:h2?getComputedStyle(h2).fontSize:null, h:Math.round((document.querySelector('.m-body > .page')||{getBoundingClientRect:()=>({height:0})}).getBoundingClientRect().height)});})()`));
ws.close(); chrome.kill();
