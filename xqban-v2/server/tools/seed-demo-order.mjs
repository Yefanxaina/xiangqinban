// 演示数据：一条老人诉求 + 一条代买代送工单
const BASE = process.env.BASE || 'http://127.0.0.1:8012/api/v1';

const login = async (phone) => {
  const r = await fetch(`${BASE}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone }),
  });
  const j = await r.json();
  if (!r.ok || j.code !== 0) throw new Error(j.message);
  return j.data.token;
};
const post = async (path, token, body) => {
  const r = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(body || {}),
  });
  const j = await r.json();
  if (!r.ok || j.code !== 0) throw new Error(`${path}: ${j.message}`);
  return j.data;
};

const main = async () => {
  const elder = await login('13800000001');
  const village = await login('13800000003');

  const a = await post('/orders', elder, {
    elderId: 'SQ1001', itemCode: 'MED_INS_ENROLL', itemName: '医保参保协助', line: 'medical', source: 'voice',
    rawText: '我这医保咋整着呢', asrConfidence: 0.91,
  });
  console.log('老人诉求：', a.orderNo);

  const b = await post('/orders', village, {
    elderId: 'SQ1002', itemCode: 'LIFE_BUY', itemName: '代买代送', line: 'life', source: 'village',
  });
  console.log('代买代送：', b.orderNo);
};

main().catch((e) => { console.error('失败：', e.message); process.exit(1); });
