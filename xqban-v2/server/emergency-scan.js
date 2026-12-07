'use strict';
/**
 * 紧急事件扫描（可被定时任务与接口复用）
 * 规则：
 *  - open / acknowledged 且创建超过 timeoutMs 未被确认 → 升级（幂等）
 *  - upgraded 且升级超过 superviseMs → 生成督办记录（有上限，避免无限通知）
 * 所有写操作在同一事务内，重复执行不会重复升级/重复督办。
 */
const { all, get, run, tx } = require('./db');

const TIMEOUT_MS = () => Number(process.env.XQB_EMG_TIMEOUT_MS || 2 * 60 * 1000);
const HANDLING_MS = () => Number(process.env.XQB_EMG_HANDLING_MS || 10 * 60 * 1000);
const SUPERVISE_MS = () => Number(process.env.XQB_EMG_SUPERVISE_MS || 5 * 60 * 1000);
const MAX_SUPERVISE = () => Number(process.env.XQB_EMG_MAX_SUPERVISE || 3);
const GATEWAY = () => (process.env.XQB_SMS_PROVIDER ? 'queued' : 'gateway_not_configured');

function nextId(prefix, n) {
  return `${prefix}${Date.now()}${String(n).padStart(3, '0')}`;
}

function scan(nowTs = Date.now()) {
  // 整段扫描在单事务内：升级、通知、审计要么全成，要么全回滚
  return tx(() => scanInner(nowTs));
}

function scanInner(nowTs) {
  const timeout = TIMEOUT_MS();
  const handling = HANDLING_MS();
  const supervise = SUPERVISE_MS();
  const maxSup = MAX_SUPERVISE();
  const escalated = [];
  const supervised = [];
  const skipped = [];
  let scanned = 0;
  let failed = 0;

  // 未接警：按首次响应超时
  const openEvents = all(
    `SELECT * FROM emergency_event
      WHERE status = 'open' AND escalated_at IS NULL AND created_at < ?`,
    nowTs - timeout,
  );

  // 已接警但未处置：按接警时间起算的处置超时，与"无人接警"分开
  const ackEvents = all(
    `SELECT * FROM emergency_event
      WHERE status = 'acknowledged' AND escalated_at IS NULL
        AND COALESCE(ack_at, created_at) < ?`,
    nowTs - handling,
  );

  const callees = openEvents.concat(ackEvents);
  scanned = callees.length;

  let i = 0;
  for (const ev of callees) {
    // 并发保护：只有真正把 escalated_at 从 NULL 改成功的那次才算升级
    const r = run(
      `UPDATE emergency_event SET status='upgraded', escalated_at=?
        WHERE id=? AND status IN ('open','acknowledged') AND escalated_at IS NULL`,
      nowTs, ev.id,
    );
    if (!r.changes) { skipped.push({ id: ev.id, reason: 'already-escalated' }); continue; }

    run(`INSERT INTO notification_delivery(id,channel,target,template,ref_no,status,result,created_at)
         VALUES(?,?,?,?,?,?,?,?)`,
      nextId('NTF', ++i), 'inapp', ev.elder_id, 'emergency_escalated', ev.id, 'queued', GATEWAY(), nowTs);
    const reason = ev.status === 'acknowledged'
      ? `接警后 ${Math.round(handling / 60000)} 分钟未完成处置，自动升级`
      : `接警超时 ${Math.round(timeout / 60000)} 分钟无人响应，自动升级`;
    run(`INSERT INTO assignment_log(id,order_no,action,from_user,to_user,reason,actor,at)
         VALUES(?,?,?,?,?,?,?,?)`,
      nextId('AL', i), 'EMG:' + ev.id, 'manual', null, null, reason, 'system', nowTs);
    escalated.push({ id: ev.id, from: ev.status, reason });
  }

  const stale = all(
    `SELECT * FROM emergency_event
      WHERE status='upgraded' AND escalated_at IS NOT NULL AND escalated_at < ?
        AND COALESCE(supervise_count,0) < ?`,
    nowTs - supervise, maxSup,
  );

  let j = 0;
  for (const ev of stale) {
    const r = run(
      `UPDATE emergency_event SET supervise_count = COALESCE(supervise_count,0)+1, last_supervise_at=?
        WHERE id=? AND status='upgraded' AND COALESCE(supervise_count,0) < ?`,
      nowTs, ev.id, maxSup,
    );
    if (!r.changes) { skipped.push({ id: ev.id, reason: 'supervise-raced' }); continue; }

    run(`INSERT INTO notification_delivery(id,channel,target,template,ref_no,status,result,created_at)
         VALUES(?,?,?,?,?,?,?,?)`,
      nextId('NTF', 500 + (++j)), 'inapp', ev.elder_id, 'emergency_supervise', ev.id, 'queued', GATEWAY(), nowTs);
    run(`INSERT INTO assignment_log(id,order_no,action,from_user,to_user,reason,actor,at)
         VALUES(?,?,?,?,?,?,?,?)`,
      nextId('AL', 500 + j), 'EMG:' + ev.id, 'auto', null, null,
      `升级后 ${Math.round(supervise / 60000)} 分钟仍无人处理，第 ${(ev.supervise_count || 0) + 1} 次督办`,
      'system', nowTs);
    supervised.push(ev.id);
  }

  return {
    scanned, escalated, supervised, skipped, failed,
    thresholds: { timeoutMs: timeout, handlingMs: handling, superviseMs: supervise, maxSupervise: maxSup },
  };
}

module.exports = { scan };
