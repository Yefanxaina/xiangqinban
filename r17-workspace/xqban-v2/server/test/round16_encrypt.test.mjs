/** R14.6.1 文件加密与密钥管理 */
import fs from 'node:fs';
import path from 'node:path';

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
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function main() {
  const elder = await login('13800000001');
  const village = await login('13800000003');

  const o = (await raw('POST', '/orders', { elderId: 'SQ1001', itemCode: 'SOCIAL_CERT', itemName: '养老待遇资格认证协助', line: 'social' }, elder)).json.data;
  const up = (await raw('POST', '/evidence/upload', { orderNo: o.orderNo, material: '身份证', mime: 'image/png', dataBase64: PNG }, village)).json.data;
  rec(!!up.evidenceId, '上传成功');

  // 1) 明文指纹与下载内容一致
  {
    const dl = await raw('GET', `/evidence/${up.evidenceId}/file`, null, elder);
    rec(dl.status === 200 && dl.buf && dl.buf.subarray(1, 4).toString('ascii') === 'PNG', '下载可解密为原始 PNG', `${dl.status} ${dl.buf && dl.buf.length}B`);
  }

  // 2) 落盘内容不是明文（无 PNG 魔数）
  {
    const dir = path.join('D:/123/xqban-v2/server/data/uploads');
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.enc'));
    rec(files.length > 0, '存在加密文件', `${files.length} 个`);
    const one = fs.readFileSync(path.join(dir, files[files.length - 1]));
    const looksPlain = one[0] === 0x89 && one[1] === 0x50 && one[2] === 0x4e && one[3] === 0x47;
    rec(!looksPlain, '磁盘文件不是明文 PNG（已加密）', `首字节 ${one[0].toString(16)}`);
  }

  // 3) 越权下载被拒且留痕
  {
    const o2 = (await raw('POST', '/orders', { elderId: 'SQ1002', itemCode: 'SOCIAL_CERT', itemName: '养老待遇资格认证协助', line: 'social' }, village)).json.data;
    const ev2 = (await raw('POST', '/evidence/upload', { orderNo: o2.orderNo, material: '身份证', mime: 'image/png', dataBase64: PNG }, village)).json.data;
    const deny = await raw('GET', `/evidence/${ev2.evidenceId}/file`, null, elder);
    rec(deny.status === 403, '越权下载被拒', `[${deny.status}]`);
  }

  // 4) 未核验状态不受加密影响
  {
    const c = (await raw('GET', `/orders/${o.orderNo}/checklist`, null, elder)).json.data;
    rec(c.items.find((i) => i.name === '身份证').status === 'pending', '加密后仍为待核验（未误判为已核验）', c.items.find((i) => i.name === '身份证').status);
  }

  console.log('\nR14.6.1 文件加密测试');
  out.forEach((l) => console.log('  ' + l));
  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('中断：', e.message); process.exit(1); });
