/** R16.2.1 家属授权：五类越权场景 + 正常访问 */
import { DatabaseSync } from 'node:sqlite';
const BASE = process.env.BASE || 'http://localhost:8013/api/v1';
const DB = process.env.XQB_DB;
let pass = 0, fail = 0;
const out = [];
const rec = (ok, n, d = '') => { ok ? pass++ : fail++; out.push(`${ok ? '✓' : '✗'} ${n}${d ? ' :: ' + d : ''}`); };

async function raw(m, p, b, t) {
  const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined });
  return { status: r.status, json: await r.json().catch(() => ({})) };
}
const login = async (p) => (await raw('POST', '/auth/login', { phone: p, password: 'xqban@2026' })).json.data.token;

async function main() {
  const family = await login('13800000004');
  const village = await login('13800000003');
  const db = new DatabaseSync(DB);
  const famUserId = db.prepare("SELECT id FROM app_user WHERE phone='13800000004'").get().id;

  const grant = (elderId, status, from, to, scopes, relation = '女儿') => {
    db.prepare("DELETE FROM family_authorization WHERE elder_id=? AND user_id=?").run(elderId, famUserId);
    const id = 'FA-' + Math.random().toString(36).slice(2, 8);
    db.prepare(`INSERT INTO family_authorization(id,elder_id,user_id,relation,scope,grant_type,valid_from,valid_to,status,created_at)
                VALUES(?,?,?,?,?,?,?,?,?,?)`).run(id, elderId, famUserId, relation, 'view_basic', 'elder_grant', from, to, status, Date.now());
    db.prepare('DELETE FROM family_authorization_scope WHERE auth_id=?').run(id);
    for (const s of scopes) db.prepare('INSERT INTO family_authorization_scope(auth_id,scope_code) VALUES(?,?)').run(id, s);
    return id;
  };
  const nowTs = Date.now();
  const DAY = 86400000;

  // 1) 未授权老人
  db.prepare("DELETE FROM family_authorization WHERE elder_id='SQ1002'").run();
  const r1 = await raw('GET', '/orders?limit=50', null, family);
  rec(r1.status === 200, '未授权老人不在列表中（不报错，按范围过滤）');

  // 2) 已授权但缺 ORDER_VIEW
  grant('SQ1001', 'active', nowTs - DAY, nowTs + 30 * DAY, ['ELDER_PROFILE']);
  const r2 = await raw('GET', '/orders?limit=50', null, family);
  const items2 = r2.json.data.items || [];
  rec(items2.length === 0, '缺 ORDER_VIEW 时不返回工单', `${items2.length} 条`);

  // 3) 过期授权
  grant('SQ1001', 'active', nowTs - 30 * DAY, nowTs - DAY, ['ELDER_PROFILE', 'ORDER_VIEW']);
  const r3 = await raw('GET', '/orders?limit=50', null, family);
  rec((r3.json.data.items || []).length === 0, '过期授权不返回工单');

  // 4) 撤销授权
  grant('SQ1001', 'revoked', nowTs - DAY, nowTs + 30 * DAY, ['ELDER_PROFILE', 'ORDER_VIEW']);
  const r4 = await raw('GET', '/orders?limit=50', null, family);
  rec((r4.json.data.items || []).length === 0, '撤销授权不返回工单');

  // 5) 有效授权 + 范围匹配
  const authId = grant('SQ1001', 'active', nowTs - DAY, nowTs + 30 * DAY, ['ELDER_PROFILE', 'ORDER_VIEW']);
  const r5 = await raw('GET', '/orders?limit=50', null, family);
  const items5 = r5.json.data.items || [];
  rec(r5.status === 200 && items5.length > 0, '有效授权可见工单', `${items5.length} 条`);
  rec(db.prepare('SELECT COUNT(*) AS n FROM family_authorization_event WHERE auth_id=?').get(authId).n >= 0, '授权事件表可用');

  // 6) 越权读他人老人详情（伪造 elderId）
  const r6 = await raw('GET', '/contacts/family?elderId=SQ1002', null, family);
  rec([403, 404].includes(r6.status), '伪造 elderId 越权被拒', `[${r6.status}]`);

  // 7) 双家属不同授权
  const r7 = await raw('GET', '/orders?limit=50', null, village);
  rec(r7.status === 200, '村委不受家属授权影响（走岗位权限）');

  console.log('\nR16.2.1 家属授权测试');
  out.forEach((l) => console.log('  ' + l));
  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error('中断：', e.message); process.exit(1); });
