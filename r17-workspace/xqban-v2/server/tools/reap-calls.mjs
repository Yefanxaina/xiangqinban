/**
 * 通话会话超时回收（可重复执行）
 * 规则：status='calling' 且 started_at 早于超时阈值 → 标记 missed，并写审计记录
 * 不删除数据，不无条件批量改状态。
 */
import { DatabaseSync } from 'node:sqlite';

const DB = process.env.XQB_DB || 'D:/123/xqban-v2/server/data/xqban.db';
const raw = Number(process.env.XQB_CALL_TIMEOUT_MS || 10 * 60 * 1000);
if (!Number.isFinite(raw) || raw <= 0) {
  console.error('XQB_CALL_TIMEOUT_MS 必须是有限正数');
  process.exit(2);
}
const TIMEOUT_MS = raw;
const dry = process.argv.includes('--dry');

const db = new DatabaseSync(DB);
const now = Date.now();
const stale = db.prepare("SELECT id, initiator, target, started_at FROM call_session WHERE status='calling' AND started_at < ?")
  .all(now - TIMEOUT_MS);

console.log(`数据库：${DB}`);
console.log(`阈值：${Math.round(TIMEOUT_MS / 60000)} 分钟；超时未结束会话：${stale.length} 条`);
stale.forEach((s) => {
  console.log(`  - ${s.id} initiator=${s.initiator} target=${s.target} 创建于 ${new Date(s.started_at).toLocaleString('zh-CN')}`);
});

if (dry || !stale.length) {
  console.log(dry ? '（dry-run，不修改）' : '无需处理');
  process.exit(0);
}

const upd = db.prepare("UPDATE call_session SET status='missed', ended_at=? WHERE id=? AND status='calling'");
const audit = db.prepare(`INSERT INTO notification_delivery(id,channel,target,template,ref_no,status,result,created_at)
  VALUES(?,?,?,?,?,?,?,?)`);
let n = 0;
// 事务：状态变更与审计记录要么都成功，要么都回滚
db.exec('BEGIN IMMEDIATE');
try {
  for (const s of stale) {
    const r = upd.run(now, s.id);
    if (r.changes) {
      audit.run('NTF-REAP-' + s.id, 'inapp', s.initiator, 'call_timeout_reap', s.id, 'queued',
        'internal_audit_only', now);
      n++;
    }
  }
  db.exec('COMMIT');
} catch (e) {
  db.exec('ROLLBACK');
  console.error('收尾失败，已回滚：', e.message);
  process.exit(1);
}
console.log(`已收尾 ${n} 条（标记 missed + 写审计记录）`);
const left = db.prepare("SELECT COUNT(*) AS n FROM call_session WHERE status='calling'").get();
console.log(`剩余 calling：${left.n}`);
