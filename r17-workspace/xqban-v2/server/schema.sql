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
  elder_id      TEXT,                          -- 老人账号关联的老人档案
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

-- 明确授权的镇级接收机构与村辖区。账号机构名必须与辖区记录一致。
CREATE TABLE town_village_scope (
  org TEXT NOT NULL,
  village TEXT NOT NULL,
  PRIMARY KEY (org, village)
);

CREATE TABLE order_handoff (
  id TEXT PRIMARY KEY,
  order_no TEXT NOT NULL REFERENCES service_order(no),
  from_org TEXT NOT NULL,
  to_org TEXT NOT NULL,
  requested_by TEXT NOT NULL REFERENCES app_user(id),
  status TEXT NOT NULL CHECK (status IN ('pending','accepted','returned')),
  note TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  decided_by TEXT REFERENCES app_user(id),
  decided_at INTEGER,
  decision_reason TEXT,
  CHECK ((status = 'pending' AND decided_by IS NULL AND decided_at IS NULL)
      OR (status <> 'pending' AND decided_by IS NOT NULL AND decided_at IS NOT NULL))
);
CREATE UNIQUE INDEX uq_order_handoff_open ON order_handoff(order_no) WHERE status IN ('pending','accepted');
CREATE INDEX idx_order_handoff_recipient ON order_handoff(to_org, status, created_at);

CREATE TABLE order_material_request (
  id TEXT PRIMARY KEY,
  order_no TEXT NOT NULL REFERENCES service_order(no),
  name TEXT NOT NULL,
  requested_by TEXT NOT NULL REFERENCES app_user(id),
  reason TEXT,
  created_at INTEGER NOT NULL,
  resolved_at INTEGER
);
CREATE UNIQUE INDEX uq_active_order_material ON order_material_request(order_no, name) WHERE resolved_at IS NULL;

CREATE TABLE order_material_evidence (
  request_item_id TEXT NOT NULL REFERENCES order_material_request(id),
  evidence_id TEXT NOT NULL REFERENCES evidence(id),
  PRIMARY KEY (request_item_id, evidence_id)
);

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

CREATE TABLE village_policy_dispatch (
  id TEXT PRIMARY KEY,
  policy_id TEXT NOT NULL REFERENCES policy(id),
  village TEXT NOT NULL,
  item_code TEXT REFERENCES service_item(code),
  body TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES app_user(id),
  created_at INTEGER NOT NULL,
  request_key TEXT NOT NULL,
  UNIQUE(created_by,request_key)
);

CREATE TABLE village_policy_recipient (
  id TEXT PRIMARY KEY,
  dispatch_id TEXT NOT NULL REFERENCES village_policy_dispatch(id),
  elder_id TEXT NOT NULL REFERENCES elder(id),
  followed_at INTEGER,
  followed_by TEXT REFERENCES app_user(id),
  followup_note TEXT,
  UNIQUE(dispatch_id,elder_id)
);

CREATE TABLE village_policy_read (
  recipient_id TEXT NOT NULL REFERENCES village_policy_recipient(id),
  user_id TEXT NOT NULL REFERENCES app_user(id),
  read_at INTEGER NOT NULL,
  PRIMARY KEY(recipient_id,user_id)
);

CREATE TABLE care_checkin (
  id TEXT PRIMARY KEY,
  elder_id TEXT NOT NULL REFERENCES elder(id),
  actor_id TEXT NOT NULL REFERENCES app_user(id),
  service_day TEXT NOT NULL,
  note TEXT,
  recorded_at INTEGER NOT NULL,
  UNIQUE(elder_id,service_day)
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
  user_id    TEXT,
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
  supervise_count INTEGER NOT NULL DEFAULT 0,
  last_supervise_at INTEGER,
  closed_at   INTEGER,
  created_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS emergency_action_log (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES emergency_event(id),
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  note TEXT,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_emergency_action ON emergency_action_log(event_id, at);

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

CREATE TABLE IF NOT EXISTS notification_read (
  notification_id TEXT PRIMARY KEY REFERENCES notification_delivery(id),
  user_id TEXT NOT NULL REFERENCES app_user(id),
  read_at INTEGER NOT NULL
);

-- 问诊候诊队列
CREATE TABLE IF NOT EXISTS consultation_queue (
  id          TEXT PRIMARY KEY,
  elder_id    TEXT NOT NULL REFERENCES elder(id),
  order_no    TEXT,
  status      TEXT NOT NULL CHECK (status IN ('waiting','accepted','closed','cancelled')),
  accepted_by TEXT,
  created_at  INTEGER NOT NULL,
  accepted_at INTEGER,
  closed_at   INTEGER,
  note        TEXT
);
CREATE INDEX IF NOT EXISTS idx_queue_status ON consultation_queue(status, created_at);

-- 紧急管理责任人（村长/村支书等，无论是否值班均需通知）
CREATE TABLE IF NOT EXISTS emergency_manager (
  user_id    TEXT PRIMARY KEY,
  title      TEXT NOT NULL,
  channel    TEXT NOT NULL DEFAULT 'sms'
);

-- 村委工作人员岗位授权（一人可多岗）
CREATE TABLE IF NOT EXISTS staff_post (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  post_code  TEXT NOT NULL CHECK (post_code IN ('social','medical','civil','health','life','general')),
  title      TEXT NOT NULL,
  active     INTEGER NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_post_user_code ON staff_post(user_id, post_code);

-- 工单分派审计
CREATE TABLE IF NOT EXISTS assignment_log (
  id         TEXT PRIMARY KEY,
  order_no   TEXT NOT NULL,
  action     TEXT NOT NULL CHECK (action IN ('auto','manual','refuse','reassign')),
  from_user  TEXT,
  to_user    TEXT,
  reason     TEXT,
  actor      TEXT,
  at         INTEGER NOT NULL
);

-- 调度运行记录（每次扫描一行）
CREATE TABLE IF NOT EXISTS scheduler_run_log (
  id          TEXT PRIMARY KEY,
  started_at  INTEGER NOT NULL,
  finished_at INTEGER,
  scanned     INTEGER,
  escalated   INTEGER,
  supervised  INTEGER,
  error       TEXT
);

-- 事项定义（可办理什么）
CREATE TABLE IF NOT EXISTS service_item (
  code       TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  category   TEXT NOT NULL,
  channel    TEXT NOT NULL,              -- 线上咨询 / 材料预审 / 预约 / 线下代办 / 转交部门
  materials  TEXT,                       -- 逗号分隔的材料清单
  source     TEXT,                       -- 政策依据（以当地现行规定为准）
  sla_hours  INTEGER,                    -- 公开承诺 / 内部响应目标（小时）
  active     INTEGER NOT NULL DEFAULT 1
);

-- 事项 → 责任岗位
CREATE TABLE IF NOT EXISTS service_post_mapping (
  item_code  TEXT NOT NULL,
  post_code  TEXT NOT NULL,
  priority   INTEGER NOT NULL DEFAULT 100,
  PRIMARY KEY (item_code, post_code)
);

-- 官方回执（村干部上传 + 人工核验）
CREATE TABLE IF NOT EXISTS official_receipt (
  id            TEXT PRIMARY KEY,
  order_no      TEXT NOT NULL,
  source        TEXT NOT NULL,              -- 出具部门（以回执为准）
  biz_no        TEXT NOT NULL,              -- 官方业务编号
  result        TEXT NOT NULL CHECK (result IN ('success','failed','need_materials')),
  issued_at     INTEGER,
  evidence_id   TEXT,                       -- 回执文件（evidence）
  sha256        TEXT,                       -- 文件指纹，用于识别替换
  uploaded_by   TEXT NOT NULL,
  uploaded_at   INTEGER NOT NULL,
  verified      INTEGER NOT NULL DEFAULT 0,
  verified_by   TEXT,
  verified_at   INTEGER,
  verify_note   TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_receipt_biz ON official_receipt(biz_no);

-- 材料访问审计（下载成功/失败都留痕）
CREATE TABLE IF NOT EXISTS evidence_access_log (
  id          TEXT PRIMARY KEY,
  evidence_id TEXT NOT NULL,
  order_no    TEXT,
  actor       TEXT,
  action      TEXT NOT NULL,          -- view / denied / missing
  at          INTEGER NOT NULL
);

-- 幂等键（关键写接口防重复提交）
CREATE TABLE IF NOT EXISTS idem_key (
  key        TEXT PRIMARY KEY,
  route      TEXT NOT NULL,
  status     INTEGER NOT NULL,
  response   TEXT,
  at         INTEGER NOT NULL
);

-- 医生预约时段
CREATE TABLE IF NOT EXISTS consult_slot (
  id          TEXT PRIMARY KEY,
  doctor_id   TEXT NOT NULL,
  slot_date   TEXT NOT NULL,
  period      TEXT NOT NULL CHECK (period IN ('am','pm')),
  start_time  TEXT NOT NULL,
  end_time    TEXT NOT NULL,
  capacity    INTEGER NOT NULL DEFAULT 4,
  booked_count INTEGER NOT NULL DEFAULT 0,
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  created_at  INTEGER NOT NULL,
  UNIQUE (doctor_id, slot_date, period)
);

CREATE TABLE IF NOT EXISTS consult_appointment (
  appointment_no TEXT PRIMARY KEY,
  elder_id    TEXT NOT NULL,
  doctor_id   TEXT NOT NULL,
  slot_id     TEXT NOT NULL,
  symptom     TEXT,
  phone       TEXT,
  status      TEXT NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending','confirmed','completed','cancelled')),
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS consult_appointment_input (
  appointment_no TEXT PRIMARY KEY REFERENCES consult_appointment(appointment_no),
  topic TEXT,
  photo_mime TEXT,
  photo_body BLOB
);

CREATE TABLE IF NOT EXISTS health_followup (
  id TEXT PRIMARY KEY,
  appointment_no TEXT NOT NULL REFERENCES consult_appointment(appointment_no),
  due_date TEXT NOT NULL,
  purpose TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('pending','completed')),
  outcome TEXT,
  created_at INTEGER NOT NULL,
  completed_at INTEGER,
  UNIQUE (appointment_no, due_date)
);

CREATE TABLE IF NOT EXISTS nursing_plan (
  id TEXT PRIMARY KEY,
  appointment_no TEXT NOT NULL REFERENCES consult_appointment(appointment_no),
  nurse_id TEXT NOT NULL REFERENCES app_user(id),
  suggestion TEXT NOT NULL,
  checklist TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  request_fingerprint TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS nursing_task (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES nursing_plan(id),
  due_date TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('offered','accepted','in_service','exception','completed')),
  outcome TEXT,
  checked TEXT,
  completed_at INTEGER,
  updated_at INTEGER NOT NULL,
  UNIQUE(plan_id,due_date)
);
CREATE TABLE IF NOT EXISTS nursing_task_log (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES nursing_task(id),
  actor_id TEXT NOT NULL REFERENCES app_user(id),
  action TEXT NOT NULL,
  note TEXT,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_nursing_task_log ON nursing_task_log(task_id,at);

CREATE TABLE IF NOT EXISTS consult_appointment_log (
  id         TEXT PRIMARY KEY,
  appointment_no TEXT NOT NULL,
  from_status TEXT,
  to_status  TEXT NOT NULL,
  actor      TEXT,
  note       TEXT,
  at         INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS consult_followup (
  appointment_no TEXT PRIMARY KEY REFERENCES consult_appointment(appointment_no),
  note TEXT NOT NULL,
  prescription_ref TEXT,
  prescription_until TEXT,
  instructions TEXT,
  nurse_id TEXT REFERENCES app_user(id),
  reminder_time TEXT,
  reminded_day TEXT,
  recorded_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS elder_avatar (
  elder_id TEXT PRIMARY KEY REFERENCES elder(id),
  mime TEXT NOT NULL CHECK(mime IN ('image/jpeg', 'image/png')),
  image BLOB NOT NULL,
  updated_at INTEGER NOT NULL
);

-- 授权范围（细粒度）：一条授权可含多个 scope_code
CREATE TABLE IF NOT EXISTS family_authorization_scope (
  auth_id    TEXT NOT NULL REFERENCES family_authorization(id),
  scope_code TEXT NOT NULL,
  PRIMARY KEY (auth_id, scope_code)
);

-- 授权生命周期审计
CREATE TABLE IF NOT EXISTS family_authorization_event (
  id      TEXT PRIMARY KEY,
  auth_id TEXT NOT NULL,
  action  TEXT NOT NULL,          -- apply/grant/reject/revoke/expire/view_health
  actor   TEXT,
  note    TEXT,
  at      INTEGER NOT NULL
);

-- R17.2 责任服务人员（村医/护理员/村委代办），与家庭关系、授权分离
CREATE TABLE IF NOT EXISTS care_team (
  id TEXT PRIMARY KEY,
  elder_id TEXT NOT NULL REFERENCES elder(id),
  staff_id TEXT NOT NULL REFERENCES app_user(id),
  service_role TEXT NOT NULL CHECK (service_role IN ('doctor','nurse','village_agent','emergency')),
  title TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','ended')),
  created_at INTEGER NOT NULL,
  UNIQUE (elder_id, staff_id, service_role)
);
CREATE INDEX IF NOT EXISTS idx_care_team_elder ON care_team(elder_id, status);

CREATE TABLE IF NOT EXISTS care_team_assignment_log (
  id TEXT PRIMARY KEY,
  elder_id TEXT NOT NULL REFERENCES elder(id),
  service_role TEXT NOT NULL,
  previous_staff_id TEXT,
  staff_id TEXT NOT NULL REFERENCES app_user(id),
  actor_id TEXT NOT NULL REFERENCES app_user(id),
  reason TEXT NOT NULL,
  at INTEGER NOT NULL
);

-- 家属发起、老人确认的授权申请（不等于直接授权）
CREATE TABLE IF NOT EXISTS family_auth_request (
  id TEXT PRIMARY KEY,
  elder_id TEXT NOT NULL REFERENCES elder(id),
  family_id TEXT NOT NULL REFERENCES app_user(id),
  scopes TEXT NOT NULL,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled')),
  created_at INTEGER NOT NULL,
  decided_at INTEGER,
  decided_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_auth_req_elder ON family_auth_request(elder_id, status);
CREATE INDEX IF NOT EXISTS idx_auth_req_family ON family_auth_request(family_id, status);

CREATE TABLE IF NOT EXISTS family_link_invite (
  id TEXT PRIMARY KEY,
  elder_id TEXT NOT NULL REFERENCES elder(id),
  token_hash TEXT NOT NULL UNIQUE,
  relation TEXT NOT NULL,
  owner_id TEXT NOT NULL REFERENCES app_user(id),
  family_id TEXT REFERENCES app_user(id),
  state TEXT NOT NULL CHECK (state IN ('issued','claimed','confirmed','rejected')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  claimed_at INTEGER,
  decided_at INTEGER
);
