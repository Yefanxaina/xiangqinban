'use strict';
/**
 * 乡亲办 v2 后端 · 数据库层（零依赖，node:sqlite）
 * - 直接执行 工程交付/01-数据模型.sql，约束由数据库保证
 * - 事务封装 tx()，状态变更与流水一致提交
 */
const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = process.env.XQB_DB || path.join(__dirname, 'data', 'xqban.db');
if (!fs.existsSync(path.dirname(DB_PATH))) fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

function initSchema() {
  // schema.sql 由《工程交付/01-数据模型.sql》同步而来（冻结版 DDL）
  const ddl = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  // 幂等建表：把冻结 DDL 转为 IF NOT EXISTS，避免重启报错
  const safe = ddl
    .replace(/CREATE TABLE (?!IF NOT EXISTS)/g, 'CREATE TABLE IF NOT EXISTS ')
    .replace(/CREATE UNIQUE INDEX (?!IF NOT EXISTS)/g, 'CREATE UNIQUE INDEX IF NOT EXISTS ')
    .replace(/CREATE INDEX (?!IF NOT EXISTS)/g, 'CREATE INDEX IF NOT EXISTS ');
  db.exec(safe);

  // 老库平滑升级：app_user.elder_id（SQLite 不支持 ADD COLUMN IF NOT EXISTS）
  const cols = db.prepare("PRAGMA table_info(app_user)").all().map((c) => c.name);
  if (!cols.includes('elder_id')) {
    db.exec('ALTER TABLE app_user ADD COLUMN elder_id TEXT');
  }

  const evCols = db.prepare("PRAGMA table_info(evidence)").all().map((c) => c.name);
  if (evCols.length && !evCols.includes('material')) {
    db.exec('ALTER TABLE evidence ADD COLUMN material TEXT');
  }
  // 逐列迁移，避免新库已含部分列时重复 ALTER
  const evAdd = [
    ['file_path', 'TEXT'], ['mime', 'TEXT'], ['bytes', 'INTEGER'],
    ['sha256', 'TEXT'], ['verified_by', 'TEXT'], ['verified_at', 'INTEGER'],
    ['enc_alg', 'TEXT'], ['enc_iv', 'TEXT'], ['enc_tag', 'TEXT'],
    ['key_wrapped', 'TEXT'], ['key_iv', 'TEXT'], ['key_tag', 'TEXT'], ['key_version', 'TEXT'],
    ['legal_hold', 'INTEGER DEFAULT 0'],
  ];
  if (evCols.length) {
    for (const [col, type] of evAdd) {
      if (!evCols.includes(col)) db.exec(`ALTER TABLE evidence ADD COLUMN ${col} ${type}`);
    }
  }

  const emgCols = db.prepare("PRAGMA table_info(emergency_event)").all().map((c) => c.name);
  if (emgCols.length && !emgCols.includes('supervise_count')) {
    db.exec('ALTER TABLE emergency_event ADD COLUMN supervise_count INTEGER DEFAULT 0');
    db.exec('ALTER TABLE emergency_event ADD COLUMN last_supervise_at INTEGER');
  }

  const userCols = db.prepare("PRAGMA table_info(app_user)").all().map((c) => c.name);
  if (userCols.length && !userCols.includes('village')) {
    db.exec("ALTER TABLE app_user ADD COLUMN village TEXT DEFAULT '三台庄村'");
  }

  const orderCols = db.prepare("PRAGMA table_info(service_order)").all().map((c) => c.name);
  if (orderCols.length && !orderCols.includes('category')) {
    db.exec("ALTER TABLE service_order ADD COLUMN category TEXT");
  }
  if (orderCols.length && !orderCols.includes('assignment_state')) {
    db.exec("ALTER TABLE service_order ADD COLUMN assignment_state TEXT DEFAULT 'pending_assignment'");
  }
  if (orderCols.length && !orderCols.includes('application_data')) {
    db.exec('ALTER TABLE service_order ADD COLUMN application_data TEXT');
  }

  const contactCols = db.prepare("PRAGMA table_info(contact_relation)").all().map((c) => c.name);
  if (contactCols.length && !contactCols.includes('user_id')) {
    db.exec('ALTER TABLE contact_relation ADD COLUMN user_id TEXT');
  }
}

function tx(fn) {
  db.exec('BEGIN');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

const all = (sql, ...p) => db.prepare(sql).all(...p);
const get = (sql, ...p) => db.prepare(sql).get(...p);
const run = (sql, ...p) => db.prepare(sql).run(...p);

/** R16.2.1 授权范围表与审计表（幂等补建，兼容旧库） */
function ensureAuthTables() {
  run(`CREATE TABLE IF NOT EXISTS family_authorization_scope (
    auth_id TEXT NOT NULL, scope_code TEXT NOT NULL, PRIMARY KEY (auth_id, scope_code))`);
  run(`CREATE TABLE IF NOT EXISTS family_authorization_event (
    id TEXT PRIMARY KEY, auth_id TEXT NOT NULL, action TEXT NOT NULL, actor TEXT, note TEXT, at INTEGER NOT NULL)`);
}
ensureAuthTables();

/** R17.2 家庭照护协同：责任服务人员 + 家属授权申请 */
function ensureCollabTables() {
  run(`CREATE TABLE IF NOT EXISTS care_team (
    id TEXT PRIMARY KEY,
    elder_id TEXT NOT NULL REFERENCES elder(id),
    staff_id TEXT NOT NULL REFERENCES app_user(id),
    service_role TEXT NOT NULL CHECK (service_role IN ('doctor','nurse','village_agent','emergency')),
    title TEXT,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','ended')),
    created_at INTEGER NOT NULL,
    UNIQUE (elder_id, staff_id, service_role)
  )`);
  run(`CREATE TABLE IF NOT EXISTS family_auth_request (
    id TEXT PRIMARY KEY,
    elder_id TEXT NOT NULL REFERENCES elder(id),
    family_id TEXT NOT NULL REFERENCES app_user(id),
    scopes TEXT NOT NULL,
    note TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled')),
    created_at INTEGER NOT NULL,
    decided_at INTEGER,
    decided_by TEXT
  )`);
  run('CREATE INDEX IF NOT EXISTS idx_care_team_elder ON care_team(elder_id, status)');
  run('CREATE INDEX IF NOT EXISTS idx_auth_req_elder ON family_auth_request(elder_id, status)');
  run('CREATE INDEX IF NOT EXISTS idx_auth_req_family ON family_auth_request(family_id, status)');
}
ensureCollabTables();

module.exports = { db, initSchema, tx, all, get, run, DB_PATH };
