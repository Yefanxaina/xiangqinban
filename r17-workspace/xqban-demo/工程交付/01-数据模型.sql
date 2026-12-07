-- ============================================================
-- 乡亲办 · 数据模型 v2.1（冻结）
-- 目标库：SQLite / PostgreSQL 兼容写法；MySQL 8 需把 TEXT 的 CHECK
--         改为 ENUM 或应用层校验，并调整布尔类型。
-- 原则：1) 状态与结果分离 2) 模拟全链路可追溯 3) 资金独立流水
--       4) 授权实时校验 5) 状态变更走事务 6) 外部日志脱敏
-- ============================================================

PRAGMA foreign_keys = ON;

-- ---------- 基础：用户与老人 ----------
CREATE TABLE app_user (
  id            TEXT PRIMARY KEY,
  phone         TEXT NOT NULL UNIQUE,          -- 展示与登录，落库前脱敏存储
  name          TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('elder','family','village','agent','doctor','nurse','town')),
  org           TEXT,                          -- 村委/卫生室/镇便民中心
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  created_at    INTEGER NOT NULL,
  last_login_at INTEGER
);

CREATE TABLE elder (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  id_card_hash  TEXT NOT NULL,                 -- 只存哈希，不存明文
  id_card_mask  TEXT NOT NULL,                 -- 610629********2972
  gender        TEXT,
  birth_year    INTEGER,
  village       TEXT NOT NULL,
  group_name    TEXT NOT NULL,
  living        TEXT,                          -- 独居/与子女同住/与老伴同住
  chronic       TEXT,
  bedridden     INTEGER NOT NULL DEFAULT 0,
  phone_mask    TEXT,
  guardian_name TEXT,
  guardian_phone_mask TEXT,
  created_at    INTEGER NOT NULL
);
CREATE INDEX idx_elder_village ON elder(village, group_name);

-- ---------- 家属授权 / 同意 / 审计 ----------
CREATE TABLE family_authorization (
  id            TEXT PRIMARY KEY,
  elder_id      TEXT NOT NULL REFERENCES elder(id),
  user_id       TEXT NOT NULL REFERENCES app_user(id),
  relation      TEXT NOT NULL,
  scope         TEXT NOT NULL,                 -- view_basic,view_health,operate,receive_alert
  grant_type    TEXT NOT NULL CHECK (grant_type IN ('elder_grant','village_witness','default_alert')),
  valid_from    INTEGER NOT NULL,
  valid_to      INTEGER NOT NULL,
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked','expired')),
  revoked_by    TEXT, revoked_at INTEGER, revoke_reason TEXT,
  created_at    INTEGER NOT NULL
);
CREATE INDEX idx_auth_lookup ON family_authorization(user_id, elder_id, status);
CREATE UNIQUE INDEX uq_auth ON family_authorization(elder_id, user_id);

CREATE TABLE consent_record (
  id            TEXT PRIMARY KEY,
  elder_id      TEXT NOT NULL REFERENCES elder(id),
  item          TEXT NOT NULL CHECK (item IN ('face','health','location','voice','idcard')),
  method        TEXT NOT NULL CHECK (method IN ('checkbox','voice','signature')),
  version       TEXT NOT NULL,
  granted_at    INTEGER NOT NULL,
  withdrawn_at  INTEGER
);

CREATE TABLE access_audit (
  id            TEXT PRIMARY KEY,
  actor_id      TEXT NOT NULL,
  actor_role    TEXT NOT NULL,
  target_elder  TEXT NOT NULL,
  field_scope   TEXT NOT NULL,
  reason        TEXT NOT NULL,                 -- 业务事由，必填
  at            INTEGER NOT NULL,
  ip            TEXT, device TEXT
);
CREATE INDEX idx_audit_target ON access_audit(target_elder, at);

-- ---------- 工单主表（三层状态） ----------
CREATE TABLE service_order (
  no                TEXT PRIMARY KEY,          -- 工单号 XQB...
  elder_id          TEXT NOT NULL REFERENCES elder(id),
  item_code         TEXT NOT NULL,             -- 事项编码
  item_name         TEXT NOT NULL,
  line              TEXT NOT NULL CHECK (line IN ('social','medical','civil','health','life')),
  source            TEXT NOT NULL CHECK (source IN ('voice','family','village','system')),
  -- 第一层：平台工单状态
  platform_state    TEXT NOT NULL DEFAULT 'pending_accept'
                    CHECK (platform_state IN ('pending_accept','processing','need_materials','awaiting_external','done','terminated')),
  -- 第二层：外部业务结果
  business_conclusion TEXT NOT NULL DEFAULT 'unknown'
                    CHECK (business_conclusion IN ('unknown','pending','success','failed','na')),
  result_source     TEXT NOT NULL DEFAULT 'mock'
                    CHECK (result_source IN ('mock','manual','official')),
  evidence_verified INTEGER NOT NULL DEFAULT 0,
  evidence_verifier TEXT,
  evidence_verified_at INTEGER,
  -- 第三层：台账结论
  ledger_conclusion TEXT NOT NULL DEFAULT 'follow_up'
                    CHECK (ledger_conclusion IN ('verified','assisted','closed','follow_up')),
  closed_scope      TEXT CHECK (closed_scope IN ('this_round','no_follow_up')),
  close_reason_code TEXT,
  -- 办理信息
  assignee_id       TEXT,
  assignee_name     TEXT,
  assigned_at       INTEGER,
  promise_deadline  INTEGER,
  created_at        INTEGER NOT NULL,
  updated_at        INTEGER NOT NULL,
  closed_at         INTEGER,
  terminate_reason  TEXT,
  CHECK (platform_state <> 'done'   OR (evidence_verified = 1 AND business_conclusion IN ('success','na') AND result_source <> 'mock')),
  CHECK (ledger_conclusion <> 'closed' OR (closed_scope IS NOT NULL AND close_reason_code IS NOT NULL)),
  CHECK (business_conclusion <> 'success' OR result_source <> 'mock' OR platform_state <> 'done')
);
CREATE INDEX idx_order_state ON service_order(platform_state, promise_deadline);
CREATE INDEX idx_order_elder ON service_order(elder_id, created_at);

-- ---------- 状态流水 / 事件 / 证据 / 派单 / 回访 ----------
CREATE TABLE status_log (
  id        TEXT PRIMARY KEY,
  order_no  TEXT NOT NULL REFERENCES service_order(no),
  from_state TEXT NOT NULL, to_state TEXT NOT NULL,
  actor_id  TEXT NOT NULL, actor_role TEXT NOT NULL,
  reason    TEXT, at INTEGER NOT NULL
);
CREATE INDEX idx_status_order ON status_log(order_no, at);

CREATE TABLE order_event (
  id        TEXT PRIMARY KEY,
  order_no  TEXT NOT NULL REFERENCES service_order(no),
  event_type TEXT NOT NULL CHECK (event_type IN
    ('accept','reject','return','remind','material_added','submit_external','external_result','elder_confirm','sign','cancel')),
  actor_id  TEXT NOT NULL, payload TEXT, at INTEGER NOT NULL
);
CREATE INDEX idx_event_order ON order_event(order_no, at);

CREATE TABLE evidence (
  id        TEXT PRIMARY KEY,
  order_no  TEXT NOT NULL REFERENCES service_order(no),
  type      TEXT NOT NULL CHECK (type IN ('material','receipt','service_photo','signature','payment','other')),
  file_ref  TEXT NOT NULL,                     -- 文件存储引用，不存二进制
  uploader  TEXT NOT NULL, uploaded_at INTEGER NOT NULL,
  watermark TEXT,                              -- 时间+地点
  verified  INTEGER NOT NULL DEFAULT 0,
  verifier  TEXT, verified_at INTEGER, verify_note TEXT
);
CREATE INDEX idx_evidence_order ON evidence(order_no);

CREATE TABLE dispatch (
  id        TEXT PRIMARY KEY,
  order_no  TEXT NOT NULL REFERENCES service_order(no),
  to_user   TEXT NOT NULL, to_name TEXT NOT NULL,
  by_user   TEXT NOT NULL, at INTEGER NOT NULL,
  accept_at INTEGER, sign_at INTEGER
);

CREATE TABLE visit (
  id        TEXT PRIMARY KEY,
  order_no  TEXT NOT NULL REFERENCES service_order(no),
  satisfaction INTEGER CHECK (satisfaction BETWEEN 1 AND 5),
  issue     TEXT, visitor TEXT NOT NULL, at INTEGER NOT NULL
);

-- ---------- 医保参保核对台账（按年度） ----------
CREATE TABLE insurance_household (
  id            TEXT PRIMARY KEY,
  household_no  TEXT NOT NULL,
  village       TEXT NOT NULL, group_name TEXT NOT NULL,
  year          INTEGER NOT NULL,
  head_elder_id TEXT,
  member_total  INTEGER NOT NULL DEFAULT 0,
  verified_cnt  INTEGER NOT NULL DEFAULT 0,
  paid_cnt      INTEGER NOT NULL DEFAULT 0,
  no_need_cnt   INTEGER NOT NULL DEFAULT 0,
  open_cnt      INTEGER NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  updated_at    INTEGER NOT NULL,
  UNIQUE (household_no, year)
);

CREATE TABLE insurance_person_record (
  id            TEXT PRIMARY KEY,
  household_id  TEXT NOT NULL REFERENCES insurance_household(id),
  elder_id      TEXT REFERENCES elder(id),
  person_name   TEXT NOT NULL,
  id_card_hash  TEXT,
  year          INTEGER NOT NULL,
  insure_type   TEXT NOT NULL DEFAULT 'unknown'
                CHECK (insure_type IN ('resident','employee','student','none','unknown')),
  verify_method TEXT CHECK (verify_method IN ('door','phone','family','system_list')),
  reason_code   TEXT,
  conclusion_code TEXT CHECK (conclusion_code IN
    ('resident_paid','resident_subsidized','employee_insured','out_migrated','deceased','refused','unreachable','pending_payment')),
  closed_scope  TEXT CHECK (closed_scope IN ('this_round','no_follow_up')),
  handled_by    TEXT, handled_at INTEGER,
  evidence_id   TEXT REFERENCES evidence(id),
  note          TEXT,
  updated_at    INTEGER NOT NULL
);
CREATE INDEX idx_insur_person ON insurance_person_record(household_id, conclusion_code);

-- ---------- 代买代送：商品行 + 资金流水 ----------
CREATE TABLE purchase_order (
  id            TEXT PRIMARY KEY,
  order_no      TEXT NOT NULL REFERENCES service_order(no),
  shop_name     TEXT,
  quote_amount  INTEGER,                        -- 分
  quote_at      INTEGER, quote_by TEXT,
  confirmed_by  TEXT, confirmed_at INTEGER,     -- 老人或家属确认报价
  status        TEXT NOT NULL DEFAULT 'quoting'
                CHECK (status IN ('quoting','confirmed','buying','delivering','awaiting_sign','signed','settled','cancelled')),
  created_at    INTEGER NOT NULL
);

CREATE TABLE purchase_order_item (
  id        TEXT PRIMARY KEY,
  purchase_id TEXT NOT NULL REFERENCES purchase_order(id),
  name      TEXT NOT NULL, qty REAL NOT NULL,
  unit      TEXT, unit_price INTEGER NOT NULL, amount INTEGER NOT NULL,
  need_prescription INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE purchase_payment (
  id        TEXT PRIMARY KEY,
  purchase_id TEXT NOT NULL REFERENCES purchase_order(id),
  kind      TEXT NOT NULL CHECK (kind IN ('quote','pay','refund','supplement')),
  amount    INTEGER NOT NULL,
  method    TEXT CHECK (method IN ('cash','family_pay','village_advance','online')),
  payer     TEXT, receipt_evidence_id TEXT REFERENCES evidence(id),
  at        INTEGER NOT NULL,
  note      TEXT
);
CREATE INDEX idx_pay_purchase ON purchase_payment(purchase_id, kind);

-- ---------- 外部接口日志（脱敏） ----------
CREATE TABLE external_request_log (
  id            TEXT PRIMARY KEY,
  order_no      TEXT,
  adapter       TEXT NOT NULL,                 -- wechat_rtc / face / asr / policy / insurance
  endpoint      TEXT NOT NULL,
  request_masked TEXT,                         -- 脱敏后请求
  response_masked TEXT,
  result_source TEXT NOT NULL CHECK (result_source IN ('mock','manual','official')),
  status_code   INTEGER,
  idempotency_key TEXT,
  at            INTEGER NOT NULL
);
CREATE UNIQUE INDEX uq_ext_idem ON external_request_log(idempotency_key);

-- ---------- AI 识别记录 ----------
CREATE TABLE ai_intent_record (
  id            TEXT PRIMARY KEY,
  order_no      TEXT,
  elder_id      TEXT,
  audio_ref     TEXT,
  asr_text      TEXT NOT NULL,
  asr_confidence REAL,
  candidates    TEXT,                          -- JSON: [{intent,score}]
  corrected_intent TEXT,
  corrected_by  TEXT,
  model_version TEXT NOT NULL,
  at            INTEGER NOT NULL
);

-- ---------- 政策库与送达 ----------
CREATE TABLE policy (
  id            TEXT PRIMARY KEY,
  code          TEXT UNIQUE,
  title         TEXT NOT NULL,
  source_org    TEXT NOT NULL,
  source_url    TEXT,
  region_code   TEXT NOT NULL,                 -- 省市县镇村
  target_group  TEXT,
  status        TEXT NOT NULL CHECK (status IN ('draft','review','published','revoked')),
  effective_from INTEGER, effective_to INTEGER,
  version       TEXT NOT NULL DEFAULT 'v1',
  owner_user    TEXT NOT NULL,                 -- 更新责任人
  updated_at    INTEGER NOT NULL
);

CREATE TABLE policy_delivery (
  id        TEXT PRIMARY KEY,
  policy_id TEXT NOT NULL REFERENCES policy(id),
  elder_id  TEXT NOT NULL REFERENCES elder(id),
  channel   TEXT NOT NULL CHECK (channel IN ('push','voice','visit')),
  status    TEXT NOT NULL CHECK (status IN ('unread','read','heard','told')),
  confirmed_at INTEGER,
  at        INTEGER NOT NULL
);

-- ---------- V2.2 身份与联系方式 ----------
CREATE TABLE IF NOT EXISTS auth_account (
  user_id            TEXT PRIMARY KEY REFERENCES app_user(id),
  password_hash      TEXT,
  password_updated_at INTEGER,
  failed_count       INTEGER NOT NULL DEFAULT 0,
  locked_until       INTEGER
);

CREATE TABLE IF NOT EXISTS otp_code (
  id          TEXT PRIMARY KEY,
  phone       TEXT NOT NULL,
  scene       TEXT NOT NULL,
  code_hash   TEXT NOT NULL,
  expires_at  INTEGER NOT NULL,
  used        INTEGER NOT NULL DEFAULT 0,
  attempts    INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_otp_phone ON otp_code(phone, scene, created_at);

-- 联系人关系（家属 / 紧急联系人）
CREATE TABLE IF NOT EXISTS contact_relation (
  id         TEXT PRIMARY KEY,
  elder_id   TEXT NOT NULL REFERENCES elder(id),
  name       TEXT NOT NULL,
  phone_mask TEXT NOT NULL,
  relation   TEXT NOT NULL,
  is_primary INTEGER NOT NULL DEFAULT 0,
  verified   INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

-- 工作人员值班与状态
CREATE TABLE IF NOT EXISTS staff_duty_schedule (
  id        TEXT PRIMARY KEY,
  user_id   TEXT NOT NULL,
  role      TEXT NOT NULL,
  date      TEXT NOT NULL,
  shift     TEXT NOT NULL CHECK (shift IN ('day','night','oncall')),
  start_at  INTEGER NOT NULL,
  end_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_duty_user ON staff_duty_schedule(user_id, date);

CREATE TABLE IF NOT EXISTS staff_availability (
  user_id   TEXT PRIMARY KEY,
  status    TEXT NOT NULL CHECK (status IN ('available','busy','offline')),
  updated_at INTEGER NOT NULL
);

-- 服务事项 → 联系人匹配规则
CREATE TABLE IF NOT EXISTS service_contact_rule (
  id         TEXT PRIMARY KEY,
  item_code  TEXT NOT NULL,
  target     TEXT NOT NULL CHECK (target IN ('family','doctor','village','emergency')),
  required   TEXT NOT NULL,
  priority   INTEGER NOT NULL DEFAULT 100
);

-- 音视频会话
CREATE TABLE IF NOT EXISTS call_session (
  id          TEXT PRIMARY KEY,
  order_no    TEXT,
  initiator   TEXT NOT NULL,
  target      TEXT NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('video','voice','emergency')),
  status      TEXT NOT NULL CHECK (status IN ('calling','accepted','rejected','missed','ended')),
  started_at  INTEGER NOT NULL,
  ended_at    INTEGER
);

CREATE TABLE IF NOT EXISTS call_participant (
  id         TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES call_session(id),
  user_id    TEXT NOT NULL,
  role       TEXT NOT NULL,
  joined_at  INTEGER,
  left_at    INTEGER
);

-- 紧急求助事件
CREATE TABLE IF NOT EXISTS emergency_event (
  id          TEXT PRIMARY KEY,
  elder_id    TEXT NOT NULL REFERENCES elder(id),
  session_id  TEXT,
  level       TEXT NOT NULL CHECK (level IN ('normal','urgent','critical')),
  status      TEXT NOT NULL CHECK (status IN ('open','acknowledged','upgraded','closed')),
  ack_by      TEXT,
  ack_at      INTEGER,
  escalated_at INTEGER,
  closed_at   INTEGER,
  created_at  INTEGER NOT NULL
);

-- 通知送达记录
CREATE TABLE IF NOT EXISTS notification_delivery (
  id         TEXT PRIMARY KEY,
  channel    TEXT NOT NULL CHECK (channel IN ('sms','wechat','inapp')),
  target     TEXT NOT NULL,
  template   TEXT NOT NULL,
  ref_no     TEXT,
  status     TEXT NOT NULL CHECK (status IN ('queued','sent','delivered','failed')),
  result     TEXT,
  created_at INTEGER NOT NULL
);
