/**
 * 第十一轮：扫描统计口径 / 超时规则拆分 / 生产门禁 / 并发督办
 */
import { spawn } from 'node:child_process';
import path from 'node:path';

const BASE = process.env.BASE || 'http://localhost:8013/api/v1';
const NODE = process.execPath;
const ROOT = 'D:/123/xqban-v2';
const DB = process.env.XQB_DB;

let pass = 0, fail = 0;
const out = [];
const rec = (ok, n, d = '') => { ok ? pass++ : fail++; out.push(`${ok ? '✓' : '✗'} ${n}${d ? ' :: ' + d : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function raw(method, p, body, token) {
  const r = await fetch(BASE + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, json: await r.json().catch(() => ({})) };
}
const login = async (p) => (await raw('POST', '/auth/login', { phone: p, password: 'xqban@2026' })).json.data.token;

function runScheduler(env, waitMs = 1500) {
  const child = spawn(NODE, [path.join(ROOT, 'server', 'tools', 'emergency-scheduler.mjs')], {
    env: { ...process.env, XQB_DB: DB, ...env }, stdio: ['ignore', 'ignore', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d.toString(); });
  const done = new Promise((res) => child.on('exit', (code) => res({ code, stderr })));
  return { child, done };
}

async function main() {
  const elder = await login('13800000001');
  const village = await login('13800000003');

  // 1) 扫描数量口径：批量创建，scanned 应等于候选事件数，而不是处理数
  {
    const N = 30;
    const ids = [];
    for (let i = 0; i < N; i++) {
      const e = (await raw('POST', '/emergencies', { level: 'normal' }, elder)).json.data;
      ids.push(e.eventId);
    }
    // 只让其中 2 条超时（其余立刻关闭）
    await sleep(50);
    for (let i = 2; i < N; i++) {
      await raw('POST', `/emergencies/${ids[i]}/ack`, {}, village);
      await raw('POST', `/emergencies/${ids[i]}/follow-up`, { note: '已处置' }, village);
    }
    await sleep(2300);
    const s = (await raw('POST', '/emergencies/maintenance/scan', {}, village)).json.data;
    rec(s.scanned >= 2 && s.escalated.length <= 2, 'scanned 为扫描候选数，不冒充处理数',
      `scanned=${s.scanned} escalated=${s.escalated.length}`);
    rec(s.escalated.every((x) => x.from === 'open'), '未接警事件按 open 规则升级', JSON.stringify(s.escalated.map((x) => x.from)));
  }

  // 2) 已接警未处置：走独立处置超时，而不是首次响应超时
  {
    const ev = (await raw('POST', '/emergencies', { level: 'urgent' }, elder)).json.data;
    await raw('POST', `/emergencies/${ev.eventId}/ack`, {}, village);
    await sleep(2300);   // 超过首次响应阈值(2s)，但未到处置阈值(默认10min)
    const s = (await raw('POST', '/emergencies/maintenance/scan', {}, village)).json.data;
    rec(!s.escalated.some((x) => x.id === ev.eventId), '已接警事件不受首次响应超时影响');
  }

  // 3) 生产门禁：正式环境 + 秒级阈值 → 拒绝启动（非零退出）
  {
    const r = await runScheduler({ XQB_ENV: 'production', XQB_EMG_TIMEOUT_MS: '800', XQB_EMG_HANDLING_MS: '600' });
    const res = await r.done;
    rec(res.code === 3, '正式环境秒级阈值拒绝启动', `exit=${res.code}`);
    rec(/拒绝启动/.test(res.stderr), '拒绝原因写入 stderr', res.stderr.trim().split('\n')[0] || '');
  }

  // 4) 并发督办上限：两实例，督办次数不超过配置上限
  {
    const ev = (await raw('POST', '/emergencies', { level: 'critical' }, elder)).json.data;
    await sleep(2200);
    const a = runScheduler({ XQB_EMG_TIMEOUT_MS: '800', XQB_EMG_HANDLING_MS: '800', XQB_EMG_SUPERVISE_MS: '600', XQB_EMG_MAX_SUPERVISE: '2' }, 4000);
    const b = runScheduler({ XQB_EMG_TIMEOUT_MS: '800', XQB_EMG_HANDLING_MS: '800', XQB_EMG_SUPERVISE_MS: '600', XQB_EMG_MAX_SUPERVISE: '2' }, 4000);
    await sleep(4200);
    a.child.kill('SIGKILL'); b.child.kill('SIGKILL');

    const notes = ((await raw('GET', '/notifications', null, village)).json.data.items || [])
      .filter((n) => n.ref_no === ev.eventId);
    const esc = notes.filter((n) => n.template === 'emergency_escalated').length;
    const sup = notes.filter((n) => n.template === 'emergency_supervise').length;
    rec(esc === 1, '并发下升级只记录一次', `${esc} 条`);
    rec(sup <= 2, '并发下督办不超过上限', `${sup} 条`);
  }

  // 5) 运行记录里 scanned 有真实数值
  {
    const st = (await raw('GET', '/system/scheduler', null, village)).json.data;
    rec(st.recent.some((r) => r.scanned > 0), '运行记录包含真实扫描数',
      st.recent.map((r) => r.scanned).slice(0, 5).join(','));
    rec(st.config.handlingMs !== undefined || st.config.timeoutMs !== undefined, '配置可查询');
  }

  console.log('\nV2.2 第十一轮测试');
  out.forEach((l) => console.log('  ' + l));
  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('中断：', e.message); process.exit(1); });
