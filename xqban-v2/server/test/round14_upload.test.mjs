/** R14.2：真实材料上传与受控下载 */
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
  return { status: r.status, ct, json: ct.includes('json') ? await r.json().catch(() => ({})) : {}, buf: ct.includes('json') ? null : Buffer.from(await r.arrayBuffer()) };
}
const login = async (p) => (await raw('POST', '/auth/login', { phone: p, password: 'xqban@2026' })).json.data.token;

// 1x1 PNG
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function main() {
  const elder = await login('13800000001');
  const village = await login('13800000003');

  const o = (await raw('POST', '/orders', { elderId: 'SQ1001', itemCode: 'SOCIAL_CERT', itemName: '养老待遇资格认证协助', line: 'social' }, elder)).json.data;
  const no = o.orderNo;

  // 1) 类型/大小校验
  {
    const bad = await raw('POST', '/evidence/upload', { orderNo: no, material: '身份证', mime: 'text/plain', dataBase64: PNG }, elder);
    rec(bad.status === 422, '非白名单类型被拒', `[${bad.status}]`);
    const empty = await raw('POST', '/evidence/upload', { orderNo: no, material: '身份证', mime: 'image/png', dataBase64: '' }, elder);
    rec(empty.status === 422, '空文件被拒', `[${empty.status}]`);
  }

  // 2) 正常上传
  let evId = null;
  {
    const up = await raw('POST', '/evidence/upload', { orderNo: no, material: '身份证', mime: 'image/png', dataBase64: PNG }, elder);
    evId = up.json.data && up.json.data.evidenceId;
    rec(up.status === 200 && !!evId, '老人可上传材料', evId || '');
    rec(up.json.data && up.json.data.material === '身份证', '记录材料名称', up.json.data && up.json.data.material);
    rec(up.json.data && up.json.data.sha256 && up.json.data.sha256.length >= 12, '记录内容指纹');
  }

  // 3) 受控下载：本人可取，无权限者拒绝
  {
    const mine = await raw('GET', `/evidence/${evId}/file`, null, elder);
    rec(mine.status === 200 && mine.buf && mine.buf.length > 0, '本人可下载材料', `${mine.status} ${mine.ct} ${mine.buf && mine.buf.length}B`);
    rec((mine.ct || '').includes('image/png'), '返回正确 MIME', mine.ct);

    // 另一老人的工单材料：用 SQ1002 的工单（村委创建），老人无权看
    const o2 = (await raw('POST', '/orders', { elderId: 'SQ1002', itemCode: 'SOCIAL_CERT', itemName: '养老待遇资格认证协助', line: 'social' }, village)).json.data;
    const up2 = (await raw('POST', '/evidence/upload', { orderNo: o2.orderNo, material: '身份证', mime: 'image/png', dataBase64: PNG }, village)).json.data;
    const deny = await raw('GET', `/evidence/${up2.evidenceId}/file`, null, elder);
    rec(deny.status === 403, '无权访问他人材料被拒', `[${deny.status}]`);
  }

  // 4) 核验记录核验人
  {
    await raw('POST', `/evidence/${evId}/verify`, {}, village);
    const c = (await raw('GET', `/orders/${no}/checklist`, null, elder)).json.data;
    rec(c.items.find((i) => i.name === '身份证').status === 'verified', '核验后材料转为已核验');
    rec(c.missing.includes('社保卡'), '另一种材料仍缺失', c.missing.join(','));
  }

  // 5) 未核验不计入
  {
    const o3 = (await raw('POST', '/orders', { elderId: 'SQ1001', itemCode: 'MED_REIMB', itemName: '医保报销协助', line: 'medical' }, elder)).json.data;
    const up = (await raw('POST', '/evidence/upload', { orderNo: o3.orderNo, material: '身份证', mime: 'image/png', dataBase64: PNG }, elder)).json.data;
    const c = (await raw('GET', `/orders/${o3.orderNo}/checklist`, null, elder)).json.data;
    rec(c.missing.includes('身份证'), '上传但未核验 → 仍缺失', c.missing.join(','));
    void up;
  }

  console.log('\nR14.2 材料上传测试');
  out.forEach((l) => console.log('  ' + l));
  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('中断：', e.message); process.exit(1); });
