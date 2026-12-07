'use strict';
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { mkdirSync, mkdtempSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const origin = 'http://127.0.0.1:8161';
const backend = 'http://127.0.0.1:8162/api/v1';
const children = [];
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
function child(file, args, options) {
  const process = spawn(file, args, { windowsHide: true, stdio: 'ignore', ...options });
  children.push(process);
  return process;
}
async function until(check, label) {
  for (let i = 0; i < 90; i++) {
    const value = await check();
    if (value) return value;
    await wait(140);
  }
  throw new Error('Timed out: ' + label);
}
async function json(path, { token, body } = {}) {
  const res = await fetch(backend + path, {
    method: body ? 'POST' : 'GET',
    headers: { ...(token && { Authorization: 'Bearer ' + token }), ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
  });
  const r = await res.json();
  assert.ok(res.ok && r.code === 0, path + ': ' + r.message);
  return r.data;
}
let ws;
async function main() {
  child(process.execPath, ['server.js'], { cwd: join(__dirname, 'xqban-demo'), env: { ...process.env, PORT: '8161' } });
  child(process.execPath, ['server/server.js'], { cwd: join(__dirname, 'xqban-v2'), env: { ...process.env, PORT: '8162', XQB_DB: ':memory:', XQB_DEMO_LOGIN: '1' } });
  await until(() => fetch(backend + '/health').then(r => r.ok).catch(() => false), 'backend');

  // Data provenance smoke against real APIs
  const villageLogin = await json('/auth/login', { body: { phone: '13800000003' } });
  const familyLogin = await json('/auth/login', { body: { phone: '13800000004' } });
  const doctorLogin = await json('/auth/login', { body: { phone: '13800000005' } });
  const nurseLogin = await json('/auth/login', { body: { phone: '13800000011' } });
  const villageOrders = await json('/village/orders?scope=mine', { token: villageLogin.token });
  assert.ok(villageOrders.stats && Object.hasOwn(villageOrders.stats, 'mine'));
  const grants = await json('/authorizations', { token: familyLogin.token });
  assert.ok(Array.isArray(grants.items));
  const consults = await json('/consult/appointments', { token: doctorLogin.token });
  assert.ok(Array.isArray(consults.items));
  const meds = await json('/medication-reminders', { token: nurseLogin.token });
  assert.ok(Array.isArray(meds.items));
  const schedule = await json('/staff/schedule', { token: doctorLogin.token });
  assert.ok(Array.isArray(schedule.items));

  const profile = mkdtempSync(join(tmpdir(), 'xqb-r18-'));
  child('C:/Program Files/Google/Chrome/Application/chrome.exe', [
    '--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=48391',
    '--window-size=900,1100', '--user-data-dir=' + profile, 'about:blank',
  ]);
  const target = await until(() => fetch('http://127.0.0.1:48391/json/list').then(r => r.json())
    .then(rows => rows.find(r => r.type === 'page' && !!r.webSocketDebuggerUrl)).catch(() => null), 'Chrome');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let next = 0;
  const pending = new Map();
  const exceptions = [];
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    const fn = pending.get(message.id);
    if (fn) { pending.delete(message.id); fn(message); }
    if (message.method === 'Runtime.exceptionThrown') {
      exceptions.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    }
    if (message.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true });
  };
  const send = (method, params = {}) => new Promise(resolve => {
    const id = ++next;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const response = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (response.result?.exceptionDetails) throw new Error(response.result.exceptionDetails.exception?.description || expression);
    return response.result?.result?.value;
  };
  const selector = q => 'document.querySelector(' + JSON.stringify(q) + ')';
  const see = q => until(() => evaluate('!!' + selector(q)).catch(() => false), q);
  const body = text => until(() => evaluate('document.querySelector(".m-body")?.innerText.includes(' + JSON.stringify(text) + ')').catch(() => false), text);
  const click = async q => { await see(q); await evaluate(selector(q) + '.click()'); };
  const artifacts = join(__dirname, 'artifacts');
  mkdirSync(artifacts, { recursive: true });
  async function image(name) {
    await evaluate('window.scrollTo(0,0)');
    await wait(900);
    const rect = await evaluate('(() => {const r=document.querySelector("#phone").getBoundingClientRect(); return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:1.2};})()');
    const res = await send('Page.captureScreenshot', { format: 'png', clip: rect, captureBeyondViewport: true });
    writeFileSync(join(artifacts, name + '.png'), Buffer.from(res.result.data, 'base64'));
  }
  async function openRole(role, expect) {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: 'localStorage.setItem("xqban.v2base",' + JSON.stringify(backend) + '); localStorage.setItem("xqban.fs","1");' });
    await send('Page.navigate', { url: origin + '/?demo=home&role=' + role });
    await see('.vg-identity, .vg-metrics, .vg-dashboard');
    await click('[data-view=elder]');
    await body(expect);
    const title = await evaluate('document.querySelector(".m-nav-title")?.textContent || ""');
    assert.ok(title && !title.includes('undefined'), role + ' title');
    // title should not be empty and bigbtn is single char
    const big = await evaluate('document.querySelector(".m-bigbtn")?.textContent || ""');
    assert.ok(['字', '大', '特'].includes(big), 'font button compact: ' + big);
    const overflow = await evaluate('(() => {const t=document.querySelector(".m-nav-title"); const b=document.querySelector(".m-bigbtn"); if(!t||!b) return true; const tr=t.getBoundingClientRect(), br=b.getBoundingClientRect(); return tr.right <= br.left + 1;})()');
    assert.ok(overflow, role + ' title must not overlap font button');
  }

  await send('Runtime.enable');
  await send('Page.enable');

  await openRole('village', '快捷办理');
  assert.equal(await evaluate('document.querySelectorAll(".m-tab").length'), 5);
  await image('r18_村委工作台');
  await click('.m-bigbtn'); // 特
  await click('.m-bigbtn'); // 字 cycle back through
  await body('快捷办理');

  await openRole('family', '家属协助办理');
  assert.equal(await evaluate('document.querySelectorAll(".m-tab").length'), 3);
  await image('r18_家属首页');
  await click('[data-tab=familyMe]');
  await body('退出登录');

  await openRole('doctor', '村医工作台');
  assert.equal(await evaluate('document.querySelectorAll(".m-tab").length'), 3);
  await image('r18_村医工作台');
  await click('[data-tab=staffTasks]');
  await body('问诊');

  await openRole('nurse', '护理工作台');
  assert.equal(await evaluate('document.querySelectorAll(".m-tab").length'), 3);
  await image('r18_护理工作台');
  await click('[data-tab=medication]');
  await body('用药');

  assert.deepEqual(exceptions, []);
  console.log('R18 verified: nav font, four-role workbench UI, real API provenance, screenshots saved.');
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => { ws?.close(); for (const proc of children) proc.kill(); });
