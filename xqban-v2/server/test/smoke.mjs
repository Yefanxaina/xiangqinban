/**
 * 端到端冒烟测试（零依赖，Node 18+ fetch）
 * 覆盖：工单状态机 / 医保台账 / 代买代送 / 权限与审计 / 模拟标识
 * 用法：node server/test/smoke.mjs
 */
const BASE = process.env.BASE || 'http://localhost:8012/api/v1';

let pass = 0, fail = 0;
const results = [];

function ok(name) { pass++; results.push(['PASS', name]); }
function bad(name, msg) { fail++; results.push(['FAIL', name + ' :: ' + msg]); }

async function api(method, path, { token, body, expect } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if ((expect && res.status !== expect) || (!expect && json.code !== 0)) {
    const err = new Error(`${method} ${path} [${res.status}] ${json.message}`);
    err.status = res.status;
    throw err;
  }
  return { status: res.status, json };
}

const expectFail = async (name, fn, code) => {
  try {
    await fn();
    bad(name, '本应失败但成功了');
  } catch (e) {
    if (e.status === code || new RegExp(String(code)).test(String(e.message))) ok(name);
    else bad(name, e.message);
  }
};

const T = (p) => p.then(() => ok(p.name)).catch((e) => bad(p.name || '?', e.message));

async function main() {
  // ---------- 登录 ----------
  const village = (await api('POST', '/auth/login', { body: { phone: '13800000003' } })).json.data.token;
  const agent = (await api('POST', '/auth/login', { body: { phone: '13800000002' } })).json.data.token;
  const elder = (await api('POST', '/auth/login', { body: { phone: '13800000001' } })).json.data.token;
  const family = (await api('POST', '/auth/login', { body: { phone: '13800000004' } })).json.data.token;
  ok('四个角色登录');

  // ---------- ① 工单状态机 ----------
  const created = (await api('POST', '/orders', {
    token: elder,
    body: { elderId: 'SQ1001', itemCode: 'MED_INS_ENROLL', itemName: '医保参保协助', line: 'medical', source: 'voice', rawText: '我这医保咋整着呢', asrConfidence: 0.78 },
  })).json.data;
  const no = created.orderNo;
  created.platformState === 'pending_accept' ? ok('建单 → 待受理') : bad('建单', created.platformState);

  await api('POST', `/orders/${no}/accept`, { token: agent });
  const d1 = (await api('GET', `/orders/${no}`, { token: village })).json.data;
  d1.order.platformState === 'processing' ? ok('接单 → 办理中') : bad('接单', d1.order.platformState);
  d1.timeline.length >= 2 ? ok('状态流水已记录（含发起）') : bad('状态流水', String(d1.timeline.length));

  await api('POST', `/orders/${no}/need-materials`, { token: agent, body: { missing: ['身份证'] } });
  const d2 = (await api('GET', `/orders/${no}`, { token: village })).json.data;
  d2.order.platformState === 'need_materials' ? ok('材料不全 → 待补材料') : bad('待补材料', d2.order.platformState);

  await api('POST', `/orders/${no}/materials-complete`, { token: agent, body: { note: '证件已补' } });
  await api('POST', `/orders/${no}/submit-external`, { token: agent, body: { adapter: 'insurance' } });
  const d3 = (await api('GET', `/orders/${no}`, { token: village })).json.data;
  d3.order.platformState === 'awaiting_external' ? ok('提交外部 → 待外部确认') : bad('待外部确认', d3.order.platformState);
  d3.order.resultSource === 'mock' ? ok('外部提交带 mock 来源') : bad('mock 来源', d3.order.resultSource);

  const cb = (await api('POST', `/orders/${no}/external-callback`, {
    token: village, body: { conclusion: 'success', resultSource: 'mock', idempotencyKey: 'K-' + no },
  })).json.data;
  cb.demo === true ? ok('mock 结果标记 demo=true') : bad('demo 标识', JSON.stringify(cb));
  cb.allowedToClose === false ? ok('mock 成功不允许直接办结') : bad('mock 办结限制', JSON.stringify(cb));

  const cb2 = (await api('POST', `/orders/${no}/external-callback`, {
    token: village, body: { conclusion: 'success', resultSource: 'mock', idempotencyKey: 'K-' + no },
  })).json.data;
  cb2.duplicated === true ? ok('外部回调幂等（重复请求返回首次结果）') : bad('幂等', JSON.stringify(cb2));

  // 办结必须证据 + 核验
  const evId = (await api('POST', '/evidence', { token: agent, body: { orderNo: no, type: 'material', fileRef: 'F-1' } })).json.data.evidenceId;
  await expectFail('无核验证据不能办结', () => api('POST', `/orders/${no}/complete`, {
    token: village, body: { businessConclusion: 'na', resultSource: 'manual', evidenceId: evId, closedScope: 'this_round', closeReasonCode: 'EMPLOYEE_INSURED' },
  }), 422);

  await api('POST', `/evidence/${evId}/verify`, { token: village });
  await expectFail('mock 成功 + 已核验仍不能办结', () => api('POST', `/orders/${no}/complete`, {
    token: village, body: { businessConclusion: 'success', resultSource: 'mock', evidenceId: evId },
  }), 422);

  const done = (await api('POST', `/orders/${no}/complete`, {
    token: village, body: { businessConclusion: 'na', resultSource: 'manual', evidenceId: evId, closedScope: 'this_round', closeReasonCode: 'EMPLOYEE_INSURED' },
  })).json.data;
  done.platformState === 'done' && done.businessConclusion === 'na' ? ok('办结：platform=done / business=na（不写参保成功）') : bad('办结', JSON.stringify(done));

  // ---------- ② 医保台账 ----------
  const sum0 = (await api('GET', '/insurance/households/H1/summary', { token: village })).json.data;
  sum0.sumOk ? ok('户汇总四项之和 = 总人数') : bad('户汇总', JSON.stringify(sum0.counts));

  const v1 = (await api('POST', '/insurance/records/R1/verify', {
    token: village, body: { insureType: 'employee', verifyMethod: 'door', conclusionCode: 'employee_insured' },
  })).json.data;
  v1.businessConclusion === 'na' ? ok('职工医保 → business=na（无需重复参保）') : bad('职工医保结论', JSON.stringify(v1));

  await api('POST', '/insurance/records/R2/verify', {
    token: village, body: { insureType: 'unknown', verifyMethod: 'phone', conclusionCode: 'unreachable' },
  });
  await expectFail('unreachable 不允许销号', () => api('POST', '/insurance/records/R2/close', {
    token: village, body: { closeReasonCode: 'UNREACHABLE', evidenceId: 'EV-X' },
  }), 422);

  await expectFail('居民已缴需凭据', () => api('POST', '/insurance/records/R3/verify', {
    token: village, body: { insureType: 'resident', verifyMethod: 'door', conclusionCode: 'resident_paid' },
  }), 422);

  // ---------- ③ 代买代送 ----------
  const o2 = (await api('POST', '/orders', {
    token: village, body: { elderId: 'SQ1001', itemCode: 'LIFE_BUY', itemName: '代买代送', line: 'life', source: 'village' },
  })).json.data.orderNo;
  const po = (await api('POST', '/purchase/orders', { token: agent, body: { orderNo: o2 } })).json.data.purchaseId;
  await api('POST', `/purchase/orders/${po}/items`, { token: agent, body: { name: '降压药', qty: 2, unitPrice: 1500 } });
  const q = (await api('POST', `/purchase/orders/${po}/quote`, { token: agent })).json.data;
  q.quoteAmount === 3000 ? ok('报价 = 商品合计') : bad('报价', JSON.stringify(q));

  await api('POST', `/purchase/orders/${po}/confirm`, { token: family });
  await api('POST', `/purchase/orders/${po}/pay`, { token: agent, body: { amount: 3000, method: 'cash' } });

  await expectFail('无照片不能签收', () => api('POST', `/purchase/orders/${po}/sign`, {
    token: agent, body: { evidenceId: 'NOPE' },
  }), 422);

  const photo = (await api('POST', '/evidence', { token: agent, body: { orderNo: o2, type: 'service_photo', fileRef: 'P-1', watermark: '2026-10-30 10:20 三台庄村' } })).json.data.evidenceId;
  await api('POST', `/purchase/orders/${po}/sign`, { token: agent, body: { evidenceId: photo } });
  await api('POST', `/purchase/orders/${po}/settle`, { token: village }).then(
    () => ok('金额平衡时结算成功'),
    (e) => bad('结算', e.message),
  );

  // ---------- ④ 权限与审计 ----------
  await expectFail('家属越权操作未绑定老人 → 403', () => api('POST', '/orders', {
    token: family, body: { elderId: 'SQ1002', itemCode: 'X', itemName: 'X', line: 'medical' },
  }), 403);

  // ---------- ⑤ 策略：无 token ----------
  await expectFail('未登录访问受保护接口 → 401', () => api('GET', '/orders'), 401);

  // 输出
  console.log('\n端到端冒烟测试');
  results.forEach(([s, n]) => console.log(`  ${s === 'PASS' ? '✓' : '✗'} ${n}`));
  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('测试中断：', e); process.exit(1); });
