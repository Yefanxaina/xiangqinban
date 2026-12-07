import { spawn } from "node:child_process";
import fs from "node:fs";
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9432, PROFILE = "D:\\123\\_cdp_verify";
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
  if (m.method === "Runtime.exceptionThrown") { const d = m.params.exceptionDetails; errs.push((d.exception && d.exception.description || d.text || "").split("\n")[0].slice(0,80)); }
};
const send = (me, p = {}) => new Promise(r => { const i = id++; pend.set(i, r); ws.send(JSON.stringify({ id: i, method: me, params: p })); });
const ev = async (x) => (await send("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true })).result?.value;
const state = async () => JSON.parse(await ev("JSON.stringify({t:(document.querySelector('.m-nav-title')||{}).textContent||'',tab:(document.querySelector('.m-tab.on')||{}).dataset?.tab||'',cards:document.querySelectorAll('[data-act=\"order-detail\"]').length,txt:(document.querySelector('.m-body').innerText||'').replace(/\\s+/g,' ').slice(0,70)})"));

await send("Runtime.enable"); await send("Page.enable");
await send("Page.navigate", { url: "http://127.0.0.1:8011/?demo=home" });
await sleep(2500);
await ev("localStorage.setItem('xqban.role','elder');localStorage.removeItem('xqban.route');location.hash='';");
await send("Page.reload"); await sleep(2600);

console.log("初始:", JSON.stringify(await state()));

// 1) 真实点击底部「办理」
const box = JSON.parse(await ev(`(()=>{const e=document.querySelector('.m-tab[data-tab="orders"]');const r=e.getBoundingClientRect();return JSON.stringify({x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)});})()`));
await send("Input.dispatchMouseEvent", { type: "mousePressed", x: box.x, y: box.y, button: "left", clickCount: 1 });
await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: box.x, y: box.y, button: "left", clickCount: 1 });
await sleep(2500);
const s1 = await state();
console.log("点办理后:", JSON.stringify(s1));

// 2) 点卡片进详情
await ev("document.querySelector('[data-act=\"order-detail\"]')?.click()");
await sleep(1800);
const s2 = await state();
console.log("进详情:", JSON.stringify(s2));

// 3) 点返回
await ev("document.querySelector('.m-back')?.click()");
await sleep(1500);
const s3 = await state();
console.log("返回后:", JSON.stringify(s3));

console.log("异常:", errs.slice(0, 3));
ws.close(); ch.kill();
