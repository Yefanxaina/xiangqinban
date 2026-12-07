/** R14.1 P0：材料按类型核验（重复材料不能抵消其他材料缺失） */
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

  const o = (await raw('POST', '/orders', { elderId: 'SQ1001', itemCode: 'SOCIAL_CERT', itemName: '养老待遇资格认证协助', line: 'social' }, elder)).json.data;
  const no = o.orderNo;

  // 1) 未上传：两项都缺
  {
    const c = (await raw('GET', `/orders/${no}/checklist`, null, elder)).json.data;
    rec(c.missing.length === 2, '初始两项材料都缺', c.missing.join(','));
  }

  // 2) 上传两份"身份证"，不得抵消"社保卡"缺失
  {
    for (const f of ['F-A', 'F-B']) {
      const ev = (await raw('POST', '/evidence', { orderNo: no, type: 'material', fileRef: f, material: '身份证' }, village)).json.data;
      await raw('POST', `/evidence/${ev.evidenceId}/verify`, {}, village);
    }
    const c = (await raw('GET', `/orders/${no}/checklist`, null, elder)).json.data;
    rec(c.missing.length === 1 && c.missing[0] === '社保卡', '重复身份证不能抵消社保卡缺失', c.missing.join(','));
    rec(c.items.find((i) => i.name === '身份证').evidenceCount === 2, '同材料份数可统计', JSON.stringify(c.items));
  }

  // 3) 补交社保卡后齐全
  {
    const ev = (await raw('POST', '/evidence', { orderNo: no, type: 'material', fileRef: 'F-C', material: '社保卡' }, village)).json.data;
    await raw('POST', `/evidence/${ev.evidenceId}/verify`, {}, village);
    const c = (await raw('GET', `/orders/${no}/checklist`, null, elder)).json.data;
    rec(c.missing.length === 0, '补交后材料齐全', c.missing.join(',') || '无缺失');
  }

  // 4) 未核验证据不算数
  {
    const o2 = (await raw('POST', '/orders', { elderId: 'SQ1001', itemCode: 'MED_REIMB', itemName: '医保报销协助', line: 'medical' }, elder)).json.data;
    await raw('POST', '/evidence', { orderNo: o2.orderNo, type: 'material', fileRef: 'F-D', material: '身份证' }, village);
    const c = (await raw('GET', `/orders/${o2.orderNo}/checklist`, null, elder)).json.data;
    rec(c.missing.includes('身份证'), '未核验证据不抵扣缺失', c.missing.join(','));
  }

  console.log('\nR14.1 材料核验测试');
  out.forEach((l) => console.log('  ' + l));
  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('中断：', e.message); process.exit(1); });
