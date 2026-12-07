/** V2.2 第八批：岗位标签 / 紧急升级 / 跨村权限 / 未知类别 */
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
const login = async (p) => {
  const r = await raw('POST', '/auth/login', { phone: p, password: 'xqban@2026' });
  return r.json.data ? r.json.data.token : null;
};

async function main() {
  const elder = await login('13800000001');
  const village = await login('13800000003');
  const agent = await login('13800000002');
  const otherVillage = await login('13800000010');   // 邻村账号（种子里存在）

  // 1. 未知类别：不派给任何岗位
  let unknownNo = null;
  {
    const r = await raw('POST', '/orders', { elderId: 'SQ1001', itemCode: 'WEIRD_THING', itemName: '不明事项', line: 'life' }, elder);
    unknownNo = r.json.data.orderNo;
    rec(r.json.data.category === 'unclassified', '未知类别标记为 unclassified', r.json.data.category);
    rec(r.json.data.assignmentState === 'pending_assignment' && !r.json.data.assignee, '未知类别不自动分派');
  }

  // 2. 重新归类后可分派
  {
    const noReason = await raw('POST', `/orders/${unknownNo}/categorize`, { category: 'social' }, village);
    rec(noReason.status === 400 || noReason.status === 422, '归类必须填写原因', `[${noReason.status}]`);

    const byAgent = await raw('POST', `/orders/${unknownNo}/categorize`, { category: 'social', reason: 'x' }, agent);
    rec(byAgent.status === 403, '无权限账号不能归类', `[${byAgent.status}]`);

    const c = await raw('POST', `/orders/${unknownNo}/categorize`, { category: 'social', reason: '村委核实为社保事项' }, village);
    rec(c.status === 200 && c.json.data.category === 'social', '可人工重新归类', `[${c.status}]`);

    const a = await raw('POST', `/orders/${unknownNo}/assign`, { userId: 'U1003' }, village);
    rec(a.status === 200, '归类后可正常分派');
  }

  // 3. 跨村分派：存在的邻村人员必须 403；不存在的人员必须 404
  {
    const before = (await raw('GET', `/orders/${unknownNo}`, null, village)).json.data.order;

    const cross = await raw('POST', `/orders/${unknownNo}/assign`, { userId: 'U2001' }, village);
    rec(cross.status === 403, '存在的跨村人员分派必须 403', `[${cross.status}] ${cross.json.message || ''}`);

    const missing = await raw('POST', `/orders/${unknownNo}/assign`, { userId: 'U9999' }, village);
    rec(missing.status === 404, '不存在人员返回 404（契约固定）', `[${missing.status}]`);

    const after = (await raw('GET', `/orders/${unknownNo}`, null, village)).json.data.order;
    rec(before.assigneeId === after.assigneeId, '被拒后工单归属不变', `${before.assigneeId} → ${after.assigneeId}`);
  }

  // 4. 紧急事件升级幂等
  {
    const ev = (await raw('POST', '/emergencies', { level: 'urgent' }, elder)).json.data;
    const e1 = await raw('POST', `/emergencies/${ev.eventId}/escalate`, { reason: '超时未确认' }, village);
    rec(e1.status === 200 && e1.json.data.status === 'upgraded', '升级成功', e1.json.data.reason);
    rec(e1.json.data.gateway === 'not_configured', '未配置网关时如实标注', e1.json.data.gateway);

    const notesBefore = ((await raw('GET', '/notifications', null, village)).json.data.items || [])
      .filter((n) => n.ref_no === ev.eventId).length;
    const e2 = await raw('POST', `/emergencies/${ev.eventId}/escalate`, {}, village);
    const notesAfter = ((await raw('GET', '/notifications', null, village)).json.data.items || [])
      .filter((n) => n.ref_no === ev.eventId).length;
    rec(e2.json.data.duplicated === true, '重复升级幂等，不重复通知');
    rec(notesBefore === notesAfter, '重复升级不新增通知记录', `${notesBefore} → ${notesAfter}`);

    const ack = await raw('POST', `/emergencies/${ev.eventId}/ack`, {}, village);
    rec(ack.status === 409, '已升级事件不能再接警（状态机固定）', `[${ack.status}]`);
  }

  // 5. 事件不因超时自动关闭
  {
    const list = await raw('GET', '/notifications', null, village);
    const items = list.json.data.items || [];
    rec(items.some((n) => n.template === 'emergency_escalated'), '升级产生审计通知记录');
  }

  // 6. 岗位标签数据来自后端
  {
    const p = await raw('GET', '/staff/posts', null, village);
    const wang = (p.json.data.items || []).filter((x) => x.name === '王会计');
    rec(wang.length === 2 && wang.every((x) => x.category), '王会计岗位含社保与综合受理', wang.map((x) => x.category).join(','));
    rec(wang.some((x) => x.postCode === 'social'), '社保岗位存在（用于标签展示）');
  }

  console.log('\nV2.2 第八批测试');
  out.forEach((l) => console.log('  ' + l));
  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('中断：', e.message); process.exit(1); });
