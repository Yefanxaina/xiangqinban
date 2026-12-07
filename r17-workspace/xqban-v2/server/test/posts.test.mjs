/**
 * V2.2 第七批：岗位授权 / 待分派 / 匹配一致性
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
const login = async (phone) => (await raw('POST', '/auth/login', { phone, password: 'xqban@2026' })).json.data.token;

async function main() {
  const elder = await login('13800000001');
  const village = await login('13800000003');   // 王会计：social + general
  const medical = await login('13800000009');   // 赵春梅：medical
  const agent = await login('13800000002');     // 代办员

  // ---------- 1. 岗位清单 ----------
  {
    const r = await raw('GET', '/staff/posts', null, village);
    const items = r.json.data.items || [];
    const wang = items.filter((x) => x.name === '王会计').map((x) => x.postCode);
    rec(items.length >= 3, '岗位表可查询', items.map((x) => `${x.name}:${x.category}`).join(' '));
    rec(wang.includes('social') && !wang.includes('medical'), '王会计只有社保与综合受理，无医保授权', wang.join(','));
  }

  // ---------- 2. 自动分派按岗位 ----------
  let socialOrder = null, medicalOrder = null, civilOrder = null;
  {
    const s = (await raw('POST', '/orders', { elderId: 'SQ1001', itemCode: 'SOCIAL_CERT', itemName: '养老金资格认证', line: 'social' }, elder)).json.data;
    socialOrder = s.orderNo;
    rec(s.assignee && s.assignee.name === '王会计', '社保事项自动派给社保联络员', s.assignee && s.assignee.name);

    const m = (await raw('POST', '/orders', { elderId: 'SQ1001', itemCode: 'MED_INS_PAY', itemName: '医保缴费', line: 'medical' }, elder)).json.data;
    medicalOrder = m.orderNo;
    rec(m.assignee && m.assignee.name === '赵春梅', '医保事项派给医保联络员，而不是王会计', m.assignee && m.assignee.name);

    const c = (await raw('POST', '/orders', { elderId: 'SQ1001', itemCode: 'SUBSIDY', itemName: '高龄补贴', line: 'civil' }, elder)).json.data;
    civilOrder = c.orderNo;
    rec(c.assignmentState === 'pending_assignment' && !c.assignee, '民政无人 → 进入待分派', c.assignmentState);
  }

  // ---------- 3. 手动分派必须校验岗位 ----------
  {
    const bad = await raw('POST', `/orders/${civilOrder}/assign`, { userId: 'U1003', reason: '让王会计代办' }, village);
    rec(bad.status === 403, '无民政岗位者不可被分派民政事项', `[${bad.status}] ${bad.json.message}`);

    const noAuth = await raw('POST', `/orders/${socialOrder}/assign`, { userId: 'U1009' }, village);
    rec(noAuth.status === 403, '医保联络员不可被分派社保事项', `[${noAuth.status}]`);

    const ok = await raw('POST', `/orders/${socialOrder}/assign`, { userId: 'U1003', reason: '复核后仍由社保联络员办' }, village);
    rec(ok.status === 200 && ok.json.data.assignmentState === 'assigned', '有岗位者可被手动分派');

    const byAgent = await raw('POST', `/orders/${socialOrder}/assign`, { userId: 'U1003' }, agent);
    rec(byAgent.status === 403, '代办员不能分派工单（越权）', `[${byAgent.status}]`);
  }

  // ---------- 4. 联系人匹配与分派一致 ----------
  {
    const cert = (await raw('GET', '/contacts/resolve?service=CERT', null, elder)).json.data;
    rec(cert.candidates.length && cert.candidates[0].name === '王会计', '社保联系人 = 社保联络员', cert.candidates.map((c) => c.name).join(','));

    const sub = (await raw('GET', '/contacts/resolve?service=SUBSIDY', null, elder)).json.data;
    rec(sub.candidates.length === 0 && sub.fallback === 'dispatch_queue', '民政无岗时不伪造联系人，转待分派', sub.fallback);
  }

  // ---------- 5. 列表按类别 / 分派状态过滤 ----------
  {
    const pend = (await raw('GET', '/orders?assignment=pending_assignment&limit=100', null, village)).json.data.items || [];
    rec(pend.some((o) => o.no === civilOrder), '待分派工单可被筛选出来', `${pend.length} 条`);

    const med = (await raw('GET', '/orders?category=medical&limit=100', null, village)).json.data.items || [];
    rec(med.every((o) => o.category === 'medical'), '可按医保类别筛选', `${med.length} 条`);
  }

  // ---------- 6. 退回待分派 ----------
  {
    const r = await raw('POST', `/orders/${medicalOrder}/refuse`, { reason: '今日外出，转回待分派' }, medical);
    rec(r.status === 200 && r.json.data.assignmentState === 'pending_assignment', '接单人可退回待分派');

    const noReason = await raw('POST', `/orders/${medicalOrder}/refuse`, {}, medical);
    rec(noReason.status === 422 || noReason.status === 400, '退回必须填原因', `[${noReason.status}]`);
  }

  console.log('\nV2.2 岗位与待分派测试');
  out.forEach((l) => console.log('  ' + l));
  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('中断：', e.message); process.exit(1); });
