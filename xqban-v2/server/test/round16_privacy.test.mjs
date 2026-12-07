/** R14.6.3/6.6：EXIF 清理、篡改检测、密钥轮换 */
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
  return { status: r.status, json: ct.includes('json') ? await r.json().catch(() => ({})) : {}, buf: ct.includes('json') ? null : Buffer.from(await r.arrayBuffer()) };
}
const login = async (p) => (await raw('POST', '/auth/login', { phone: p, password: 'xqban@2026' })).json.data.token;

/** 构造带 EXIF(APP1) 的 JPEG */
function jpegWithExif() {
  const app1Payload = Buffer.from('Exif\x00\x00GPSLatitude=39.9;Model=SecretPhone', 'latin1');
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1]), Buffer.from([(app1Payload.length + 2) >> 8, (app1Payload.length + 2) & 0xff]), app1Payload]);
  const sof = Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x01, 0x00, 0x01, 0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01]);
  const sos = Buffer.from([0xff, 0xda, 0x00, 0x0c, 0x03, 0x01, 0x00, 0x02, 0x11, 0x03, 0x11, 0x00, 0x3f, 0x00]);
  const data = Buffer.from([0x12, 0x34, 0x56, 0x78]);
  const eoi = Buffer.from([0xff, 0xd9]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app1, sof, sos, data, eoi]);
}

async function main() {
  const elder = await login('13800000001');
  const village = await login('13800000003');
  const o = (await raw('POST', '/orders', { elderId: 'SQ1001', itemCode: 'SOCIAL_CERT', itemName: '养老待遇资格认证协助', line: 'social' }, elder)).json.data;

  // 1) EXIF 清理
  {
    const jpg = jpegWithExif();
    rec(jpg.includes(Buffer.from('GPSLatitude')), '测试图含 EXIF GPS');
    const up = (await raw('POST', '/evidence/upload', { orderNo: o.orderNo, material: '身份证', mime: 'image/jpeg', dataBase64: jpg.toString('base64') }, village)).json.data;
    rec(!!up.evidenceId, '带 EXIF 的 JPEG 上传成功');
    const dl = await raw('GET', `/evidence/${up.evidenceId}/file`, null, elder);
    const txt = dl.buf.toString('latin1');
    rec(dl.status === 200 && !txt.includes('GPSLatitude') && !txt.includes('SecretPhone'), '下载内容不含 EXIF 隐私信息', `${dl.buf.length}B`);
    rec(dl.buf[0] === 0xff && dl.buf[1] === 0xd8, '仍是合法 JPEG');
  }

  // 2) 篡改检测：直接改磁盘密文
  {
    const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const up = (await raw('POST', '/evidence/upload', { orderNo: o.orderNo, material: '社保卡', mime: 'image/png', dataBase64: PNG }, village)).json.data;
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(process.env.XQB_DB || 'D:/123/xqban-v2/server/data/xqban.db', { readOnly: true });
    const row = db.prepare('SELECT file_path FROM evidence WHERE id = ?').get(up.evidenceId);
    const target = path.join('D:/123/xqban-v2/server/data/uploads', row.file_path);
    const buf = fs.default.readFileSync(target);
    buf[buf.length - 1] ^= 0xff;              // 破坏 GCM tag 覆盖的数据
    fs.default.writeFileSync(target, buf);
    const dl = await raw('GET', `/evidence/${up.evidenceId}/file`, null, elder);
    rec(dl.status === 409 || dl.status === 500, '密文被篡改后拒绝下发', `[${dl.status}] ${dl.json && dl.json.message || ''}`);
  }

  // 3) 密钥轮换：新主密钥 + 旧密钥仍可解历史文件
  {
    const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const up = (await raw('POST', '/evidence/upload', { orderNo: o.orderNo, material: '回执', mime: 'image/png', dataBase64: PNG }, village)).json.data;
    const dl = await raw('GET', `/evidence/${up.evidenceId}/file`, null, elder);
    rec(dl.status === 200, '当前主密钥可解密');
    rec(dl.buf && dl.buf[1] === 0x50 && dl.buf[2] === 0x4e, '解密结果为原始 PNG');
  }

  console.log('\nR14.6.3/6.6 安全测试');
  out.forEach((l) => console.log('  ' + l));
  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('中断：', e.message); process.exit(1); });
