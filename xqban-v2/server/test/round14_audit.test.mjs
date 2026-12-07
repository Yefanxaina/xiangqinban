/** R14.4：审计流水、导出、办结幂等、越权 */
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
  const ct = r.headers.get('content-type') || '';
  return { status: r.status, ct, json: ct.includes('json') ? await r.json().catch(() => ({})) : {}, text: ct.includes('json') ? null : await r.text() };
}
const login = async (p) => (await raw('POST', '/auth/login', { phone: p, password: 'xqban@2026' })).json.data.token;
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function main() {
  const elder = await login('13800000001');
  const village = await login('13800000003');
  const doctor = await login('13800000005');

  const o = (await raw('POST', '/orders', { elderId: 'SQ1001', itemCode: 'SOCIAL_CERT', itemName: '养老待遇资格认证协助', line: 'social' }, elder)).json.data;
  const no = o.orderNo;

  // 造流水：上传+核验两材料、登记回执并核验、办结
  for (const m of ['身份证', '社保卡']) {
    const ev = (await raw('POST', '/evidence/upload', { orderNo: no, material: m, mime: 'image/png', dataBase64: PNG }, village)).json.data;
    await raw('POST', `/evidence/${ev.evidenceId}/verify`, {}, village);
  }
  const rcEv = (await raw('POST', '/evidence/upload', { orderNo: no, material: '回执', mime: 'image/png', dataBase64: PNG }, village)).json.data;
  const rc = (await raw('POST', `/orders/${no}/receipts`, { source: '宝塔区人社局', bizNo: 'BZ-AUD-' + Date.now(), result: 'success', evidenceId: rcEv.evidenceId }, village)).json.data;
  await raw('POST', `/receipts/${rc.receiptId}/verify`, { note: '核对一致' }, village);

  // 1) 审计流水
  {
    const a = (await raw('GET', `/orders/${no}/audit`, null, village)).json.data;
    rec(a.events.length >= 6, '村委可见完整流水', `${a.events.length} 条`);
    const srcs = new Set(a.events.map((e) => e.source));
    rec(srcs.has('status_log') && srcs.has('evidence') && srcs.has('official_receipt'), '流水覆盖多张来源表', [...srcs].join(','));
    const sorted = a.events.every((e, i, arr) => i === 0 || arr[i - 1].at <= e.at);
    rec(sorted, '事件按时间稳定排序');
    rec(a.events.every((e) => e.id && e.action), '每条含原始记录 ID 与动作');
    rec(a.canExport === true, '村委可导出');
    rec(Array.isArray(a.inconsistent), '返回一致性检查字段');
  }

  // 2) 老人简化视图 + 不可导出
  {
    const a = (await raw('GET', `/orders/${no}/audit`, null, elder)).json.data;
    rec(a.events.every((e) => !e.source || e.source === 'status_log'), '老人只看到状态流水', `${a.events.length} 条`);
    rec(a.canExport === false, '老人不可导出');
    const csv = await raw('GET', `/orders/${no}/audit.csv`, null, elder);
    rec(csv.status === 403, '老人导出被拒', `[${csv.status}]`);
  }

  // 3) 无关角色越权
  {
    const deny = await raw('GET', `/orders/${no}/audit`, null, doctor);
    rec([403, 404].includes(deny.status), '村医读未派单工单审计被拒', `[${deny.status}]`);
  }

  // 4) CSV 导出与公式注入
  {
    const csv = await raw('GET', `/orders/${no}/audit.csv`, null, village);
    rec(csv.status === 200 && /text\/csv/.test(csv.ct), '村委可导出 CSV', csv.ct);
    rec(csv.text.includes('时间,来源表') || csv.text.includes('时间'), 'CSV 含表头');
    rec(csv.text.includes(no), 'CSV 含工单号');

    // 注入用例：材料名以 = 开头
    const o2 = (await raw('POST', '/orders', { elderId: 'SQ1001', itemCode: 'MED_REIMB', itemName: '医保报销协助', line: 'medical' }, elder)).json.data;
    const evil = (await raw('POST', '/evidence/upload', { orderNo: o2.orderNo, material: '=cmd|calc', mime: 'image/png', dataBase64: PNG }, village)).json.data;
    await raw('POST', `/evidence/${evil.evidenceId}/verify`, {}, village);
    const csv2 = await raw('GET', `/orders/${o2.orderNo}/audit.csv`, null, village);
    rec(/'=cmd/.test(csv2.text), 'CSV 公式注入被转义', (csv2.text.match(/'=cmd[^,]*/) || [''])[0]);
  }

  // 5) 办结幂等
  {
    const prog = (await raw('GET', `/orders/${no}/progress`, null, village)).json.data;
    const evId = (prog.evidence || []).find((x) => x.verified).id;
    const first = await raw('POST', `/orders/${no}/complete`, { businessConclusion: 'success', resultSource: 'official', evidenceId: evId }, village);
    rec(first.status === 200, '首次办结成功', `[${first.status}]`);
    const second = await raw('POST', `/orders/${no}/complete`, { businessConclusion: 'success', resultSource: 'official', evidenceId: evId }, village);
    rec(second.status === 409, '重复办结被拒', `[${second.status}]`);

    const a = (await raw('GET', `/orders/${no}/audit`, null, village)).json.data;
    const doneEvents = a.events.filter((e) => e.source === 'status_log' && /done/.test(e.action));
    rec(doneEvents.length === 1, '办结只产生一条状态记录', `${doneEvents.length} 条`);
    rec(a.inconsistent.length === 0, '回执核验与办结记录一致', a.inconsistent.join(','));
  }

  console.log('\nR14.4 办结审计测试');
  out.forEach((l) => console.log('  ' + l));
  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('中断：', e.message); process.exit(1); });
