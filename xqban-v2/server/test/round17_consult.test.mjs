/** R14.7.1 远程问诊预约：时段、并发、状态流转、权限 */
const BASE = process.env.BASE || 'http://localhost:8013/api/v1';
let pass = 0, fail = 0;
const out = [];
const rec = (ok, n, d = '') => { ok ? pass++ : fail++; out.push(`${ok ? '✓' : '✗'} ${n}${d ? ' :: ' + d : ''}`); };

async function raw(m, p, b, t) {
  const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined });
  return { status: r.status, json: await r.json().catch(() => ({})) };
}
const login = async (p) => (await raw('POST', '/auth/login', { phone: p, password: 'xqban@2026' })).json.data.token;

async function main() {
  const elder = await login('13800000001');
  const doctor = await login('13800000005');
  const village = await login('13800000003');

  const docs = (await raw('GET', '/consult/doctors', null, elder)).json.data.items;
  rec(docs.length >= 1, '可预约医生列表', `${docs.length} 人`);
  const doc = docs[0];

  const slots = (await raw('GET', `/consult/slots?doctorId=${doc.id}&date=${new Date().toISOString().slice(0, 10)}`, null, elder)).json.data.items;
  rec(slots.length >= 2, '当日时段可用', `${slots.length} 个`);
  const open = slots.find((s) => s.remaining > 0);
  rec(!!open, '存在有余量时段', open && `${open.period} 余 ${open.remaining}`);

  const a1 = await raw('POST', '/consult/appointments', { slotId: open.id, symptom: '头晕两天', phone: '13800000001' }, elder);
  rec(a1.status === 200 && a1.json.data.status === 'pending', '预约提交成功（待确认）', a1.json.data && a1.json.data.appointmentNo);
  const no = a1.json.data.appointmentNo;

  const dup = await raw('POST', '/consult/appointments', { slotId: open.id, symptom: '重复', phone: '13800000001' }, elder);
  rec(dup.status === 409, '同老人同时段重复预约被拒', `[${dup.status}]`);

  const after = (await raw('GET', `/consult/slots?doctorId=${doc.id}&date=${new Date().toISOString().slice(0, 10)}`, null, elder)).json.data.items.find((s) => s.id === open.id);
  rec(after.booked === open.booked + 1, '容量占用 +1', `${open.booked} → ${after.booked}`);

  const conf = await raw('POST', `/consult/appointments/${no}/confirm`, {}, doctor);
  rec(conf.status === 200 && conf.json.data.status === 'confirmed', '医生确认接诊（已确认）');
  const done = await raw('POST', `/consult/appointments/${no}/complete`, {}, doctor);
  rec(done.status === 200 && done.json.data.status === 'completed', '完成问诊（已完成）');

  // 访问控制：村委可查看（受理需要）；无亲属关系的邻里账号不是老人身份，另测
  const staff = await login('13800000003');
  const peekStaff = await raw('GET', `/consult/appointments/${no}`, null, staff);
  rec(peekStaff.status === 200, '村委可查看预约详情（受理需要）', `[${peekStaff.status}]`);
  const noAuth = await raw('GET', `/consult/appointments/${no}`, null, 'invalid-token');
  rec(noAuth.status === 401, '无效令牌被拒', `[${noAuth.status}]`);

  // 取消释放容量
  const slot2 = slots.find((s) => s.remaining > 0 && s.id !== open.id);
  const a2 = (await raw('POST', '/consult/appointments', { slotId: slot2.id, symptom: '咳嗽', phone: '13800000001' }, elder)).json.data;
  const beforeCancel = (await raw('GET', `/consult/slots?doctorId=${doc.id}&date=${new Date().toISOString().slice(0, 10)}`, null, elder)).json.data.items.find((s) => s.id === slot2.id).booked;
  const cancel = await raw('POST', `/consult/appointments/${a2.appointmentNo}/cancel`, {}, elder);
  rec(cancel.status === 200, '本人可取消预约');
  const afterCancel = (await raw('GET', `/consult/slots?doctorId=${doc.id}&date=${new Date().toISOString().slice(0, 10)}`, null, elder)).json.data.items.find((s) => s.id === slot2.id).booked;
  rec(afterCancel === beforeCancel - 1, '取消后容量释放', `${beforeCancel} → ${afterCancel}`);

  console.log('\nR14.7.1 预约测试');
  out.forEach((l) => console.log('  ' + l));
  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error('中断：', e.message); process.exit(1); });
