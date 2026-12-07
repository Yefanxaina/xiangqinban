import { spawn } from "node:child_process";
import fs from "node:fs";
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9434, PROFILE = "D:\\123\\_cdp_allroles";
fs.rmSync(PROFILE, { recursive: true, force: true });
const ch = spawn(CHROME, ["--headless=new","--disable-gpu","--no-first-run",`--remote-debugging-port=${PORT}`,`--user-data-dir=${PROFILE}`,"--window-size=1400,1200","about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let u = null;
for (let i = 0; i < 40 && !u; i++) { try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); const p = l.find(t => t.type === "page"); if (p) u = p.webSocketDebuggerUrl; } catch {} if (!u) await sleep(300); }
const ws = new WebSocket(u); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 1; const pend = new Map(); const errs = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result); pend.delete(m.id); }
  if (m.method === "Runtime.exceptionThrown") { const d = m.params.exceptionDetails; errs.push((d.exception && d.exception.description || d.text || "").split("\n")[0].slice(0, 60)); }
};
const send = (me, p = {}) => new Promise(r => { const i = id++; pend.set(i, r); ws.send(JSON.stringify({ id: i, method: me, params: p })); });
const ev = async (x) => (await send("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true })).result?.value;
const info = async () => JSON.parse(await ev("JSON.stringify({t:(document.querySelector('.m-nav-title')||{}).textContent||'',tab:(document.querySelector('.m-tab.on')||{}).dataset?.tab||'',len:(document.querySelector('.m-body')||{innerText:''}).innerText.replace(/\\s+/g,' ').trim().length})"));

await send("Runtime.enable"); await send("Page.enable");
const ROLES = [["elder","orders"],["family","familyOrders"],["doctor","staffTasks"],["nurse","staffTasks"],["village","villageOrders"]];
for (const [role, tab] of ROLES) {
  await send("Page.navigate", { url: "http://127.0.0.1:8011/?demo=home" });
  await sleep(2000);
  await ev(`localStorage.setItem('xqban.role','${role}');localStorage.removeItem('xqban.route');location.hash='';`);
  await send("Page.reload"); await sleep(2400);
  const before = await info();
  const click = await ev(`(()=>{const e=document.querySelector('.m-tab[data-tab="${tab}"]');if(!e)return false;const r=e.getBoundingClientRect();
    window.__xqbanTab ? window.__xqbanTab('${tab}') : e.click(); return true;})()`);
  await sleep(1800);
  const after = await info();
  const ok = after.tab === tab && after.len > 20;
  console.log(`${ok ? '✓' : '✗'} ${role}/${tab}  ${before.t}(${before.tab}) → ${after.t}(${after.tab}) len=${after.len} click=${click}`);
}
console.log("异常:", errs.length, errs.slice(0, 3));
ws.close(); ch.kill();
