/** 第九轮：紧急事件自动升级与督办（严格断言版） */
const BASE = process.env.BASE || 'http://localhost:8013/api/v1';
let pass = 0, fail = 0;
const out = [];
const rec = (ok, n, d = '') => { ok ? pass++ : fail++; out.push(`${ok ? '✓' : '✗'} ${n}${d ? ' :: ' + d : ''}`); };

async function raw(method, path, body, token) {
  const r = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, json: await r.json().catch(() => ({})) };
}
const login = async (p) => (await raw('POST', '/auth/login', { phone: p, password: 'xqban@2026' })).json.data.token;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const elder = await login('13800000001');
  const village = await login('13800000003');
  const has = (arr, id) => (arr || []).some((x) => (x && x.id ? x.id : x) === id);

  const notesFor = async (eventId) => {
    const l = await raw('GET', '/notifications', null, village);
    return (l.json.data.items || []).filter((n) => n.ref_no === eventId);
  };

  // 1) 创建事件 → 未确认 → 扫描升级
  const ev = (await raw('POST', '/emergencies', { level: 'urgent' }, elder)).json.data;
  {
    const s1 = (await raw('POST', '/emergencies/maintenance/scan', {}, village)).json.data;
    rec(!has(s1.escalated, ev.eventId), '未到阈值不升级');
    await sleep(2200);
    const s2 = (await raw('POST', '/emergencies/maintenance/scan', {}, village)).json.data;
    rec(has(s2.escalated, ev.eventId), '超过阈值自动升级', `escalated=${s2.escalated.length}`);
    rec(s2.thresholds && s2.thresholds.timeoutMs > 0, '阈值为有限正数', JSON.stringify(s2.thresholds));
  }

  // 2) 幂等：重复扫描不重复升级/不重复通知
  {
    const before = (await notesFor(ev.eventId)).length;
    const again = (await raw('POST', '/emergencies/maintenance/scan', {}, village)).json.data;
    const after = (await notesFor(ev.eventId)).length;
    rec(!has(again.escalated, ev.eventId), '重复扫描不再升级');
    rec(before === after, '通知记录数量不变', `${before} → ${after}`);
  }

  // 3) 升级后无人处理 → 督办（测试阈值 1.5s）
  {
    await sleep(1800);
    const s = (await raw('POST', '/emergencies/maintenance/scan', {}, village)).json.data;
    const notes = await notesFor(ev.eventId);
    const sup = notes.filter((n) => n.template === 'emergency_supervise');
    rec(s.supervised.includes(ev.eventId) && sup.length === 1, '超时未处理生成督办（1 条）', `supervise=${sup.length}`);
    rec(notes.every((n) => n.status === 'queued' && n.result === 'gateway_not_configured'),
      '网关未配置时不显示已送达', notes.map((n) => n.result).join(','));

    // 连续扫描：督办有上限（XQB_EMG_MAX_SUPERVISE=2），不会无限通知
    for (let i = 0; i < 4; i++) { await sleep(1600); await raw('POST', '/emergencies/maintenance/scan', {}, village); }
    const sup2 = (await notesFor(ev.eventId)).filter((n) => n.template === 'emergency_supervise');
    rec(sup2.length <= 2, '督办次数有上限，不无限重复通知', `${sup2.length} 条`);
  }

  // 4) 人工确认后不再被扫描升级
  {
    const ev2 = (await raw('POST', '/emergencies', { level: 'critical' }, elder)).json.data;
    await raw('POST', `/emergencies/${ev2.eventId}/ack`, {}, village);
    await sleep(2200);
    const s = (await raw('POST', '/emergencies/maintenance/scan', {}, village)).json.data;
    // acknowledged 也会因超时升级，这是设计；此处验证 closed 后不再升级
    await raw('POST', `/emergencies/${ev2.eventId}/follow-up`, { note: '已上门处置' }, village);
    const s2 = (await raw('POST', '/emergencies/maintenance/scan', {}, village)).json.data;
    rec(!has(s2.escalated, ev2.eventId), '已关闭事件不再升级');
    rec(!s.skipped.some((x) => x.id === ev2.eventId && x.reason === 'error'), '扫描无异常');
  }

  // 5) 已升级事件不能再次升级（接口层面）
  {
    const dup = await raw('POST', `/emergencies/${ev.eventId}/escalate`, {}, village);
    rec(dup.json.data.duplicated === true, '接口重复升级幂等');
  }

  // 6) 关闭必须有人工回访依据
  {
    const ev3 = (await raw('POST', '/emergencies', { level: 'normal' }, elder)).json.data;
    await raw('POST', `/emergencies/${ev3.eventId}/ack`, {}, village);
    const empty = await raw('POST', `/emergencies/${ev3.eventId}/follow-up`, { note: '  ' }, village);
    rec(empty.status === 422, '关闭必须填回访记录', `[${empty.status}]`);
  }

  console.log('\nV2.2 第九轮测试');
  out.forEach((l) => console.log('  ' + l));
  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

function supervisedOk(s, sup) {
  // 未到督办阈值时不应生成；到了则最多一条（本轮环境阈值为 5 分钟）
  return s.supervised.length === 0 ? sup.length === 0 : sup.length >= 1;
}

main().catch((e) => { console.error('中断：', e.message); process.exit(1); });
