'use strict';
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { mkdirSync, mkdtempSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const origin = 'http://127.0.0.1:8141';
const backend = 'http://127.0.0.1:8142/api/v1';
const children = [];
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jFXkAAAAASUVORK5CYII=';
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
function child(file, args, options) {
  const process = spawn(file, args, { windowsHide: true, stdio: 'ignore', ...options });
  children.push(process);
  return process;
}
async function until(check, label) {
  for (let i = 0; i < 85; i++) {
    const value = await check();
    if (value) return value;
    await wait(140);
  }
  throw new Error('Timed out: ' + label);
}
async function json(path, { token, body, key } = {}) {
  const res = await fetch(backend + path, {
    method: body ? 'POST' : 'GET',
    headers: { ...(token && { Authorization: 'Bearer ' + token }), ...(key && { 'Idempotency-Key': key }),
      ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
  });
  const r = await res.json();
  assert.ok(res.ok && r.code === 0, path + ': ' + r.message);
  return r.data;
}
let ws;
async function main() {
  child(process.execPath, ['server.js'], { cwd: join(__dirname, 'xqban-demo'), env: { ...process.env, PORT: '8141' } });
  child(process.execPath, ['server/server.js'], { cwd: join(__dirname, 'xqban-v2'), env: { ...process.env, PORT: '8142',
      XQB_DB: ':memory:', XQB_DEMO_LOGIN: '1' } });
  await until(() => fetch(backend + '/health').then(r => r.ok).catch(() => false), 'backend');
  const elder = await json('/auth/login', { body: { phone: '13800000001' } });
  const resident = await json('/auth/whoami', { token: elder.token });
  const demoOrder = await json('/orders', { token: elder.token, body: {
    elderId: resident.elderId, itemCode: 'SOCIAL_CERT', line: 'social', source: 'system',
    application: { applicantName: '张桂英', contactPhone: '13800000001', handlingMode: 'self' },
  }, key: 'r17-browser-fixture' });
  const profile = mkdtempSync(join(tmpdir(), 'xqb-r17-'));
  child('C:/Program Files/Google/Chrome/Application/chrome.exe', [
    '--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=48381',
    '--window-size=850,1010', '--user-data-dir=' + profile, 'about:blank',
  ]);
  const target = await until(() => fetch('http://127.0.0.1:48381/json/list').then(r => r.json())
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
    if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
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
  const fill = async (q, value) => { await see(q); await evaluate(selector(q) + '.value=' + JSON.stringify(value)); };
  const selectView = () => click('[data-view=elder]');
  const artifacts = join(__dirname, 'artifacts');
  mkdirSync(artifacts, { recursive: true });
  async function image(name) {
    await evaluate('window.scrollTo(0,0)');
    await wait(1800);
    const rect = await evaluate('(() => {const r=document.querySelector("#phone").getBoundingClientRect(); return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:1.25};})()');
    const res = await send('Page.captureScreenshot', { format: 'png', clip: rect, captureBeyondViewport: true });
    assert.ok(res.result?.data, JSON.stringify(res.error));
    writeFileSync(join(artifacts, name + '.png'), Buffer.from(res.result.data, 'base64'));
  }
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: 'localStorage.setItem("xqban.v2base",' + JSON.stringify(backend) + ')' });
  await send('Page.navigate', { url: origin + '/?demo=home&role=village' });
  await see('.vg-metrics');
  await selectView();
  assert.equal(await evaluate('document.querySelectorAll(".m-tab").length'), 5);
  assert.equal(await evaluate('!!document.querySelector(".m-back")'), false);
  await click('.vg-metrics button:nth-child(2)');
  await see('.vg-order');
  assert.match(await evaluate('location.hash'), /state=pending_accept/);
  await fill('.vg-search input', demoOrder.orderNo);
  await click('.vg-filter > [type=submit]');
  await body('1 条工单');
  await click('.vg-order');
  await body(demoOrder.orderNo);
  await click('.m-back');
  await body('1 条工单');
  await image('r17_工单管理');
  await click('.vg-order');
  await click('[data-act=accept-village-order]');
  await body('办理中');
  await json('/evidence/upload', { token: elder.token, body: {
    orderNo: demoOrder.orderNo, material: '联调申请材料', mime: 'image/png', dataBase64: png,
  } });
  await click('[data-to=materialReview]');
  await body('联调申请材料');
  await click('[data-act=open-order-evidence]');
  await see('.vg-file-dialog[open] img');
  await click('.vg-file-dialog button');
  await click('[data-act=village-verify-material]');
  await body('已核验');
  await image('r17_材料核验');
  await click('.m-back');
  await click('[data-to=receiptRegister]');
  const receiptForm = '[data-care-form=village-register-receipt]';
  await fill(receiptForm + ' [name=source]', '隔离验收用出具部门');
  await fill(receiptForm + ' [name=bizNo]', 'R17-VERIFY-001');
  await evaluate(`(() => {const dt=new DataTransfer();dt.items.add(new File([Uint8Array.from(atob('${png}'),char=>char.charCodeAt(0))], 'receipt.png',{type:'image/png'}));document.querySelector('${receiptForm} [name=file]').files=dt.files;})()`);
  await click(receiptForm + ' [type=submit]');
  await body('R17-VERIFY-001');
  await fill('[data-care-form=village-verify-receipt] [name=note]', '已核对隔离验收回执');
  await click('[data-care-form=village-verify-receipt] [type=submit]');
  await click('[data-act=village-close-order]');
  await body('已办结');
  await image('r17_已核验回执');
  // Return to a stable tab before running navigation checks.
  await send('Page.navigate', { url: origin + '/?demo=home&role=village' });
  await see('.vg-metrics');
  await selectView();
  await click('[data-tab=villageResidents]');
  await click('.m-body [data-to=residentDetail]');
  await body('授权记录');
  await click('.m-back');
  await body('辖区服务档案');
  await click('[data-tab=villageServices]');
  await body('六类便民服务');
  await click('[data-tab=villageMe]');
  await body('字体与无障碍');
  await image('r17_个人工作中心');
  await click('[data-to=villageAccessibility]');
  await click('[data-size="2"]');
  await click('.m-back');
  await click('[data-tab=villageHome]');
  await see('.vg-metrics');
  await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 1, mobile: true });
  assert.ok(await evaluate('document.querySelector(".m-body").scrollWidth <= document.querySelector(".m-body").clientWidth + 1'));
  await send('Emulation.clearDeviceMetricsOverride');
  await click('.m-bigbtn');
  await image('r17_村级工作台');

  await send('Page.navigate', { url: origin + '/?demo=home&role=elder' });
  await click('.em-call');
  await body('查看求助进度');
  const village = await json('/auth/login', { body: { phone: '13800000003' } });
  const emg = (await json('/village/emergencies', { token: village.token })).items[0];
  assert.equal(emg.responseState, 'waiting');
  await send('Page.navigate', { url: origin + '/?demo=home&role=village' });
  await see('.vg-metrics');
  await selectView();
  await click('.vg-alarm[data-to=villageEmergency]');
  await body(emg.id);
  await image('r17_紧急事件中心');
  await click('[data-to=emergencyDetail]');
  await click('[data-act=emergency-ack]');
  await body('处理中');
  await fill('[data-care-form=emergency-coordinate] textarea', '记录本次隔离验收的协调过程');
  await click('[data-care-form=emergency-coordinate] [type=submit]');
  await body('记录本次隔离验收的协调过程');
  await fill('[data-care-form=emergency-close] textarea', '隔离验收已完成回访');
  await click('[data-care-form=emergency-close] [type=submit]');
  await body('已结案');
  assert.equal((await json('/emergencies/' + emg.id, {token: elder.token})).event.responseState, 'closed');

  const tomorrow = new Date(Date.now() + 32 * 3600_000).toISOString().slice(0, 10);
  const doctors = await json('/consult/doctors', { token: elder.token });
  const doctorId = doctors.items[0].id;
  const slots = await json('/consult/slots?doctorId=' + doctorId + '&date=' + tomorrow, { token: elder.token });
  const appointment = await json('/consult/appointments', {
    token: elder.token, body: { slotId: slots.items[0].id, symptom: '合成测试：复诊安排' },
  });
  const no = appointment.appointmentNo;
  await click('.m-back');
  await click('.m-back');
  await click('[data-to=consultList]');
  await body('待确认');
  await click('[data-no="' + no + '"]');
  await click('[data-to=consultReschedule]');
  await fill('[data-care-form=consult-reschedule-date] input', tomorrow);
  await click('[data-care-form=consult-reschedule-date] [type=submit]');
  await fill('[data-care-form=consult-reschedule] select', slots.items[1].id);
  await fill('[data-care-form=consult-reschedule] [name=note]', '隔离演示改约');
  await click('[data-care-form=consult-reschedule] [type=submit]');
  await body('隔离演示改约');
  assert.equal((await json('/consult/appointments/' + no, {token: elder.token})).slotId, slots.items[1].id);
  await image('r17_问诊改约');

  await send('Page.navigate', { url: origin + '/?demo=home&role=village' });
  await see('.vg-metrics');
  await click('[data-tab=villageMe]');
  await click('[data-act=logout]');
  await until(() => evaluate('location.hash==="#login"'), 'logout');
  await send('Page.reload');
  await until(() => evaluate('location.hash==="#login" && !location.search.includes("demo=")'), 'reload after logout');
  assert.deepEqual(exceptions, []);
  console.log('R17 verified: five tabs, real statistics, materials, receipt and closure, verified emergency, rescheduling and logout reload.');
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => { ws?.close(); for (const proc of children) proc.kill(); });
