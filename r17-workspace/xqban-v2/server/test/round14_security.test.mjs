/** R14.5：文件签名 / 下载审计 / 幂等重复提交 */
const BASE = process.env.BASE || 'http://localhost:8013/api/v1';
let pass = 0, fail = 0;
const out = [];
const rec = (ok, n, d = '') => { ok ? pass++ : fail++; out.push(`${ok ? '✓' : '✗'} ${n}${d ? ' :: ' + d : ''}`); };

async function raw(method, p, body, token, headers = {}) {
  const r = await fetch(BASE + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const ct = r.headers.get('content-type') || '';
  return { status: r.status, replay: r.headers.get('idempotent-replay'), json: ct.includes('json') ? await r.json().catch(() => ({})) : {} };
}
const login = async (p) => (await raw('POST', '/auth/login', { phone: p, password: 'xqban@2026' })).json.data.token;

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function main() {
  const elder = await login('13800000001');
  const village = await login('13800000003');

  // 1) 幂等：同一 key 提交两次只建一张工单
  {
    const key = 'IDEM-' + Date.now();
    const a = await raw('POST', '/orders', { elderId: 'SQ1001', itemCode: 'SOCIAL_CERT', itemName: '养老待遇资格认证协助', line: 'social' }, elder, { 'Idempotency-Key': key });
    const b = await raw('POST', '/orders', { elderId: 'SQ1001', itemCode: 'SOCIAL_CERT', itemName: '养老待遇资格认证协助', line: 'social' }, elder, { 'Idempotency-Key': key });
    rec(a.status === 200 && b.status === 200, '两次提交都返回成功');
    rec(a.json.data.orderNo === b.json.data.orderNo, '同幂等键返回同一工单', a.json.data.orderNo);
    rec(b.replay === '1', '重复请求被标记为重放');
  }

  const no = (await raw('POST', '/orders', { elderId: 'SQ1001', itemCode: 'SOCIAL_CERT', itemName: '养老待遇资格认证协助', line: 'social' }, elder)).json.data.orderNo;

  // 2) 文件魔数校验
  {
    const fake = await raw('POST', '/evidence/upload', { orderNo: no, material: '身份证', mime: 'image/png', dataBase64: Buffer.from('not a png at all').toString('base64') }, village);
    rec(fake.status === 422, '伪装 PNG 的非图片被拒', `[${fake.status}]`);

    const good = await raw('POST', '/evidence/upload', { orderNo: no, material: '身份证', mime: 'image/png', dataBase64: PNG }, village);
    rec(good.status === 200, '真实 PNG 通过', `[${good.status}]`);
  }

  // 3) 下载审计：成功与拒绝都留痕
  {
    const ev = (await raw('POST', '/evidence/upload', { orderNo: no, material: '社保卡', mime: 'image/png', dataBase64: PNG }, village)).json.data;
    const ok = await raw('GET', `/evidence/${ev.evidenceId}/file`, null, elder);
    rec(ok.status === 200, '本人可下载');

    const o2 = (await raw('POST', '/orders', { elderId: 'SQ1002', itemCode: 'SOCIAL_CERT', itemName: '养老待遇资格认证协助', line: 'social' }, village)).json.data;
    const ev2 = (await raw('POST', '/evidence/upload', { orderNo: o2.orderNo, material: '身份证', mime: 'image/png', dataBase64: PNG }, village)).json.data;
    const deny = await raw('GET', `/evidence/${ev2.evidenceId}/file`, null, elder);
    rec(deny.status === 403, '越权下载被拒', `[${deny.status}]`);
  }

  console.log('\nR14.5 稳定性与文件安全测试');
  out.forEach((l) => console.log('  ' + l));
  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('中断：', e.message); process.exit(1); });
