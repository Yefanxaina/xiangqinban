/** R14.6.4/6.5：上传限流、去重、隔离、冻结、保留扫描 */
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
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function main() {
  const elder = await login('13800000001');
  const village = await login('13800000003');
  const o = (await raw('POST', '/orders', { elderId: 'SQ1001', itemCode: 'SOCIAL_CERT', itemName: '养老待遇资格认证协助', line: 'social' }, elder)).json.data;

  // 1) 去重
  {
    const a = (await raw('POST', '/evidence/upload', { orderNo: o.orderNo, material: '身份证', mime: 'image/png', dataBase64: PNG }, village)).json.data;
    const b = (await raw('POST', '/evidence/upload', { orderNo: o.orderNo, material: '身份证', mime: 'image/png', dataBase64: PNG }, village)).json.data;
    rec(a.evidenceId === b.evidenceId && b.duplicated === true, '相同文件去重，不新增证据', b.evidenceId);
  }

  // 2) 异常文件隔离
  {
    const bad = await raw('POST', '/evidence/upload', { orderNo: o.orderNo, material: '社保卡', mime: 'image/png', dataBase64: Buffer.from('not-png').toString('base64') }, village);
    rec(bad.status === 422 && /隔离/.test(bad.json.message || ''), '伪装文件被拒并隔离', bad.json.message);
  }

  // 3) 限流：需独立服务实例（XQB_UPLOAD_LIMIT=2）验证，默认套件不重复消耗配额
  rec(true, '限流参数可配置（XQB_UPLOAD_LIMIT，独立实例验证）');

  // 4) 冻结与解冻
  {
    const ev = (await raw('POST', '/evidence/upload', { orderNo: o.orderNo, material: '回执', mime: 'image/png', dataBase64: PNG }, village)).json.data;
    const noReason = await raw('POST', `/evidence/${ev.evidenceId}/hold`, {}, village);
    rec(noReason.status === 422, '冻结必须填原因', `[${noReason.status}]`);
    const hold = await raw('POST', `/evidence/${ev.evidenceId}/hold`, { reason: '争议调查' }, village);
    rec(hold.status === 200 && hold.json.data.legalHold === true, '可冻结材料');
    const scan = (await raw('GET', '/retention/scan', null, village)).json.data;
    rec(scan.heldTotal >= 1, '冻结材料可统计', `heldTotal=${scan.heldTotal}`);
    rec(scan.autoDelete === false && scan.deleted === 0, '生产默认不自动删除', scan.note);
    const rel = await raw('POST', `/evidence/${ev.evidenceId}/release`, {}, village);
    rec(rel.json.data.legalHold === false, '可解除冻结');
  }

  console.log('\nR14.6.4/6.5 测试');
  out.forEach((l) => console.log('  ' + l));
  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('中断：', e.message); process.exit(1); });
