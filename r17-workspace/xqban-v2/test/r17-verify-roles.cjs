'use strict';
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { runInNewContext } = require('node:vm');
const { DatabaseSync } = require('node:sqlite');
const workspace = process.env.XQB_R17_WORKSPACE || (existsSync(join(__dirname,'xqban-demo')) ? __dirname : join(__dirname,'..','..'));
const output = process.env.XQB_R17_ARTIFACTS || join(workspace,'artifacts');
const base = 'http://127.0.0.1:8144/api/v1';
const frontend = 'http://127.0.0.1:8143';
const children = [];
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
function start(command, args, cwd, environment = {}) {
  const child = spawn(command, args, { cwd, windowsHide: true, stdio: 'ignore', env: { ...process.env, ...environment } });
  children.push(child);
}
async function waitFor(check, name) {
  for (let i = 0; i < 100; i++) {
    const result = await check().catch(() => false);
    if (result) return result;
    await pause(130);
  }
  throw new Error('等待超时 ' + name);
}
async function request(path, token, body) {
  const response = await fetch(base + path, { method: body ? 'POST' : 'GET',
    headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  const result = await response.json();
  assert.equal(result.code, 0, path + ' ' + result.message);
  return result.data;
}
let websocket;
async function main() {
  mkdirSync(output,{recursive:true});
  const scratch = mkdtempSync(join(tmpdir(),'xqb-r17data-'));
  const databasePath = join(scratch,'verification.sqlite');
  const fixtures = {};
  start(process.execPath, ['server.js'], join(workspace,'xqban-demo'), { PORT:'8143',XQB_BIND_HOST:'127.0.0.1' });
  start(process.execPath, ['server/server.js'], join(workspace,'xqban-v2'), {
    PORT:'8144',XQB_BIND_HOST:'127.0.0.1',XQB_DEMO_LOGIN:'1',XQB_DB:databasePath,NODE_ENV:'development',
    XQB_MASTER_KEY:require('node:crypto').randomBytes(32).toString('base64'),XQB_UPLOAD_DIR:join(scratch,'uploads'),
  });
  await waitFor(() => request('/health'), 'V2');
  const control = (await request('/auth/login', null, { phone: '13800000001' })).token;
  const users = await request('/demo/users?pageSize=50',control);
  const graph = await request('/demo/elder-graph',control);
  const actorById = {};
  const fixtureAccounts = new DatabaseSync(databasePath,{readOnly:true});
  const readPhone = fixtureAccounts.prepare('SELECT phone FROM app_user WHERE id=?');
  for (const user of users.items) {
    const actor = await request('/demo/switch',control,{userId:user.id});
    const self = await request('/auth/whoami',actor.token);
    assert.equal(self.id,user.id);
    assert.equal(self.role,user.role);
    const loggedIn = await request('/auth/login',null,{phone:readPhone.get(user.id).phone,
      password:process.env.XQB_TEST_PASSWORD || 'xqban@2026'});
    const identity = await request('/auth/whoami',loggedIn.token);
    assert.equal(identity.id,user.id);
    assert.equal(identity.role,user.role);
    actorById[user.id] = loggedIn.token;
  }
  fixtureAccounts.close();
  assert.equal(users.total,Object.keys(actorById).length);
  writeFileSync(join(output,'r17_全部演示用户关系.json'), JSON.stringify({
    environment:'隔离演示库，通过 HTTP 登录和身份切换核对',
    allUsers:users.items, allElders:graph.elders, familyRelations:graph.families, responsibleStaff:graph.careTeam,
    withoutAccount:graph.elders.filter(e => !users.items.some(u => u.elderId === e.id)).map(e => e.id),
    unlinkedFamilies:users.items.filter(u => u.role === 'family' && !graph.families.some(f => f.userId === u.id)).map(u => u.id),
  },null,2));
  const profile = mkdtempSync(join(tmpdir(),'xqb-r17roles-'));
  start(process.env.XQB_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',[
    '--headless=new','--disable-gpu','--autoplay-policy=no-user-gesture-required','--remote-debugging-port=48441','--window-size=860,1080','--user-data-dir='+profile,'about:blank',
  ],workspace);
  const target = await waitFor(() => fetch('http://127.0.0.1:48441/json/list').then(r=>r.json())
    .then(rows=>rows.find(t=>t.type==='page')), 'Chrome');
  websocket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{websocket.onopen=resolve; websocket.onerror=reject;});
  let last = 0;
  const pending = new Map(), errors = [];
  websocket.onmessage = ({data}) => {
    const response = JSON.parse(data);
    if (pending.has(response.id)) { pending.get(response.id)(response); pending.delete(response.id); }
    if (response.method === 'Runtime.exceptionThrown') errors.push(response.params.exceptionDetails.exception?.description);
    if (response.method === 'Page.javascriptDialogOpening') cdp('Page.handleJavaScriptDialog',{accept:true});
  };
  function cdp(method, params = {}) {
    return new Promise(resolve => {
      const id = ++last;
      pending.set(id,resolve);
      websocket.send(JSON.stringify({id,method,params}));
    });
  }
  async function evalJS(expression) {
    const response = await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if (response.result?.exceptionDetails) throw new Error(response.result.exceptionDetails.exception?.description || expression);
    return response.result?.result?.value;
  }
  const sel = selector => 'document.querySelector(' + JSON.stringify(selector) + ')';
  const exists = selector => waitFor(()=>evalJS('!!'+sel(selector)),selector);
  const click = async selector => { await exists(selector); await evalJS(sel(selector)+'.click()'); };
  const fill = async (selector,value) => { await exists(selector); await evalJS(sel(selector)+'.value='+JSON.stringify(value)); };
  const body = word => waitFor(()=>evalJS('document.querySelector(".m-body")?.innerText.includes('+JSON.stringify(word)+')'),word);
  const actor = id => waitFor(()=>evalJS('window.XQB_APP?.API.getV2User()?.id==='+JSON.stringify(id)),id);
  const shot = async file => {
    await evalJS('window.scrollTo(0,0)');
    await pause(1700);
    const clip = await evalJS('(()=>{const r=document.querySelector("#phone").getBoundingClientRect();return {x:r.left+scrollX,y:r.top+scrollY,width:r.width,height:r.height,scale:1.2}})()');
    const capture = await cdp('Page.captureScreenshot',{format:'png',clip,captureBeyondViewport:true});
    assert.ok(capture.result?.data);
    writeFileSync(join(output,file),Buffer.from(capture.result.data,'base64'));
  };
  await cdp('Runtime.enable');
  await cdp('Page.enable');
  await cdp('Page.addScriptToEvaluateOnNewDocument',{source:'localStorage.setItem("xqban.v2base",'+JSON.stringify(base)+')'});
  await cdp('Page.navigate',{url:frontend+'/?role=village'});
  await actor('U1003');
  await click('[data-view=elder]');
  await click('#demoConsoleOpen');
  await body('账号列表');
  await fill('[name=role]', 'family');
  await fill('[name=q]', '张建国');
  await fill('[name=elderId]', 'SQ1002');
  await click('[data-care-form=demo-filter] [type=submit]');
  await body('马改过的家庭与责任团队');
  await exists('[data-user-id=U1013]');
  assert.equal(await evalJS('document.querySelectorAll("[data-act=demo-switch]").length'),1);
  await shot('r17_演示账号与家庭关系.png');
  await click('[data-user-id=U1013]');
  await actor('U1013');
  await body('家庭照护');
  await exists('[aria-label="切换老人"] [data-elder-id=SQ1002]');
  await cdp('Page.reload');
  await actor('U1013');
  await click('#demoConsoleOpen');
  await fill('[name=role]', 'elder');
  await fill('[name=q]', '马改过');
  await click('[data-care-form=demo-filter] [type=submit]');
  await click('[data-user-id=U1014]');
  await actor('U1014');
  assert.match(await evalJS('location.hash'), /home/);
  assert.ok(!await evalJS('location.search.includes("role=")'));
  const switchTo = async (id, name) => {
      await click('#demoConsoleOpen');
      await fill('[data-care-form=demo-filter] [name=q]',name);
      await click('[data-care-form=demo-filter] [type=submit]');
      await click('[data-user-id=' + id + ']');
      await actor(id);
  };
  if (process.argv.includes('--family')) {
    const familyPage = async () => {
      await click('[data-tab=services]');
      await click('[data-to=family]');
      await click('[data-to=familyLinks]');
    };
    await familyPage();
    await click('[data-care-form=family-link-issue] [type=submit]');
    await exists('.family-invite-code');
    const code = await evalJS(sel('.family-invite-code') + '.textContent.trim()');
    await switchTo('U1015','王晓兰');
    await click('.m-body [data-to=familyLinks]');
    await fill('[name=code]',code);
    await click('[data-care-form=family-link-claim] [type=submit]');
    await body('等待老人确认');
    await switchTo('U1014','马改过');
    await familyPage();
    await click('[data-act=family-link-decide][data-choice=confirm]');
    await body('关系已确认');
    await switchTo('U1015','王晓兰');
    await click('.m-body [data-to=familyLinks]');
    await click('.m-body [data-to=authNeed]');
    await fill('[data-care-form=family-auth-apply] [name=scope]','HEALTH_VIEW');
    await click('[data-care-form=family-auth-apply] [type=submit]');
    await body('待确认');
    const requests = await request('/authorizations/requests',actorById.U1014);
    await request('/authorizations/requests/' + requests.items[0].id + '/decide',actorById.U1014,{decision:'approve'});
    await click('[data-act=phone-home]');
    await click('[data-tab=familyCare]');
    await body('近期问诊预约');
    await shot('r17_家属授权后的关怀日历.png');
    console.log('R17.3 PASS. invitation through browser, verified relationship, scope request, elder consent and scoped care calendar.');
  }
  if (process.argv.includes('--orders')) {
    const o = await request('/orders',actorById.U1004,{elderId:'SQ1001',itemCode:'MED_REIMB',application:{
      applicantName:'测试家属',contactPhone:'13800000004',visitPlace:'测试就医机构',visitDate:'2026-11-01',expense:120,
    }});
    await request('/orders/' + o.orderNo + '/accept',actorById.U1003,{});
    const {items:materials} = await request('/orders/' + o.orderNo + '/need-materials',actorById.U1003,{missing:['补交原始票据']});
    const inbox = await request('/notifications/mine',actorById.U1004);
    const notice = inbox.items.find(n=>n.ref===o.orderNo && n.template==='order_need_materials');
    fixtures.order = o.orderNo;
    fixtures.message = notice.id;
    assert.ok(notice);
    assert.ok((await request('/notifications/mine',actorById.U1001)).items.some(n=>n.ref===o.orderNo && n.template==='order_need_materials'));
    assert.ok(!(await request('/notifications/mine',actorById.U1015)).items.some(n=>n.ref===o.orderNo));
    await switchTo('U1004','张海燕');
    await click('[data-tab=familyMe]');
    await click('.m-body [data-to=workMessages]');
    await click('.m-body button[data-to=messageDetail][data-vquery="id=' + notice.id + '"]');
    await body(o.orderNo);
    assert.ok((await request('/notifications/mine/' + notice.id,actorById.U1004)).readAt);
    await click('.m-body [data-to=orderDetail]');
    await body(o.orderNo);
    await click('.m-back');
    await body('查看相关业务');
    await shot('r17_办事消息详情.png');
    console.log('R17.4 PASS. one family application, actual village acceptance and material request, elder and family receive the same order ID, unrelated family excluded, browser deep link and read persistence.');
    const order = '/orders/' + o.orderNo;
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jFXkAAAAASUVORK5CYII=';
    const proof = await request('/evidence/upload',actorById.U1004,{orderNo:o.orderNo,requestItemId:materials[0].id,
      mime:'image/png',dataBase64:png});
    await request('/evidence/'+proof.evidenceId+'/verify',actorById.U1003,{});
    await request(order+'/materials-complete',actorById.U1003,{});
    const {items:[target]} = await request(order+'/handoff-targets',actorById.U1003);
    const handoff = await request(order+'/handoffs',actorById.U1003,{toOrg:target.org,note:'隔离验收申请转交'});
    assert.equal(handoff.status,'pending');
    await switchTo('U1012','马欣');
    await click('[data-care-form=office-handoff][data-id="'+handoff.id+'"] [type=submit]');
    await body(o.orderNo);
    const {items:received} = await request('/handoffs',actorById.U1012);
    assert.equal(received.find(task=>task.id===handoff.id).status,'accepted');
    await click('.m-body [data-to=receiptRegister]');
    await exists('[data-care-form=village-register-receipt]');
    const resultFile = await request('/evidence/upload',actorById.U1012,{orderNo:o.orderNo,material:'隔离环境回执测试附件',
      type:'receipt',mime:'image/png',dataBase64:png});
    const {receiptId} = await request(order+'/receipts',actorById.U1012,{source:'隔离验收',bizNo:'R17-TEST-001',
      result:'success',evidenceId:resultFile.evidenceId});
    await request('/receipts/'+receiptId+'/verify',actorById.U1012,{note:'已核对测试回执'});
    assert.equal((await request(order+'/complete',actorById.U1012,{resultSource:'official',businessConclusion:'success',
      evidenceId:resultFile.evidenceId})).platformState,'done');
    const finalResult = await request(order+'/progress',actorById.U1001);
    assert.equal(finalResult.order.officialReceipt.id,receiptId);
    assert.equal(finalResult.confirmation,null);
    const {confirmation} = await request(order+'/confirm-result',actorById.U1001,{});
    assert.equal(confirmation.actorId,'U1001');
    const familyResult = await request(order+'/progress',actorById.U1004);
    assert.equal(familyResult.order.platformState,'done');
    assert.equal(familyResult.confirmation.actorId,'U1001');
    console.log('R17.4 HTTP PASS. Same order through upload, verification, township acknowledgment, verified fixture receipt, completion and separate elder confirmation.');
  }
  if (process.argv.includes('--medical')) {
    await switchTo('U1005','李建国');
    const date = new Date(Date.now()+32*3600_000).toISOString().slice(0,10);
    await click('.m-body [data-to=doctorSlots]');
    await fill('[data-care-form=doctor-slot-date] [name=date]',date);
    await click('[data-care-form=doctor-slot-date] [type=submit]');
    await exists('[data-care-form=doctor-slot-publish] [name=capacity]');
    await fill('[data-care-form=doctor-slot-publish] [name=capacity]','6');
    await click('[data-care-form=doctor-slot-publish] [type=submit]');
    await body('已约 0 / 6');
    const {items:slots} = await request('/consult/slots?doctorId=U1005&date='+date,actorById.U1004);
    if (slots.length>1) {
      const own = await request('/consult/appointments',actorById.U1001,{slotId:slots[1].id,symptom:'隔离验收本人预约'});
      assert.equal((await request('/consult/appointments/'+own.appointmentNo,actorById.U1005)).elderName,'张桂英');
      console.log('R17.5 HTTP PASS. The elder booked directly and the assigned doctor saw the same appointment.');
    }
    const {appointmentNo:no} = await request('/consult/appointments',actorById.U1004,{elderId:'SQ1001',slotId:slots[0].id,symptom:'隔离验收问诊问题'});
    fixtures.appointment = no;
    fixtures.date = date;
    await click('.m-back');
    await click('.m-body [data-tab=staffTasks]');
    await click('[data-act=consult-detail][data-no="' + no + '"]');
    await click('[data-act=confirm-consult]');
    await fill('[data-care-form=consult-complete] [name=note]','示例接诊记录已登记');
    await click('[data-care-form=consult-complete] [type=submit]');
    await fill('[data-care-form=health-followup-plan] [name=dueDate]',date);
    await fill('[data-care-form=health-followup-plan] [name=purpose]','核对本次就诊后续反馈');
    await click('[data-care-form=health-followup-plan] [type=submit]');
    await fill('[data-care-form=health-followup-complete] textarea','隔离验收随访已完成');
    await click('[data-care-form=health-followup-complete] [type=submit]');
    await body('隔离验收随访已完成');
    const {items:[record]} = await request('/health/followups?elderId=SQ1001',actorById.U1004);
    fixtures.followup = record.id;
    assert.equal(record.appointmentNo,no);
    assert.equal((await request('/health/followups/' + record.id,actorById.U1001)).outcome,'隔离验收随访已完成');
    assert.equal((await fetch(base+'/health/followups/' + record.id, {headers:{Authorization:'Bearer '+actorById.U1015}})).status,403);
    await shot('r17_村医随访结果.png');
    console.log('R17.5 PASS. doctor published slot, authorized family booked, doctor accepted and recorded consultation and follow-up, elder saw result and unrelated family was denied.');
    if (process.argv.includes('--nursing')) {
      await click('.m-back');
      await fill('[data-care-form=nursing-plan] [name=dates]',date);
      await fill('[data-care-form=nursing-plan] [name=suggestion]','隔离验收护理建议');
      await fill('[data-care-form=nursing-plan] [name=checklist]','登记上门到访');
      await click('[data-care-form=nursing-plan] [type=submit]');
      await body('护理建议与执行清单');
      const {items:[task]} = await request('/care/tasks',actorById.U1005);
      fixtures.nursing = task.id;
      const action = name => '[data-care-form=nursing-transition]:has([value='+name+'])';
      await switchTo('U1011','陈秋兰');
      await click('.m-body [data-to=careTasks]');
      await click('.m-body [data-to=careTask]');
      await click(action('accept')+' [type=submit]');
      await click(action('start')+' [type=submit]');
      await fill(action('report')+' textarea','隔离测试异常');
      await click(action('report')+' [type=submit]');
      await body('待村医处置');
      await switchTo('U1005','李建国');
      await click('.m-body [data-to=careTasks]');
      await click('.m-body [data-to=careTask]');
      await fill(action('resolve')+' textarea','隔离测试处置安排');
      await click(action('resolve')+' [type=submit]');
      await body('隔离测试处置安排');
      await switchTo('U1011','陈秋兰');
      await click('.m-body [data-to=careTasks]');
      await click('.m-body [data-to=careTask]');
      await click(action('complete')+' [name=checked]');
      await fill(action('complete')+' textarea','隔离验收护理记录');
      await click(action('complete')+' [type=submit]');
      await body('隔离验收护理记录');
      await shot('r17_护理任务及异常处置.png');
      for (const id of ['U1001','U1004']) assert.equal((await request('/care/tasks/'+task.id,actorById[id])).outcome,'隔离验收护理记录');
      assert.equal((await fetch(base+'/care/tasks/'+task.id,{headers:{Authorization:'Bearer '+actorById.U1015}})).status,403);
      console.log('R17.6 PASS. Nursing plan, nurse acceptance and start, exception, doctor resolution, completion and authorized household access.');
    }
  }
  if (process.argv.includes('--outreach')) {
    const readNotice = async (actorId,template,ref) => {
      const {items} = await request('/notifications/mine',actorById[actorId]);
      const notice = items.find(n=>n.template===template && (!ref || n.ref===ref));
      assert.ok(notice,template+' for '+actorId);
      await evalJS('window.XQB_APP.go("workMessages")');
      await click('.m-body [data-to=messageDetail][data-vquery="id='+notice.id+'"]');
      await click('.m-body .btn[data-act=village-nav]');
      return notice.ref;
    };
    await switchTo('U1001','张桂英');
    await evalJS('window.XQB_APP.go("familyCare")');
    await fill('[data-care-form=care-checkin] input','隔离验收报平安');
    await click('[data-care-form=care-checkin] [type=submit]');
    await body('本人已报平安');
    const once = await request('/care/checkin',actorById.U1001,{note:'重复提交'});
    fixtures.checkin = once.id;
    const today = await request('/care/today?elderId=SQ1001',actorById.U1004);
    assert.equal(today.checkin.id,once.id);
    assert.equal(today.checkin.note,'隔离验收报平安');

    await switchTo('U1003','王会计');
    await click('[data-tab=villageResidents]');
    await click('[data-to=residentDetail][data-vquery="id=SQ1001"]');
    await click('[data-to=policyOutreach]');
    await fill('[data-care-form=policy-send] [name=title]','隔离验收医保通知');
    await fill('[data-care-form=policy-send] [name=sourceOrg]','隔离测试用发布机构');
    await fill('[data-care-form=policy-send] [name=sourceUrl]','https://www.nhsa.gov.cn/');
    await fill('[data-care-form=policy-send] [name=itemCode]','MED_REIMB');
    await fill('[data-care-form=policy-send] [name=note]','隔离验收送达记录');
    await click('[data-care-form=policy-send] [type=submit]');
    await body('本人查看状态');
    const {items:[policy]} = await request('/policy-outreach',actorById.U1003);
    fixtures.policy = policy.id;
    assert.equal(policy.readAt,null);
    await switchTo('U1004','张海燕');
    await readNotice('U1004','policy_outreach',policy.id);
    await click('[data-to=itemDetail]');
    await body('医保报销');
    await click('.m-back');
    await click('[data-care-form=policy-read] [type=submit]');
    assert.equal((await request('/policy-outreach/'+policy.id,actorById.U1003)).readAt,null);
    await switchTo('U1001','张桂英');
    await readNotice('U1001','policy_outreach',policy.id);
    await click('[data-care-form=policy-read] [type=submit]');
    await shot('r17_政策通知及事项跳转.png');
    assert.ok((await request('/policy-outreach/'+policy.id,actorById.U1003)).readAt);
    assert.equal((await fetch(base+'/policy-outreach/'+policy.id,{headers:{Authorization:'Bearer '+actorById.U1015}})).status,403);
    await cdp('Page.navigate',{url:frontend+'/#home'});
    await click('[data-act=rescue-start]');
    const {items:notices} = await request('/notifications/mine',actorById.U1005);
    const event = notices.find(n=>n.template==='emergency_notify').ref;
    fixtures.emergency = event;
    assert.equal((await request('/emergencies/'+event,actorById.U1004)).event.id,event);
    await switchTo('U1005','李建国');
    await readNotice('U1005','emergency_notify',event);
    await click('[data-act=emergency-ack]');
    await body('李建国');
    assert.equal((await request('/emergencies/'+event,actorById.U1001)).event.responder,'李建国');
    await switchTo('U1003','王会计');
    await readNotice('U1003','emergency_notify',event);
    await fill('[data-care-form=emergency-close] textarea','隔离验收回访记录');
    await click('[data-care-form=emergency-close] [type=submit]');
    await body('隔离验收回访记录');
    assert.equal((await request('/emergencies/'+event,actorById.U1004)).event.status,'closed');
    assert.equal((await fetch(base+'/emergencies/'+event,{headers:{Authorization:'Bearer '+actorById.U1015}})).status,403);
    await shot('r17_紧急事件真实状态.png');
    console.log('R17.7 PASS. Elder check-in, authorized outreach and independent read receipts, associated item navigation, emergency acknowledged by doctor and closed by village.');
  }
  if (process.argv.includes('--inventory')) {
    const source = readFileSync(join(workspace,'xqban-demo','js','app.js'),'utf8');
    const historic = readFileSync(join(workspace,'xqban-v2','app.base.js'),'utf8');
    const extract = data => [...new Set([...data.matchAll(/PAGES\.(\w+)\s*=/g)].map(m=>m[1]))].sort();
    const original = extract(historic);
    const current = extract(source);
    assert.equal(original.length,42);
    assert.deepEqual(original.filter(page=>!current.includes(page)),[]);
    const routingBlock = source.slice(source.indexOf('  const ELDER_ONLY'),source.indexOf('  let route = '));
    const {ELDER_ONLY,ROLE_PAGES,PUBLIC} = runInNewContext(routingBlock+'\n;({ELDER_ONLY,ROLE_PAGES,PUBLIC})');
    const identities = {
      elder:['U1001','张桂英','services'],family:['U1004','张海燕','familyHome'],
      doctor:['U1005','李建国','staffHome'],nurse:['U1011','陈秋兰','nurseHome'],
      village:['U1003','王会计','villageHome'],agent:['U1002','刘小军','officeHome'],
    };
    const owner = page => {
      if (PUBLIC.includes(page)) return 'public';
      if (['careTask','doctorSlots','followupDetail','followupList','staffMe','staffSchedule'].includes(page)) return 'doctor';
      if (['progress','messageDetail','villageAudit','materialReview','receiptRegister','policyOutreach','policyNotice','emergencyDetail'].includes(page)) return 'village';
      if (ELDER_ONLY.includes(page)) return 'elder';
      return Object.keys(identities).find(role=>ROLE_PAGES[role]?.includes(page)) || 'elder';
    };
    const params = {
      catalog:{category:'health'},itemDetail:{code:'MED_REIMB',category:'medical'},itemApply:{code:'MED_REIMB',category:'medical'},
      orderDetail:{no:fixtures.order},progress:{no:fixtures.order},materialReview:{no:fixtures.order},receiptRegister:{no:fixtures.order},
      villageAudit:{no:fixtures.order},consultDetail:{no:fixtures.appointment},consultReschedule:{no:fixtures.appointment,date:fixtures.date},
      doctorProfile:{id:'U1005'},doctorSlots:{date:fixtures.date},followupDetail:{id:fixtures.followup},careTask:{id:fixtures.nursing},
      emergencyDetail:{id:fixtures.emergency},policyNotice:{id:fixtures.policy},checkinRecord:{id:fixtures.checkin},
      residentDetail:{id:'SQ1001'},messageDetail:{id:fixtures.message},signVideo:{video:'pension'},
      authNeed:{elderId:'SQ1001',scope:'HEALTH_VIEW'},pick:{kind:'family'},
    };
    const expectations = {
      home:[/乡亲办/,/紧急呼叫/],services:[/服务大厅/,/远程问诊/],catalog:[/事项办理/,/远程问诊/],
      itemDetail:[/事项详情/,/医保报销/],orderDetail:[/办理详情/,/医保报销/],consult:[/预约村医/,/可约时段/],
      consultDetail:[/预约详情/,/隔离验收问诊问题/],familyCare:[/今日关怀/,/服务日历/],
      workMessages:[/消息与通知/,/消息与通知/],careTask:[/护理任务详情/,/已完成/],
      followupDetail:[/随访记录/,/隔离验收随访已完成/],staffHome:[/村医工作台/,/李建国/],
      nurseHome:[/护理台/,/陈秋兰/],messageDetail:[/消息详情/,/紧急求助通知/],
      policyNotice:[/政策通知详情/,/隔离验收医保通知/],villageHome:[/村级工作台/,/王会计/],
      officeHome:[/经办工作台/,/代办员/],checkinRecord:[/报平安记录/,/本人已报平安/],
      emergencyDetail:[/响应详情/,/紧急求助/],signVideo:[/手语视频/,/养老金认证/],
    };
    const rows = [];
    const visit = (name,p) => evalJS('window.XQB_APP.go('+JSON.stringify(name)+','+JSON.stringify(p||{})+')');
    const state = () => evalJS('({route:window.XQB_APP?.route?.name,title:document.querySelector(".m-nav-title,.vn-mode")?.innerText.trim(),'
      +'body:document.querySelector(".m-body")?.innerText.trim().slice(0,200)})');
    const routed = expected => waitFor(async()=> (await state()).route===expected,expected);
    await switchTo('U1001','张桂英');
    await click('[data-tab=services]');
    await click('.m-body [data-svc=clinic]');
    await body('远程问诊');
    await click('.m-body [data-act=catalog-item]');
    await routed('consult');
    await body('查看可约时段');
    await click('.m-back');
    await routed('catalog');
    await click('.m-back');
    await routed('services');
    await click('.m-body [data-svc=policy]');
    await click('.m-back');
    await routed('services');
    console.log('Navigation PASS. Service hall → health catalog → item → catalog → service hall, and policy → service hall.');
    for (const video of ['pension','rescue','family']) {
      await visit('signVideo',{video});
      await waitFor(()=>evalJS('document.querySelector(".sign-player")?.readyState>=1'),'video '+video);
      const duration = await evalJS('document.querySelector(".sign-player").duration');
      assert.ok(Number.isFinite(duration) && duration>0);
      await evalJS('(()=>{const video=document.querySelector(".sign-player");video.muted=true;return video.play()})()');
      await waitFor(()=>evalJS('document.querySelector(".sign-player")?.currentTime>0.1'),'playing '+video);
    }
    console.log('Media PASS. Playback advanced in Chrome for all three distinct sign-language sources.');
    const villageInbox = await request('/notifications/mine',actorById.U1003);
    params.messageDetail.id = villageInbox.items.find(row=>row.ref===fixtures.emergency).id;
    for (const [role,[id,name,root]] of Object.entries(identities)) {
      await switchTo(id,name);
      for (const page of current.filter(page=>owner(page)===role)) {
        const parent = page==='about' && role==='elder' ? 'me' : root;
        await visit(parent);
        await routed(parent);
        const currentErrors = errors.length;
        if (page==='about' && role==='elder') await click('.m-body [data-to=about]');
        else await visit(page,params[page]);
        await pause(110);
        const snapshot = await state();
        let back = null, backTo = null;
        const alias = page==='ssPensionCert' && snapshot.route==='itemDetail' && /养老待遇资格认证/.test(snapshot.body || '');
        if (page!==parent && (snapshot.route===page || alias) && await evalJS('!!document.querySelector(".m-back")')) {
          await click('.m-back');
          for (let attempt=0;attempt<8;attempt++) {
            backTo = (await state()).route;
            if (backTo===parent) break;
            await pause(130);
          }
          back = backTo===parent;
        }
        const binding = expectations[page];
        rows.push({page,role,params:params[page]||{},historical:original.includes(page),routeMatches:snapshot.route===page || alias,canonicalAlias:alias?snapshot.route:undefined,
          title:snapshot.title,body:snapshot.body,back,backTo,source:parent,
          semanticMatch:binding ? binding[0].test(snapshot.title) && binding[1].test(snapshot.body) : null,
          clientErrors:errors.slice(currentErrors)});
      }
    }
    for (const page of PUBLIC) {
      await cdp('Page.navigate',{url:frontend+'/?demo='+page});
      await waitFor(()=>evalJS('window.XQB_APP?.route?.name==='+JSON.stringify(page)),page);
      const snapshot = await state();
      rows.push({page,role:'public',historical:original.includes(page),routeMatches:snapshot.route===page,title:snapshot.title,body:snapshot.body,back:null,clientErrors:[]});
    }
    assert.equal(rows.length,current.length);
    const db = new DatabaseSync(databasePath,{readOnly:true});
    const find = (sql,id) => db.prepare(sql).get(id);
    const storage = {
      order:find('SELECT no,platform_state FROM service_order WHERE no=?',fixtures.order),
      appointment:find('SELECT appointment_no,status FROM consult_appointment WHERE appointment_no=?',fixtures.appointment),
      followup:find('SELECT id,state FROM health_followup WHERE id=?',fixtures.followup),
      care:find('SELECT t.id,t.state,COUNT(l.id) AS events FROM nursing_task t JOIN nursing_task_log l ON l.task_id=t.id WHERE t.id=? GROUP BY t.id',fixtures.nursing),
      checkin:find('SELECT id,service_day FROM care_checkin WHERE id=?',fixtures.checkin),
      emergency:find('SELECT id,status FROM emergency_event WHERE id=?',fixtures.emergency),
      policy:find('SELECT recipient_id AS id, COUNT(*) AS readers FROM village_policy_read WHERE recipient_id=? GROUP BY recipient_id',fixtures.policy),
    };
    db.close();
    assert.equal(storage.care.events,6);
    assert.equal(storage.policy.readers,2);
    assert.equal(storage.emergency.status,'closed');
    const metrics = {
      historicalKept:original.length,
      reachable:rows.filter(row=>row.routeMatches).length,
      nonEmptyTitleAndBody:rows.filter(row=>row.title && row.body).length,
      testedBack:rows.filter(row=>row.back!==null).length,
      backPassed:rows.filter(row=>row.back).length,
      semanticTitleChecks:rows.filter(row=>typeof row.semanticMatch==='boolean').length,
      semanticTitlePassed:rows.filter(row=>row.semanticMatch).length,
      inventoryTotal:current.length,
    };
    writeFileSync(join(output,'R17.8-浏览器回归.json'),JSON.stringify({metrics,storage,rows},null,2));
    console.log('R17.8 Inventory '+JSON.stringify(metrics));
    for (const row of rows.filter(r=>!r.routeMatches || !r.title || !r.body || r.back===false || r.semanticMatch===false || r.clientErrors.length)) {
      console.log('Inventory exception',row.page,row.role,row.routeMatches,row.title,row.body,row.back,row.backTo,row.semanticMatch,row.clientErrors);
    }
  }
  assert.deepEqual(errors,[]);
  console.log('R17.2 PASS. ' + users.total + ' demo accounts via HTTP, ' + graph.elders.length + ' elder files, ' +
    graph.families.length + ' relations. Browser verified graph filter, second family and second elder, and identity persistence after refresh.');
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>{websocket?.close();for(const child of children)child.kill();});
