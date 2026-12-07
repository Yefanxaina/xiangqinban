/** 第十四轮：受理记录 / 材料缺失 / 转交 / 证据与办结边界 */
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

  // 链路 A：社保认证协助
  const a = (await raw('POST', '/orders', { elderId: 'SQ1001', itemCode: 'SOCIAL_CERT', itemName: '养老待遇资格认证协助', line: 'social' }, elder)).json.data;
  const noA = a.orderNo;

  // 1) 受理需记录处理意见
  {
    const ok = await raw('POST', `/orders/${noA}/accept`, { opinion: '材料齐全，安排上门协助' }, village);
    rec(ok.status === 200, '村委可受理并记录意见', `[${ok.status}]`);
    const prog = (await raw('GET', `/orders/${noA}/progress`, null, village)).json.data;
    const tl = prog.timeline.map((x) => x.note || '').join(' ');
    rec(/材料齐全/.test(tl), '处理意见进入时间线', tl.slice(0, 40));
    rec(/processing/.test(prog.order.platformState), '受理后状态为处理中', prog.order.platformState);
  }

  // 2) 材料缺失清单
  {
    const c = (await raw('GET', `/orders/${noA}/checklist`, null, elder)).json.data;
    rec(c.required.length >= 2, '清单来自事项配置', c.required.join(','));
    rec(c.missing.length === c.required.length, '未上传证据时全部缺失', `${c.missing.length}/${c.required.length}`);
    rec(/补交/.test(c.nextStep), '给出下一步动作', c.nextStep);
  }

  // 3) 补交一份并核验后缺失减少
  {
    const ev = (await raw('POST', '/evidence', { orderNo: noA, type: 'material', fileRef: 'F-14A', material: '身份证' }, village)).json.data;
    await raw('POST', `/evidence/${ev.evidenceId}/verify`, {}, village);
    const c = (await raw('GET', `/orders/${noA}/checklist`, null, elder)).json.data;
    rec(c.missing.length === c.required.length - 1, '核验一份后缺失减少', `${c.missing.length}/${c.required.length}`);
  }

  // 4) 转交记录
  {
    const bad = await raw('POST', `/orders/${noA}/transfer`, { toOrg: '宝塔区人社局' }, village);
    rec(bad.status === 422 || bad.status === 400, '转交必须填说明', `[${bad.status}]`);

    const ok = await raw('POST', `/orders/${noA}/transfer`, { toOrg: '宝塔区人社局', note: '材料已代交，回执待补' }, village);
    rec(ok.status === 200 && ok.json.data.toOrg === '宝塔区人社局', '转交成功并返回接收方');
    const prog = (await raw('GET', `/orders/${noA}/progress`, null, village)).json.data;
    rec(/awaiting_external/.test(prog.order.platformState), '转交后进入等待外部结果', prog.order.platformState);
    const assign = prog.assignments.filter((x) => /宝塔区人社局/.test(x.reason || '')).length;
    rec(assign >= 1, '分派日志记录了转交对象');
  }

  // 5) 证据不足不能办结
  {
    const c = (await raw('GET', `/orders/${noA}/checklist`, null, village)).json.data;
    const missingStill = c.missing.length > 0;
    const prog = (await raw('GET', `/orders/${noA}/progress`, null, village)).json.data;
    rec(prog.completion.canClose === false, '证据不足时不能办结', prog.completion.blockedReason);
    rec(missingStill, '仍有缺失材料，页面应提示补交', c.missing.join(','));
  }

  // 6) 链路 B：医保独立
  {
    const b = (await raw('POST', '/orders', { elderId: 'SQ1001', itemCode: 'MED_REIMB', itemName: '医保报销协助', line: 'medical' }, elder)).json.data;
    rec(b.assignee && b.assignee.name === '赵春梅', '医保工单派给医保联络员', b.assignee && b.assignee.name);
    await raw('POST', `/orders/${b.orderNo}/accept`, { opinion: '材料预审中' }, village);
    const c = (await raw('GET', `/orders/${b.orderNo}/checklist`, null, elder)).json.data;
    rec(c.required.includes('发票') || c.required.length >= 2, '医保材料清单独立', c.required.join(','));
  }

  console.log('\nV2.2 第十四轮测试');
  out.forEach((l) => console.log('  ' + l));
  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('中断：', e.message); process.exit(1); });
