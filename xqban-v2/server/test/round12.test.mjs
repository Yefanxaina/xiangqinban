/** 第十二轮：事项目录 / 责任岗位 / 办理进度 */
const BASE = process.env.BASE || 'http://localhost:8013/api/v1';
let pass = 0, fail = 0;
const out = [];
const rec = (ok, n, d = '') => { ok ? pass++ : fail++; out.push(`${ok ? '✓' : '✗'} ${n}${d ? ' :: ' + d : ''}`); };

async function raw(method, p, body, token) {
  const r = await fetch(BASE + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, json: await r.json().catch(() => ({})) };
}
const login = async (p) => (await raw('POST', '/auth/login', { phone: p, password: 'xqban@2026' })).json.data.token;

async function main() {
  const elder = await login('13800000001');
  const village = await login('13800000003');

  // 1) 目录：六类事项
  {
    const r = await raw('GET', '/catalog', null, elder);
    const d = r.json.data;
    rec(d.total >= 7, '事项目录可查询', `${d.total} 项`);
    rec(d.categories.length >= 5, '按分类聚合', d.categories.join(','));
    const consult = d.items.find((i) => i.code === 'TEL_CONSULT');
    rec(consult && consult.post && consult.post.code === 'health', '问诊事项绑定卫生室岗', consult && consult.post && consult.post.title);
    rec(consult && consult.holders.some((h) => h.onDuty), '有在岗可接人', consult && consult.holders.map((h) => h.name).join(','));
  }

  // 2) 无岗位事项 → assignable=false（不伪造负责人）
  {
    const r = await raw('GET', '/catalog/civil', null, elder);
    const items = (r.json.data && r.json.data.items) || [];
    const civil = (await raw('GET', '/catalog?category=civil', null, elder)).json.data.items[0];
    rec(!!civil && civil.assignable === false, '民政无岗时标记不可立即分派', civil && `${civil.name} onDuty=${civil.onDutyCount}`);
  }

  // 3) 按事项提交 → 落库分类正确
  {
    const o = await raw('POST', '/orders', { elderId: 'SQ1001', itemCode: 'MED_REIMB', itemName: '医保报销协助', line: 'medical' }, elder);
    const no = o.json.data.orderNo;
    rec(o.status === 200 && o.json.data.category === 'medical', '提交后分类来自事项定义', o.json.data.category);

    const prog = await raw('GET', `/orders/${no}/progress`, null, elder);
    const p = prog.json.data;
    rec(p.item && p.item.code === 'MED_REIMB', '进度页带事项信息', p.item && p.item.name);
    rec(p.timeline.length >= 1, '有状态时间线', `${p.timeline.length} 步`);
    rec(p.completion.canClose === false, '无证据时不能办结', p.completion.blockedReason);
  }

  // 4) 未知事项：不误派
  {
    const o = await raw('POST', '/orders', { elderId: 'SQ1001', itemCode: 'NOT_EXIST', itemName: '未知事项', line: 'life' }, elder);
    rec(o.json.data.category === 'unclassified' && o.json.data.assignmentState === 'pending_assignment', '未知事项进入待分派', o.json.data.category);
  }

  // 5) 有证据后 canClose 仍受"模拟结果"限制
  {
    const o = (await raw('POST', '/orders', { elderId: 'SQ1001', itemCode: 'TEL_CONSULT', itemName: '远程问诊预约', line: 'medical' }, elder)).json.data;
    await raw('POST', `/orders/${o.orderNo}/accept`, { token: village }, village);
    const ev = await raw('POST', '/evidence', { orderNo: o.orderNo, type: 'receipt', fileRef: 'F-12' }, village);
    await raw('POST', `/evidence/${ev.json.data.evidenceId}/verify`, {}, village);
    const p = (await raw('GET', `/orders/${o.orderNo}/progress`, null, elder)).json.data;
    rec(p.completion.verifiedCount === 1, '证据核验计数正确');
    rec(p.completion.canClose === false && /模拟/.test(p.completion.blockedReason || ''), '模拟结果仍不能作为办结依据', p.completion.blockedReason);
  }

  console.log('\nV2.2 第十二轮测试');
  out.forEach((l) => console.log('  ' + l));
  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('中断：', e.message); process.exit(1); });
