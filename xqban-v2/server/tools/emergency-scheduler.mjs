#!/usr/bin/env node
/**
 * 紧急事件调度进程（独立于 API 服务）
 * - 只负责"定时调用扫描模块 + 记录运行结果 + 处理信号"
 * - 不实现任何业务状态变更（全部在 emergency-scan.js）
 * - 不依赖进程内内存状态：重启后从数据库继续
 *
 * 用法：node server/tools/emergency-scheduler.mjs
 * 环境变量：
 *   XQB_SCHED_INTERVAL_MS   扫描周期（默认 60000）
 *   XQB_SCHED_ONCE=1        只跑一次后退出（用于测试）
 *   XQB_EMG_TIMEOUT_MS      首次升级阈值
 *   XQB_EMG_SUPERVISE_MS    督办阈值
 *   XQB_EMG_MAX_SUPERVISE   督办次数上限
 */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const { scan } = require('../emergency-scan.js');
const { run, all, initSchema } = require('../db.js');

// 调度进程可能先于 API 启动（或独立部署），必须自行确保表结构存在
initSchema();

const INTERVAL = Number(process.env.XQB_SCHED_INTERVAL_MS || 60000);
const ONCE = process.env.XQB_SCHED_ONCE === '1';
const ID = 'SCHED-LEGACY-' + Math.random().toString(36).slice(2, 8);

if (!Number.isFinite(INTERVAL) || INTERVAL < 200) {
  console.error('XQB_SCHED_INTERVAL_MS 必须 >= 200ms');
  process.exit(2);
}

const ENV = (process.env.XQB_ENV || process.env.NODE_ENV || 'development').toLowerCase();
const isProd = ENV === 'production' || ENV === 'prod';
const T = Number(process.env.XQB_EMG_TIMEOUT_MS || 120000);
const H = Number(process.env.XQB_EMG_HANDLING_MS || 600000);
const ALLOW_TEST = process.env.XQB_ALLOW_TEST_THRESHOLDS === '1';

for (const [name, v] of [['XQB_EMG_TIMEOUT_MS', T], ['XQB_EMG_HANDLING_MS', H]]) {
  if (!Number.isFinite(v) || v <= 0) {
    console.error(`${name} 必须是有限正数`);
    process.exit(2);
  }
}

// 正式环境禁止秒级阈值；需要压测时必须显式开 XQB_ALLOW_TEST_THRESHOLDS=1
if (isProd && !ALLOW_TEST && (T < 30000 || H < 30000)) {
  console.error(`[scheduler] 拒绝启动：正式环境阈值过短（timeout=${T}ms, handling=${H}ms）。` +
    '如确需压测，请显式设置 XQB_ALLOW_TEST_THRESHOLDS=1');
  process.exit(3);
}
if (isProd && String(process.env.XQB_DB || '').includes('test-')) {
  console.error('[scheduler] 拒绝启动：正式环境不能指向测试数据库');
  process.exit(3);
}

let running = false;
let stopped = false;

function logRun(startedAt, result, error) {
  try {
    run(
      'INSERT INTO scheduler_run_log(id,started_at,finished_at,scanned,escalated,supervised,error) VALUES(?,?,?,?,?,?,?)',
      ID + '-' + startedAt, startedAt, Date.now(),
      result ? result.scanned : 0,
      result ? result.escalated.length : 0,
      result ? result.supervised.length : 0,
      error ? String(error.message || error) : null,
    );
  } catch (e) {
    // 记录失败不能让调度崩掉，但要打到 stderr 便于外部告警
    console.error('[scheduler] 运行记录写入失败：', e.message);
  }
}

function tick() {
  if (running || stopped) return;         // 防止同进程重叠扫描
  running = true;
  const startedAt = Date.now();
  try {
    const result = scan();
    logRun(startedAt, result, null);
    if (result.escalated.length || result.supervised.length) {
      console.log(`[scheduler] ${new Date().toLocaleTimeString('zh-CN')} 升级 ${result.escalated.length} / 督办 ${result.supervised.length}`);
    }
  } catch (e) {
    console.error('[scheduler] 扫描失败：', e.message);
    logRun(startedAt, null, e);           // 失败也要留痕，供监控查询
  } finally {
    running = false;
  }
}

function shutdown(sig) {
  if (stopped) return;
  stopped = true;
  console.log(`[scheduler] 收到 ${sig}，停止调度`);
  process.exit(0);
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

console.log(`[scheduler] 启动：env=${ENV} 周期=${INTERVAL}ms 首次响应=${T}ms 处置=${H}ms`);
console.log(`[scheduler] 当前库：${process.env.XQB_DB || '(默认)'}`);

tick();                                   // 启动即执行首次扫描（重启恢复）
if (ONCE) {
  const rows = all('SELECT COUNT(*) AS n FROM scheduler_run_log');
  console.log(`[scheduler] 单次模式结束，运行记录 ${rows[0].n} 条`);
  process.exit(0);
}
setInterval(tick, INTERVAL);
