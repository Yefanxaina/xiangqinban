/**
 * 原版六入口接线验证（Node 环境模拟浏览器 + 真实 8012）
 * 验证 serviceEntry 的匹配分支、候诊回落、紧急不阻塞 120
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const jsDir = path.join(here, '..', 'js');

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
globalThis.window = globalThis;

for (const f of ['data.js', 'mock.js', 'api.js']) {
  new Function(fs.readFileSync(path.join(jsDir, f), 'utf8'))();
}

const API = globalThis.XQB_API;
const BASE = process.env.BASE || 'http://localhost:8012/api/v1';
const out = [];
const rec = (ok, n, d = '') => out.push(`${ok ? '✓' : '✗'} ${n}${d ? ' :: ' + d : ''}`);

async function main() {
  API.base = BASE;
  API.mode = 'real';
  const okProbe = await API.probe();
  if (!okProbe) throw new Error('8012 不可达');
  await API.loginV2('13800000001');
  rec(true, '演示身份登录 V2.1');

  // 1) 亲情连线：只返回本人已验证家属
  {
    const r = await API.resolveContacts('FAMILY');
    rec(r.mode === 'select' && r.candidates.every((c) => c.type === 'family'),
      '亲情连线只给家属', `${r.candidates.length} 位`);
    rec(r.candidates.every((c) => c.name), '候选人带姓名', r.candidates.map((c) => c.name).join('、'));
  }

  // 2) 远程问诊：只给在岗空闲村医
  {
    const r = await API.resolveContacts('CLINIC');
    rec(r.candidates.length === 1 && r.candidates[0].name === '李建国', '问诊只匹配空闲村医');
    rec((r.note || '').includes('忙线'), '忙线医生被排除并说明', r.note || '');
  }

  // 3) 社保 / 高龄补贴：不同职责
  {
    const cert = await API.resolveContacts('CERT');
    const sub = await API.resolveContacts('SUBSIDY');
    rec(cert.candidates[0].label !== sub.candidates[0].label, '社保与高龄补贴指向不同人',
      `${cert.candidates[0].label} / ${sub.candidates[0].label}`);
  }

  // 4) 政策播报：不发起通话
  {
    const r = await API.resolveContacts('POLICY');
    rec(r.mode === 'broadcast' && r.candidates.length === 0, '政策播报不进入通话流程');
  }

  // 5) 紧急：多方 + 120，且不代拨
  {
    const r = await API.resolveContacts('RESCUE');
    const types = new Set(r.candidates.map((c) => c.type));
    rec(r.hotline && r.hotline.tel === '120', '紧急呼叫提供 120 直拨');
    rec(types.has('family') && types.has('doctor') && types.has('village'), '多方联络目标', [...types].join(','));
  }

  // 6) 会话：邀请 → 未接
  {
    const fam = (await API.resolveContacts('FAMILY')).candidates[0];
    const c = await API.startCall('family', fam.id);
    rec(c.status === 'calling' && c.gateway === 'not_configured', '创建邀请为 calling 且标注未接网关');
    const m = await API.markMissed(c.sessionId);
    rec(m.status === 'missed' && m.notified === true, '未接 → missed 并生成通知记录');
  }

  // 7) 候诊：入队与查询
  {
    const q = await API.queueConsult(null, '头晕');
    rec(q.status === 'waiting' && q.queueId, '进入候诊队列', `#${q.position}`);
    const me = await API.myQueue();
    rec(me.items.some((x) => x.queueId === q.queueId || x.id === q.queueId), '可查询自己的候诊');
  }

  // 8) 后端不可达：不静默成功
  {
    API.base = 'http://127.0.0.1:9/api/v1';
    let failed = false;
    try { await API.resolveContacts('FAMILY'); } catch { failed = true; }
    rec(failed, '8012 中断时明确失败，不返回假联系人');
    API.base = BASE;
  }

  console.log('\n原版六入口接线测试');
  out.forEach((l) => console.log('  ' + l));
  const fails = out.filter((l) => l.startsWith('✗')).length;
  console.log(`\n结果：${out.length - fails} 通过 / ${fails} 失败`);
  process.exit(fails ? 1 : 0);
}

main().catch((e) => { console.error('中断：', e.message); process.exit(1); });
