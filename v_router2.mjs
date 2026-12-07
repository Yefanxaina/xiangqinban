import { spawn } from "node:child_process";
import fs from "node:fs";
const CHROME="C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT=9456, PROFILE="D:\\123\\_cdp_rt2";
fs.rmSync(PROFILE,{recursive:true,force:true});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const ch=spawn(CHROME,["--headless=new","--disable-gpu","--no-first-run",`--remote-debugging-port=${PORT}`,`--user-data-dir=${PROFILE}`,"--window-size=430,900","about:blank"],{stdio:"ignore"});
let u=null;
for(let i=0;i<50&&!u;i++){try{const l=await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();const p=l.find(t=>t.type==="page");if(p)u=p.webSocketDebuggerUrl;}catch{} if(!u)await sleep(300);}
const ws=new WebSocket(u); await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
let id=1;const pend=new Map();const errs=[];
ws.onmessage=(e)=>{const m=JSON.parse(e.data);
 if(m.id&&pend.has(m.id)){pend.get(m.id)(m.result);pend.delete(m.id);}
 if(m.method==="Runtime.exceptionThrown"){const d=m.params.exceptionDetails;errs.push((d.exception&&d.exception.description||d.text||"").split("\n")[0].slice(0,80));}};
const send=(me,p={})=>new Promise(r=>{const i=id++;pend.set(i,r);ws.send(JSON.stringify({id:i,method:me,params:p}));});
const ev=async(x)=>{const r=await send("Runtime.evaluate",{expression:x,awaitPromise:true,returnByValue:true});return r&&r.result?r.result.value:undefined;};
const st=async()=>JSON.parse(await ev("JSON.stringify({hash:location.hash,len:(document.querySelector('.m-body')||{innerText:''}).innerText.length,back:!!document.querySelector('.m-back')})")||'{}');
const tap=async(sel)=>{const box=await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const r=e.getBoundingClientRect();return JSON.stringify({x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)});})()`);
  if(!box)return false;const b=JSON.parse(box);
  await send('Input.dispatchMouseEvent',{type:'mousePressed',x:b.x,y:b.y,button:'left',clickCount:1});
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:b.x,y:b.y,button:'left',clickCount:1});return true;};

await send("Runtime.enable"); await send("Page.enable");
await send("Page.navigate",{url:"http://127.0.0.1:8011/?demo=home"}); await sleep(2800);

// A. 三级：首页 → 认证页 → 帮助 → 逐级返回
await ev("window.__xqbanDispatch('SS_PENSION_CERT')"); await sleep(1200);
const a1=await st();
await ev("PAGES.help && (function(){ location.hash='#help'; window.dispatchEvent(new PopStateEvent('popstate')); })()"); await sleep(1200);
const a2=await st();
await tap('.m-back'); await sleep(1200);
const a3=await st();
await tap('.m-back'); await sleep(1200);
const a4=await st();
console.log(`${a1.hash.includes('ssPensionCert')?'✓':'✗'} 一级 认证页 ${JSON.stringify(a1)}`);
console.log(`${a2.hash.includes('help')?'✓':'✗'} 二级 帮助页 ${JSON.stringify(a2)}`);
console.log(`${a3.hash.includes('ssPensionCert')?'✓':'✗'} 返回上二级 ${JSON.stringify(a3)}`);
console.log(`${!a4.hash||a4.hash===''?'✓':'✗'} 返回首页 ${JSON.stringify(a4)}`);

// B. 浏览器后退 / 前进
await ev("window.__xqbanDispatch('SS_PENSION_CERT')"); await sleep(1000);
const b1=await st();
await ev("history.back()"); await sleep(1200);
const b2=await st();
await ev("history.forward()"); await sleep(1200);
const b3=await st();
console.log(`${b2.hash!==b1.hash?'✓':'✗'} 浏览器后退 ${JSON.stringify(b2)}`);
console.log(`${b3.hash===b1.hash?'✓':'✗'} 浏览器前进 ${JSON.stringify(b3)}`);

// C. 刷新后返回
await send("Page.reload"); await sleep(2600);
const c1=await st();
await tap('.m-back'); await sleep(1200);
const c2=await st();
console.log(`${c1.hash.includes('ssPensionCert')?'✓':'✗'} 刷新后仍在认证页 ${JSON.stringify(c1)}`);
console.log(`${c2.hash!==c1.hash?'✓':'✗'} 刷新后返回 ${JSON.stringify(c2)}`);

console.log("异常:",errs.slice(0,3));
ws.close(); ch.kill();
