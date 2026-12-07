/**
 * V2.2 第三批：六入口 / 未接 / 候诊 / 回访 / 通知
 */
const BASE = process.env.BASE || 'http://localhost:8013/api/v1';
let pass = 0, fail = 0;
const out = [];
const rec = (ok, n, d = '') => { ok ? pass++ : fail++; out.push(`${ok ? '✓' : '✗'} ${n}${d ? ' :: ' + d : ''}`); };

async function raw(method, path, body, token) {
  const r = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, json: await r.json().catch(() => ({})) };
}
const login = async (phone) => (await raw('POST', '/auth/login', { phone, password: 'xqban@2026' })).json.data;

async function main() {
  const elderL = await login('13800000001');
  const villageL = await login('13800000003');
  const familyL = await login('13800000004');
  const doctorL = await login('13800000005');   // 李建国：值班且空闲
  const doctor2L = await login('13800000006');  // 邓小军：值班但忙线

  const elder = elderL.token, village = villageL.token, family = familyL.token;
  const doctor = doctorL.token, doctor2 = doctor2L.token;

  // ---------- 1. 六入口返回不同流程 ----------
  {
    const fam = (await raw('GET', '/contacts/resolve?service=FAMILY', null, elder)).json.data;
    const clin = (await raw('GET', '/contacts/resolve?service=CLINIC', null, elder)).json.data;
    const cert = (await raw('GET', '/contacts/resolve?service=CERT', null, elder)).json.data;
    const sub = (await raw('GET', '/contacts/resolve?service=SUBSIDY', null, elder)).json.data;
    const pol = (await raw('GET', '/contacts/resolve?service=POLICY', null, elder)).json.data;
    const res = (await raw('GET', '/contacts/resolve?service=RESCUE', null, elder)).json.data;

    rec(fam.mode === 'select' && fam.candidates.every((c) => c.type === 'family'), '亲情连线：只给已验证家属');
    rec(clin.mode === 'select' && clin.candidates.every((c) => c.type === 'doctor'), '远程问诊：只给值班村医');
    rec(cert.candidates[0] && cert.candidates[0].label === '社保负责人', '社保匹配社保联络员', cert.candidates[0] && cert.candidates[0].label);
    rec(!sub.candidates.length && sub.fallback === 'dispatch_queue', '民政无岗时转待分派', sub.fallback);
    rec(pol.mode === 'broadcast' && pol.candidates.length === 0, '政策播报：不发起通话');
    rec(res.mode === 'broadcast' && res.hotline.tel === '120', '紧急呼叫：多方 + 120 直拨');
    rec(clin.candidates.length === 1 && clin.candidates[0].name === '李建国', '忙线村医不参与问诊匹配');
  }

  // ---------- 2. 家属拒接：未接通 + 待通知 ----------
  {
    const fam = (await raw('GET', '/contacts/family', null, elder)).json.data.items[0];
    const c = (await raw('POST', '/calls', { targetType: 'family', targetId: fam.id }, elder)).json.data;
    const reject = (await raw('POST', `/calls/${c.sessionId}/respond`, { accept: false }, family)).json.data;
    rec(reject.status === 'rejected', '家属拒接 → rejected');

    const c2 = (await raw('POST', '/calls', { targetType: 'family', targetId: fam.id }, elder)).json.data;
    const missed = (await raw('POST', `/calls/${c2.sessionId}/missed`, {}, elder)).json.data;
    rec(missed.status === 'missed' && missed.notified === true, '超时未接 → missed + 生成通知记录');
    rec(missed.gateway === 'not_configured', '未配置网关时如实标注', missed.gateway);
  }

  // ---------- 3. 候诊：忙线不能接诊，空闲可接，且不可重复 ----------
  {
    const q = (await raw('POST', '/consultations/queue', { note: '头晕' }, elder)).json.data;
    rec(q.status === 'waiting' && q.queueId, '老人进入候诊队列', `#${q.position}`);

    const busy = await raw('POST', `/consultations/${q.queueId}/accept`, {}, doctor2);
    rec(busy.status === 409, '忙线村医不能接诊', `[${busy.status}] ${busy.json.message}`);

    const ok = (await raw('POST', `/consultations/${q.queueId}/accept`, {}, doctor)).json.data;
    rec(ok.status === 'accepted' && ok.doctor === '李建国', '空闲村医接诊成功');

    const again = await raw('POST', `/consultations/${q.queueId}/accept`, {}, doctor);
    rec(again.status === 409, '同一候诊不可重复接诊', `[${again.status}]`);

    const meQ = (await raw('GET', '/consultations/queue/me', null, elder)).json.data;
    rec(meQ.items.some((x) => x.status === 'accepted'), '老人可查自己的候诊状态');
  }

  // ---------- 4. 紧急：无人接警可升级，接警后可回访 ----------
  {
    const ev = (await raw('POST', '/emergencies', { level: 'critical' }, elder)).json.data;

    const esc0 = await raw('POST', `/emergencies/${ev.eventId}/escalate`, {}, village);
    rec(esc0.status === 200 && esc0.json.data.status === 'upgraded', '无人接警时可直接升级');

    const follow0 = await raw('POST', `/emergencies/${ev.eventId}/follow-up`, { note: '已联系' }, village);
    rec(follow0.status === 200, '升级后可回访');

    // 新建一个事件，接警后回访；空备注必须拒绝
    const ev2 = (await raw('POST', '/emergencies', { level: 'urgent' }, elder)).json.data;
    await raw('POST', `/emergencies/${ev2.eventId}/ack`, {}, doctor);

    const empty = await raw('POST', `/emergencies/${ev2.eventId}/follow-up`, { note: '   ' }, village);
    rec(empty.status === 422, '回访必须填写实际情况，不能自动判定安全', `[${empty.status}]`);

    const fu = (await raw('POST', `/emergencies/${ev2.eventId}/follow-up`, { note: '已上门，老人清醒，家属在场' }, village)).json.data;
    rec(fu.status === 'closed' && fu.note.includes('已上门'), '回访记录落库并关闭事件');
  }

  // ---------- 5. 通知：无网关不能重发，且不产生虚假送达 ----------
  {
    const list = (await raw('GET', '/notifications', null, village)).json.data;
    rec(list.gateway === 'not_configured', '通知列表标注网关未配置');

    const queued = (list.items || []).find((n) => n.status === 'queued');
    if (queued) {
      const retry = await raw('POST', `/notifications/${queued.id}/retry`, {}, village);
      rec(retry.status === 503, '无网关时拒绝重发并说明原因', `[${retry.status}]`);
    } else {
      rec(true, '当前没有待发送通知（跳过重发用例）');
    }
  }

  // ---------- 6. 越权：家属/村医不能借新接口看别人 ----------
  {
    const f = await raw('GET', '/contacts/family?elderId=SQ1002', null, family);
    rec(f.status === 403, '家属查未授权老人联系人被拒', `[${f.status}]`);

    const q = await raw('GET', '/consultations/queue/me', null, doctor2);
    rec(q.status === 200 && q.json.data.scope === 'staff', '医护候诊列表为工作台视角');

    const bad = await raw('POST', '/consultations/queue', { elderId: 'SQ1002' }, elder);
    rec(bad.status === 403, '老人不能替他人排队', `[${bad.status}]`);
  }

  console.log('\nV2.2 第三批测试');
  out.forEach((l) => console.log('  ' + l));
  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('中断：', e.message); process.exit(1); });
