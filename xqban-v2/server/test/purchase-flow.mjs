// 代买代送全流程验证（按 V2.1 角色权限：建单/加商品/报价=代办员；确认=家属；支付=代办员；签收=代办员；结算=村委）
const BASE = process.env.BASE || 'http://127.0.0.1:8012/api/v1';
const out = [];
const ok = (n, d = '') => out.push(`✓ ${n}${d ? ' :: ' + d : ''}`);
const bad = (n, m) => out.push(`✗ ${n} :: ${m}`);

const login = async (phone) => {
  const r = await fetch(`${BASE}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone }),
  });
  return (await r.json()).data.token;
};

const call = async (method, path, token, body) => {
  const r = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json();
  if (!r.ok || j.code !== 0) { const e = new Error(j.message); e.status = r.status; throw e; }
  return j.data;
};

const main = async () => {
  const village = await login('13800000003');
  const agent = await login('13800000002');
  const family = await login('13800000004');

  // 1) 找一条代买代送工单
  const orders = await call('GET', '/orders?limit=50', village);
  const target = orders.items.find((o) => o.itemName === '代买代送' && !['done', 'terminated'].includes(o.platformState));
  if (!target) throw new Error('没有可用的代买代送工单');
  ok('找到代买代送工单', target.no);

  // 2) 建单
  const p = await call('POST', '/purchase/orders', agent, { orderNo: target.no });
  ok('建单成功', p.purchaseId + ' 状态=' + p.status);

  // 3) 加商品（整数分）
  let after = await call('POST', `/purchase/orders/${p.purchaseId}/items`, agent, { name: '降压药（演示）', qty: 2, unitPrice: 1580 });
  ok('加商品', `小计 ${after.items[0].amount} 分`);

  // 4) 报价
  after = await call('POST', `/purchase/orders/${p.purchaseId}/quote`, agent);
  ok('报价', `${after.quoteAmount} 分`);

  // 5) 家属确认
  after = await call('POST', `/purchase/orders/${p.purchaseId}/confirm`, family);
  ok('家属确认报价', after.status);

  // 6) 支付
  after = await call('POST', `/purchase/orders/${p.purchaseId}/pay`, agent, { amount: after.quoteAmount, method: 'cash' });
  ok('支付登记', `已付 ${after.paidAmount} 分，差额 ${after.diff}`);

  // 7) 证据（属于同一服务工单）
  const ev = await call('POST', '/evidence', agent, {
    orderNo: target.no, type: 'service_photo', fileRef: 'demo-photo-ref', mime: 'image/jpeg', size: 204800,
  });
  ok('上传签收凭证（演示引用）', ev.evidenceId);

  // 8) 签收
  after = await call('POST', `/purchase/orders/${p.purchaseId}/sign`, agent, { evidenceId: ev.evidenceId });
  ok('签收', after.status);

  // 9) 结算
  after = await call('POST', `/purchase/orders/${p.purchaseId}/settle`, village);
  ok('结算', `${after.status}，差额 ${after.diff}`);

  // 10) 复查（刷新后状态仍正确）
  const again = await call('GET', `/purchase/orders/${p.purchaseId}`, village);
  ok('复查持久化', `${again.status} / 商品 ${again.items.length} 条 / 支付 ${again.payments.length} 条`);

  // 11) 重复建单应被拒绝
  try {
    await call('POST', '/purchase/orders', agent, { orderNo: target.no });
    bad('同工单重复建单应被拒绝', '却成功了');
  } catch (e) { ok('同工单重复建单被拒绝', `[${e.status}] ${e.message}`); }

  console.log('\n代买代送全流程');
  out.forEach((l) => console.log('  ' + l));
  const fails = out.filter((l) => l.startsWith('✗')).length;
  console.log(`\n结果：${out.length - fails} 通过 / ${fails} 失败`);
  process.exit(fails ? 1 : 0);
};

main().catch((e) => { console.error('中断：', e.message); process.exit(1); });
