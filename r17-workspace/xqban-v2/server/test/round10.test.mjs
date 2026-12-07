/**
 * 第十轮：调度自动运行 / 重启恢复 / 并发保护 / 运行监控
 * 说明：本测试会自行拉起"调度进程"，验证不依赖人工调用接口也能升级。
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';

const BASE = process.env.BASE || 'http://localhost:8013/api/v1';
const NODE = process.execPath;
const ROOT = 'D:/123/xqban-v2';
const DB = process.env.XQB_DB || path.join(ROOT, 'server', 'data', 'round10.db');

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

function startScheduler(tag) {
  const child = spawn(NODE, [path.join(ROOT, 'server', 'tools', 'emergency-scheduler.mjs')], {
    env: { ...process.env, XQB_DB: DB, XQB_SCHED_INTERVAL_MS: '300',
      XQB_EMG_TIMEOUT_MS: '800', XQB_EMG_SUPERVISE_MS: '600', XQB_EMG_MAX_SUPERVISE: '2' },
    stdio: 'ignore',
  });
  child._tag = tag;
  return child;
}

async function main() {
  const elder = await login('13800000001');
  const village = await login('13800000003');

  const ev = (await raw('POST', '/emergencies', { level: 'critical' }, elder)).json.data;

  // 1) 启动调度，不手动调用扫描接口
  const s1 = startScheduler('s1');
  await sleep(2600);
  {
    const n = ((await raw('GET', '/notifications', null, village)).json.data.items || [])
      .filter((x) => x.ref_no === ev.eventId);
    const escalated = n.some((x) => x.template === 'emergency_escalated');
    rec(escalated, '调度进程自动升级（无需人工调用接口）', `通知 ${n.length} 条`);

    const sup = n.filter((x) => x.template === 'emergency_supervise');
    rec(sup.length >= 1, '无人处理时自动督办', `${sup.length} 条`);
  }

  // 2) 运行记录可查询
  {
    const st = (await raw('GET', '/system/scheduler', null, village)).json.data;
    rec(st.recent.length > 0, '运行记录已落库', `${st.recent.length} 条`);
    // 最近一条可能是"扫描中"（finishedAt 为空），只要存在已完成记录即可
    rec(st.recent.some((r) => r.finishedAt), '记录含开始/结束时间');
    rec(st.config.testMode === true, '能识别秒级测试阈值', JSON.stringify(st.config));
    rec(st.config.intervalMs > 0, '周期配置可见');
  }

  // 3) 重启恢复：杀掉后重新启动，仍能继续处理新事件
  {
    s1.kill('SIGKILL');
    await sleep(400);
    const ev2 = (await raw('POST', '/emergencies', { level: 'urgent' }, elder)).json.data;
    const s2 = startScheduler('s2');
    await sleep(2600);
    const n2 = ((await raw('GET', '/notifications', null, village)).json.data.items || [])
      .filter((x) => x.ref_no === ev2.eventId);
    rec(n2.some((x) => x.template === 'emergency_escalated'), '调度重启后仍能处理新事件');
    s2.kill('SIGKILL');
    await sleep(300);
  }

  // 4) 两实例并发：不重复升级
  {
    const ev3 = (await raw('POST', '/emergencies', { level: 'urgent' }, elder)).json.data;
    const a = startScheduler('a');
    const b = startScheduler('b');
    await sleep(2600);
    const notes = ((await raw('GET', '/notifications', null, village)).json.data.items || [])
      .filter((x) => x.ref_no === ev3.eventId && x.template === 'emergency_escalated');
    rec(notes.length === 1, '两实例并发只升级一次', `${notes.length} 条`);
    a.kill('SIGKILL'); b.kill('SIGKILL');
    await sleep(300);
  }

  // 5) 关闭的事件不再升级 / 督办
  {
    const ev4 = (await raw('POST', '/emergencies', { level: 'normal' }, elder)).json.data;
    await raw('POST', `/emergencies/${ev4.eventId}/ack`, {}, village);
    await raw('POST', `/emergencies/${ev4.eventId}/follow-up`, { note: '已上门处置' }, village);
    const s = startScheduler('s3');
    await sleep(1800);
    const n4 = ((await raw('GET', '/notifications', null, village)).json.data.items || [])
      .filter((x) => x.ref_no === ev4.eventId && /escalated|supervise/.test(x.template));
    rec(n4.length === 0, '已关闭事件不再升级或督办');
    s.kill('SIGKILL');
  }

  console.log('\nV2.2 第十轮测试');
  out.forEach((l) => console.log('  ' + l));
  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('中断：', e.message); process.exit(1); });
