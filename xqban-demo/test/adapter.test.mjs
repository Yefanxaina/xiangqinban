/**
 * 原版适配层集成测试（Node 环境模拟浏览器）
 * 验证：混合模式走真实后端 / 失败不回退 / 模拟模式打标
 * 用法：node test/adapter.test.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const jsDir = path.join(here, '..', 'js');

// --- 浏览器环境垫片 ---
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
globalThis.window = globalThis;

for (const f of ['data.js', 'mock.js', 'api.js']) {
  const code = fs.readFileSync(path.join(jsDir, f), 'utf8');
  new Function(code)();
}

const API = globalThis.XQB_API;
const out = [];
const ok = (n, d = '') => out.push(`✓ ${n}${d ? ' :: ' + d : ''}`);
const bad = (n, m) => out.push(`✗ ${n} :: ${m}`);

const BASE = process.env.BASE || 'http://localhost:8012/api/v1';

async function main() {
  API.base = BASE;
  API.mode = 'mixed';

  const reachable = await API.probe();
  if (!reachable) throw new Error('V2.1 后端不可达，请先启动 8012');
  ok('探测到 V2.1 后端');

  const user = await API.loginV2('13800000001');
  ok('演示身份登录 V2.1', `${user.name} / ${user.role}`);

  // 1) 真实业务：创建工单
  const created = await API.call('orderCreate', { elderId: 'SQ1001', svc: 'clinic', channel: '小程序 · 语音' });
  const orderNo = created && created.data && created.data.no;
  if (!orderNo) throw new Error('未返回真实工单号');
  ok('创建工单成功（真实后端）', orderNo);
  created.__source === 'v2' ? ok('返回标记来源 v2') : bad('来源标记', String(created.__source));

  // 2) 列表能查到同一工单
  const list = await API.call('orderList', {});
  const hit = (list.data.orders || []).find((o) => o.no === orderNo);
  hit ? ok('列表可查到该工单', `${list.data.orders.length} 条`) : bad('列表缺少该工单', '');
  hit && hit.platformState ? ok('已映射平台状态', hit.platformState) : bad('状态映射', '');

  // 3) 后端不可达：必须抛错，不能伪造成功
  API.base = 'http://127.0.0.1:9/api/v1';
  let failed = null;
  try {
    await API.call('orderCreate', { elderId: 'SQ1001', svc: 'cert', channel: '小程序 · 语音' });
  } catch (e) {
    failed = e;
  }
  failed ? ok('后端不可达时明确抛错', `${failed.kind} / ${failed.message}`) : bad('后端不可达', '竟然成功了');
  failed && failed.kind === API.ERR.NET ? ok('错误类型归类为网络错误') : bad('错误归类', failed && failed.kind);

  // 4) 模拟模式：显式打标
  API.base = BASE;
  API.mode = 'mock';
  const m = await API.call('orderCreate', { elderId: 'SQ1001', svc: 'cert', channel: '小程序 · 语音' });
  m && m.__source === 'mock' && m.__fallback === true
    ? ok('模拟模式返回带 __source/__fallback 标记')
    : bad('模拟标记', JSON.stringify(m && { s: m.__source, f: m.__fallback }));

  // 5) 真实模式下展示类功能失败也不静默回退
  API.mode = 'real';
  API.base = 'http://127.0.0.1:9/api/v1';
  let realFail = null;
  try { await API.call('policyList', {}); } catch (e) { realFail = e; }
  realFail ? ok('real 模式展示类失败同样抛错') : bad('real 模式回退', '竟然回退了 Mock');

  console.log('\n原版适配层测试');
  out.forEach((l) => console.log('  ' + l));
  const fails = out.filter((l) => l.startsWith('✗')).length;
  console.log(`\n结果：${out.length - fails} 通过 / ${fails} 失败`);
  process.exit(fails ? 1 : 0);
}

main().catch((e) => { console.error('中断：', e.message); process.exit(1); });
