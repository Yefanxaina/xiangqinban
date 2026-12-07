/** 两个疑似故障点独立验证（各 5 次，真实鼠标） */
import { spawn } from "node:child_process";
import fs from "node:fs";
const CHROME="C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT=9418, PROFILE="D:\\123\\_cdp_tab5";
fs.rmSync(PROFILE,{recursive:true,force:true});
const ch=spawn(CHROME,["--headless=new","--disable-gpu","--no-first-run",`--remote-debugging-port=${PORT}`,`--user-data-dir=${PROFILE}`,"--window-size=1400,1000","about:blank"],{stdio:"ignore"});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
let u=null;
for(let i=0;i<40&&!u;i++){try{const l=await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();const p=l.find(t=>t.type==="page");if(p)u=p.webSocketDebuggerUrl;}catch{} if(!u)await sleep(300);}
const ws=new WebSocket(u); await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
let id=1;const pend=new Map();
ws.onmessage=(e)=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){pend.get(m.id)(m.result);pend.delete(m.id);}};
const send=(me,p={})=>new Promise(r=>{const i=id++;pend.set(i,r);ws.send(JSON.stringify({id:i,method:me,params:p}));});
const ev=async(x)=>(await send("Runtime.evaluate",{expression:x,awaitPromise:true,returnByValue:true})).result?.value;
const st=async()=>JSON.parse(await ev("JSON.stringify({tab:(document.querySelector('.m-tab.on')||{}).dataset?.tab||'',rows:document.querySelectorAll('.m-body .list-row').length,hash:location.hash})"));
async function realClick(sel){
  const box=await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();
    return JSON.stringify({x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)});})()`);
  if(!box) return null;
  const b=JSON.parse(box); await sleep(150);
  await send("Input.dispatchMouseEvent",{type:"mousePressed",x:b.x,y:b.y,button:"left",clickCount:1});
  await send("Input.dispatchMouseEvent",{type:"mouseReleased",x:b.x,y:b.y,button:"left",clickCount:1});
  return b;
}
await send("Runtime.enable"); await send("Page.enable");

async function setup(role, tab){
  await send("Page.navigate",{url:"http://127.0.0.1:8011/?demo=home"}); await sleep(1800);
  await ev(`localStorage.setItem('xqban.role','${role}');localStorage.removeItem('xqban.route');location.hash='';`);
  await send("Page.reload"); await sleep(2600);
  await ev(`(()=>{const e=document.querySelector('.m-tab[data-tab="${tab}"]');if(e)e.click();})()`);
  await sleep(1200);
}
const results=[];
// 用例A：家属 办理进度
for(let i=0;i<5;i++){
  await setup("family","familyHome");
  const before=await st();
  const b=await realClick('[data-act="tab"][data-tab="familyOrders"]');
  await sleep(1400);
  const after=await st();
  results.push({case:"A family 办理进度", run:i+1, before:before.tab, after:after.tab, rows:after.rows, ok:after.tab==="familyOrders", clicked:!!b});
}
// 用例B：村委 看工单
for(let i=0;i<5;i++){
  await setup("village","villageHome");
  const before=await st();
  const b=await realClick('[data-act="tab"][data-tab="villageOrders"]');
  await sleep(1400);
  const after=await st();
  results.push({case:"B village 看工单", run:i+1, before:before.tab, after:after.tab, rows:after.rows, ok:after.tab==="villageOrders", clicked:!!b});
}
const okA=results.filter(r=>r.case.startsWith("A")).filter(r=>r.ok).length;
const okB=results.filter(r=>r.case.startsWith("B")).filter(r=>r.ok).length;
results.forEach(r=>console.log(`${r.ok?'✓':'✗'} ${r.case} #${r.run}  ${r.before} → ${r.after}  rows=${r.rows} clicked=${r.clicked}`));
console.log(`\nA: ${okA}/5   B: ${okB}/5`);
fs.writeFileSync("D:\\123\\xqban-demo\\reports\\R14.7.3.1_navigation_audit_v3\\tab-verify.json", JSON.stringify(results,null,2), "utf8");
ws.close(); ch.kill();
