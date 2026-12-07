/** R14.3：官方回执登记、核验与办结边界 */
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

const PNG1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const PNG2 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

async function main() {
  const elder = await login('13800000001');
  const village = await login('13800000003');

  const o = (await raw('POST', '/orders', { elderId: 'SQ1001', itemCode: 'SOCIAL_CERT', itemName: '养老待遇资格认证协助', line: 'social' }, elder)).json.data;
  const no = o.orderNo;

  const up = (await raw('POST', '/evidence/upload', { orderNo: no, material: '回执', mime: 'image/png', dataBase64: PNG1 }, village)).json.data;
  const up2 = (await raw('POST', '/evidence/upload', { orderNo: no, material: '回执', mime: 'image/png', dataBase64: PNG2 }, village)).json.data;

  // 1) 无回执不能按官方成功办结
  {
    const c = await raw('POST', `/orders/${no}/complete`, { businessConclusion: 'success', resultSource: 'official' }, village);
    rec(c.status === 403, '无已核验回执不能按官方成功办结', `[${c.status}] ${c.json.message || ''}`);
  }

  // 2) 回执必填项与老人一致性
  {
    const noBiz = await raw('POST', `/orders/${no}/receipts`, { source: '人社局', result: 'success', evidenceId: up.evidenceId }, village);
    rec(noBiz.status === 422, '缺业务编号被拒', `[${noBiz.status}]`);

    const wrongElder = await raw('POST', `/orders/${no}/receipts`,
      { source: '人社局', bizNo: 'BZ-W1', result: 'success', evidenceId: up.evidenceId, elderId: 'SQ1002' }, village);
    rec(wrongElder.status === 422, '回执老人与工单不一致被拒', `[${wrongElder.status}]`);
  }

  // 3) 正常登记 + 业务编号唯一 + 指纹变化识别
  let rc = null;
  {
    const ok = await raw('POST', `/orders/${no}/receipts`,
      { source: '宝塔区人社局', bizNo: 'BZ-2026-0001', result: 'success', evidenceId: up.evidenceId }, village);
    rc = ok.json.data && ok.json.data.receiptId;
    rec(ok.status === 200 && !!rc, '可登记官方回执', rc || '');
    rec(ok.json.data && ok.json.data.verified === false, '登记后未核验', String(ok.json.data && ok.json.data.verified));

    const dupSame = await raw('POST', `/orders/${no}/receipts`,
      { source: '宝塔区人社局', bizNo: 'BZ-2026-0001', result: 'success', evidenceId: up.evidenceId }, village);
    rec(dupSame.status === 409, '同一业务编号重复登记被拒', `[${dupSame.status}]`);

    const dupDiff = await raw('POST', `/orders/${no}/receipts`,
      { source: '宝塔区人社局', bizNo: 'BZ-2026-0001', result: 'success', evidenceId: up2.evidenceId }, village);
    rec(dupDiff.status === 409 && /指纹/.test(dupDiff.json.message || ''), '同编号不同文件识别为疑似替换', dupDiff.json.message || '');
  }

  // 4) 核验必须记录依据
  {
    const noNote = await raw('POST', `/receipts/${rc}/verify`, {}, village);
    rec(noNote.status === 422, '核验必须填写依据', `[${noNote.status}]`);

    const ok = await raw('POST', `/receipts/${rc}/verify`, { note: '核对姓名、事项、业务编号一致' }, village);
    rec(ok.status === 200 && ok.json.data.verifiedBy, '核验成功并记录核验人', ok.json.data && ok.json.data.verifiedBy);

    const again = await raw('POST', `/receipts/${rc}/verify`, { note: '重复' }, village);
    rec(again.status === 409, '同一回执不能重复核验', `[${again.status}]`);
  }

  // 5) 核验后状态与结论同步
  {
    const o2 = (await raw('GET', `/orders/${no}/progress`, null, village)).json.data;
    rec(o2.order.resultSource === 'official', '工单来源标记为 official', o2.order.resultSource);
    rec(o2.order.businessConclusion === 'success', '业务结论同步为 success', o2.order.businessConclusion);

    const list = (await raw('GET', `/orders/${no}/receipts`, null, elder)).json.data;
    rec(list.items.length === 1 && list.items[0].verified === true, '回执列表可见且已核验', `${list.items.length} 条`);
  }

  // 6) 失败结论不得显示成功
  {
    const o3 = (await raw('POST', '/orders', { elderId: 'SQ1002', itemCode: 'SOCIAL_CERT', itemName: '养老待遇资格认证协助', line: 'social' }, village)).json.data;
    const e3 = (await raw('POST', '/evidence/upload', { orderNo: o3.orderNo, material: '回执', mime: 'image/png', dataBase64: PNG1 }, village)).json.data;
    const r3 = (await raw('POST', `/orders/${o3.orderNo}/receipts`,
      { source: '宝塔区人社局', bizNo: 'BZ-2026-0002', result: 'failed', evidenceId: e3.evidenceId }, village)).json.data;
    await raw('POST', `/receipts/${r3.receiptId}/verify`, { note: '回执显示材料不合格' }, village);
    const p3 = (await raw('GET', `/orders/${o3.orderNo}/progress`, null, village)).json.data;
    rec(p3.order.businessConclusion === 'failed', '官方失败结论不被写成成功', p3.order.businessConclusion);
  }

  // 7) 待补材料 → 回到补交流程
  {
    const o4 = (await raw('POST', '/orders', { elderId: 'SQ1002', itemCode: 'MED_REIMB', itemName: '医保报销协助', line: 'medical' }, village)).json.data;
    const e4 = (await raw('POST', '/evidence/upload', { orderNo: o4.orderNo, material: '回执', mime: 'image/png', dataBase64: PNG1 }, village)).json.data;
    const r4 = (await raw('POST', `/orders/${o4.orderNo}/receipts`,
      { source: '宝塔区医保局', bizNo: 'BZ-2026-0003', result: 'need_materials', evidenceId: e4.evidenceId }, village)).json.data;
    await raw('POST', `/receipts/${r4.receiptId}/verify`, { note: '需补发票原件' }, village);
    const p4 = (await raw('GET', `/orders/${o4.orderNo}/progress`, null, village)).json.data;
    rec(p4.order.platformState === 'need_materials', '回执要求补材料 → 工单回到待补材料', p4.order.platformState);
  }

  console.log('\nR14.3 官方回执测试');
  out.forEach((l) => console.log('  ' + l));
  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('中断：', e.message); process.exit(1); });
