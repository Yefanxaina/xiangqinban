'use strict';
const {spawn} = require('node:child_process');
const {mkdtempSync,readFileSync} = require('node:fs');
const {join} = require('node:path');
const {tmpdir} = require('node:os');

const base = readFileSync(join(__dirname,'r17-cloudflare-errors.log'),'utf8').match(/https:\/\/[\w-]+\.trycloudflare\.com/)[0];
const url = base+'/';
const profile = mkdtempSync(join(tmpdir(),'xqb-cf-chrome-'));
const child = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',[
  '--headless=new','--disable-gpu','--remote-debugging-port=48457','--window-size=430,940','--user-data-dir='+profile,'about:blank',
],{windowsHide:true,stdio:'ignore'});
const sleep = ms => new Promise(resolve=>setTimeout(resolve,ms));
let ws;

async function main() {
  let target;
  for (let i=0;i<40&&!target;i++) {
    try { target=(await fetch('http://127.0.0.1:48457/json/list').then(res=>res.json())).find(row=>row.type==='page'); }
    catch { await sleep(200); }
  }
  if(!target) throw new Error('Chrome 没有启动');
  ws=new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
  const pending=new Map();
  let id=0;
  ws.onmessage=({data})=>{
    const reply=JSON.parse(data);
    if(pending.has(reply.id)){pending.get(reply.id)(reply.result);pending.delete(reply.id);}
  };
  const send=(method,params={})=>new Promise(resolve=>{
    pending.set(++id,resolve);
    ws.send(JSON.stringify({id,method,params}));
  });
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:2,mobile:true});
  await send('Network.setUserAgentOverride',{
    userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.61',
  });
  await send('Page.navigate',{url});
  for (let i=0;i<65;i++) {
    const response=await send('Runtime.evaluate',{
      expression:'({title:document.querySelector(".m-nav-title")?.innerText,role:window.XQB_APP?.API.getV2User()?.role,route:window.XQB_APP?.route.name,secure:location.protocol==="https:",cookies:document.cookie.length,userAgent:navigator.userAgent})',
      returnByValue:true,
    });
    const result=response?.result?.value;
    if(result?.role==='village'&&result.route==='villageHome'&&result.secure&&result.title?.includes('村级工作台')&&!result.cookies){
      console.log(JSON.stringify(result));
      console.log(url);
      return;
    }
    await sleep(430);
  }
  throw new Error('HTTPS 村委工作台没有完成渲染');
}

main().catch(error=>{console.error(error.message);process.exitCode=1;})
  .finally(()=>{ws?.close();child.kill();});
