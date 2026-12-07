import { spawn } from "node:child_process";
import fs from "node:fs";
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9438, PROFILE = "D:\\123\\_cdp_shell";
fs.rmSync(PROFILE, { recursive: true, force: true });
const ch = spawn(CHROME, ["--headless=new","--disable-gpu","--no-first-run",`--remote-debugging-port=${PORT}`,`--user-data-dir=${PROFILE}`,"--window-size=1400,1200","about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let u = null;
for (let i = 0; i < 40 && !u; i++) { try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); const p = l.find(t => t.type === "page"); if (p) u = p.webSocketDebuggerUrl; } catch {} if (!u) await sleep(300); }
const ws = new WebSocket(u); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 1; const pend = new Map(); const errs = [];
ws.onmessage = (e) => { const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result); pend.delete(m.id); }
  if (m.method === "Runtime.exceptionThrown") { const d = m.params.exceptionDetails; errs.push((d.exception && d.exception.description || d.text || "").split("\n")[0].slice(0,60)); } };
const send = (me, p = {}) => new Promise(r => { const i = id++; pend.set(i, r); ws.send(JSON.stringify({ id: i, method: me, params: p })); });
const ev = async (x) => (await send("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true })).result?.value;
const info = async () => JSON.parse(await ev("JSON.stringify({t:(document.querySelector('.m-nav-title')||{}).textContent||'',tab:(document.querySelector('.m-tab.on')||{}).dataset?.tab||'',txt:(document.querySelector('.m-body').innerText||'').replace(/\\s+/g,' ').slice(0,40)})"));

await send("Runtime.enable"); await send("Page.enable");
// 从外壳入口进入（带 rolePick 下拉）
await send("Page.navigate", { url: "http://127.0.0.1:8011/?t=3" });
await sleep(3000);
console.log("外壳初始:", JSON.stringify(await info()));

for (const role of ["family","doctor","village","elder"]) {
  const ok = await ev(`(()=>{const s=document.getElementById('rolePick');if(!s)return 'no-select';
    s.value='${role}'; s.dispatchEvent(new Event('change',{bubbles:true})); return 'dispatched';})()`);
  await sleep(1800);
  const s = await info();
  const good = role === 'family' ? /我的家人/.test(s.txt) : role === 'village' ? /村委工作台/.test(s.txt) : role === 'doctor' ? /工作台/.test(s.txt) : /紧急呼叫/.test(s.txt);
  console.log(`${good ? '✓' : '✗'} ${role} (${ok}) → ${s.t} | ${s.txt}`);
}
console.log("异常:", errs.length, errs.slice(0,2));
ws.close(); ch.kill();
