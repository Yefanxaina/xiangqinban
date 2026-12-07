'use strict';
/**
 * 乡亲办 v2 · 业务 API（按 工程交付/03-REST接口契约.md 实现）
 * 约束由数据库 + 本层双重保证；所有状态变更走事务并写 status_log。
 */
const { tx, all, get, run } = require('./db');
const TOKENS = require('./auth');
const PW = require('./password');
const EMG = require('./emergency-scan');
const FILE_CRYPTO = require('./file-crypto');
const { createHash, randomBytes } = require('node:crypto');
const { refreshDuty } = require('./seed');
const { demoEnabled } = require('./demo-mode');
const { applicationMetadata, serviceApplicationConfig, validateServiceApplication } = require('./service-applications');
const { canonicalItemCode, itemCodeAliases } = require('./item-codes');

let dutyCheckedAt = 0;
/** 跨天后首次访问时补齐当天值班，避免"昨天有值班、今天查不到人" */
function ensureDutyToday() {
  const today = new Date().toISOString().slice(0, 10);
  if (Date.now() - dutyCheckedAt < 60 * 1000) return;
  const row = get('SELECT 1 AS x FROM staff_duty_schedule WHERE date = ? LIMIT 1', today);
  if (!row && demoEnabled()) refreshDuty();
  dutyCheckedAt = Date.now();
}

// ---------------- 基础工具 ----------------
let seq = 0;
const nextNo = (prefix) => `${prefix}${Date.now().toString().slice(-9)}${String(++seq).padStart(3, '0')}`;
const now = () => Date.now();

class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (m) => new ApiError(422, m);
const conflict = (m) => new ApiError(409, m);
const forbidden = (m) => new ApiError(403, m);
const notFound = (m) => new ApiError(404, m);

const getUser = (id) => get('SELECT * FROM app_user WHERE id = ?', id);
const getOrder = (no) => get('SELECT * FROM service_order WHERE no = ?', no);

function logStatus(orderNo, from, to, actor, role, reason) {
  run('INSERT INTO status_log(id,order_no,from_state,to_state,actor_id,actor_role,reason,at) VALUES(?,?,?,?,?,?,?,?)',
    nextNo('SL'), orderNo, from, to, actor, role, reason || null, now());
}
function logEvent(orderNo, type, actor, payload) {
  run('INSERT INTO order_event(id,order_no,event_type,actor_id,payload,at) VALUES(?,?,?,?,?,?)',
    nextNo('EV'), orderNo, type, actor, payload ? JSON.stringify(payload) : null, now());
}
function touchOrder(no, fields) {
  const keys = Object.keys(fields);
  const sql = `UPDATE service_order SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE no = ?`;
  run(sql, ...keys.map((k) => fields[k]), now(), no);
}

function notifyInApp(userId, template, ref) {
  if (!userId) return;
  run(`INSERT INTO notification_delivery(id,channel,target,template,ref_no,status,result,created_at)
    VALUES(?,?,?,?,?,'queued',NULL,?)`, nextNo('NTF'), 'inapp', userId, template, ref, now());
}

const elderAccountId = id => get("SELECT id FROM app_user WHERE elder_id=? AND role='elder' AND status='active' LIMIT 1", id)?.id;

function notifyOrderHousehold(order, template) {
  const owner = elderAccountId(order.elder_id);
  notifyInApp(owner, template, order.no);
  const families = all('SELECT DISTINCT user_id FROM contact_relation WHERE elder_id=? AND user_id IS NOT NULL AND verified=1', order.elder_id);
  for (const family of families) {
    const scopes = grantedScopes(family.user_id, order.elder_id);
    if (scopes.includes('ORDER_VIEW') && authorizedItem(scopes, order.item_code)) notifyInApp(family.user_id, template, order.no);
  }
}

function staffCanServeVillage(actor, elderId) {
  if (!actor.village) return false;
  return !!get('SELECT 1 FROM elder WHERE id = ? AND village = ?', elderId, actor.village);
}

function townHasJurisdiction(actor, elderId) {
  if (!actor.org) return false;
  return !!get(`SELECT 1 FROM elder e JOIN town_village_scope s ON s.village = e.village
                 WHERE e.id = ? AND s.org = ?`, elderId, actor.org);
}

function staffHasRelation(actor, elderId) {
  if (actor.role === 'village') return staffCanServeVillage(actor, elderId);
  if (actor.role === 'town') {
    return townHasJurisdiction(actor, elderId) && !!get(`SELECT 1 FROM order_handoff h JOIN service_order o ON o.no=h.order_no
      WHERE o.elder_id=? AND h.to_org=? AND h.status='accepted' LIMIT 1`, elderId, actor.org);
  }
  if (!staffCanServeVillage(actor, elderId)) return false;
  const assigned = get('SELECT 1 AS x FROM service_order WHERE elder_id = ? AND assignee_id = ? LIMIT 1', elderId, actor.id);
  if (assigned) return true;
  const inCall = get(`SELECT 1 AS x FROM call_participant p JOIN call_session s ON s.id = p.session_id
                      WHERE p.user_id = ? AND s.order_no IN (SELECT no FROM service_order WHERE elder_id = ?) LIMIT 1`, actor.id, elderId);
  if (inCall) return true;
  const inEvent = get('SELECT 1 AS x FROM emergency_event WHERE elder_id = ? AND (ack_by = ? OR (SELECT 1 FROM call_session WHERE id = emergency_event.session_id AND initiator = ?)) LIMIT 1', elderId, actor.id, actor.id);
  return !!inEvent;
}

function assertElderAccess(actor, elderId, scope) {
  if (['village', 'town', 'agent', 'doctor', 'nurse'].includes(actor.role)) {
    if (!staffHasRelation(actor, elderId)) { audit(actor, elderId, scope, '无业务关系'); throw forbidden('与这位老人没有业务关系'); }
    return;
  }
  if (actor.role === 'elder') {
    if (actor.elder_id !== elderId) throw forbidden('只能访问本人数据');
    return;
  }
  if (actor.role === 'family') {
    const required = { view_basic: 'ELDER_PROFILE', view_health: 'HEALTH_VIEW', operate: 'ORDER_CREATE' }[scope];
    if (!required) throw forbidden('未定义该操作的授权范围');
    assertElderScope(actor, elderId, required);
    return;
  }
  throw forbidden('角色无权访问');
}

function assertOrderSubmission(actor, elderId, itemCode, category) {
  if (actor.role === 'family') {
    assertElderScope(actor, elderId, 'ORDER_CREATE');
    const scope = familyItemScope(category);
    if (!scope) throw forbidden('该事项未开放家属代办');
    assertElderScope(actor, elderId, scope);
    if (!authorizedItem(grantedScopes(actor.id, elderId), itemCode)) throw forbidden('该事项不在授权范围内');
  } else {
    assertElderAccess(actor, elderId, 'operate');
  }
}
function audit(actor, elderId, scope, reason) {
  run('INSERT INTO access_audit(id,actor_id,actor_role,target_elder,field_scope,reason,at) VALUES(?,?,?,?,?,?,?)',
    nextNo('AU'), actor.id, actor.role, elderId, scope, reason, now());
}

// ---------------- 路由表 ----------------
const routes = [];
const R = (method, path, roles, handler) => routes.push({ method, path, roles, handler });

// 认证

// 简单的内存限流：同一手机号 1 分钟最多 5 次
const loginHit = new Map();
function rateLimit(key, max = 5, windowMs = 60000) {
  const t = now();
  const arr = (loginHit.get(key) || []).filter((x) => t - x < windowMs);
  arr.push(t);
  loginHit.set(key, arr);
  if (arr.length > max) throw new ApiError(429, '请求过于频繁，请稍后再试');
}

R('POST', '/api/v1/auth/otp/send', null, (ctx) => {
  const { phone, scene } = ctx.body;
  if (!/^1[0-9]{10}$/.test(String(phone || ''))) throw bad('手机号格式不正确');
  rateLimit('otp:' + phone, Number(process.env.XQB_OTP_LIMIT || 3));

  const demo = demoEnabled();
  const gateway = process.env.XQB_SMS_PROVIDER || '';

  // 既不是演示模式，又没有配置短信网关：明确失败，不写入验证码、不宣称已发送
  if (!demo && !gateway) {
    throw new ApiError(503, '短信服务未配置，暂时无法发送验证码（演示环境请开启 XQB_DEMO_LOGIN=1）');
  }

  const code = demo ? '123456' : PW.genOtp();
  const id = nextNo('OTP');
  run(`INSERT INTO otp_code(id,phone,scene,code_hash,expires_at,used,attempts,created_at)
       VALUES(?,?,?,?,?,0,0,?)`,
    id, phone, scene || 'login', PW.hashOtp(phone, code), now() + PW.OTP_TTL_MS, now());

  // 正式模式：真实网关发送，并记录送达结果（当前为占位实现，未接网关时上面的分支已拦住）
  const deliveryId = nextNo('NTF');
  run(`INSERT INTO notification_delivery(id,channel,target,template,status,result,created_at)
       VALUES(?,?,?,?,?,?,?)`,
    deliveryId, 'sms', phone, 'login_otp', demo ? 'sent' : 'queued',
    demo ? 'demo-mode: 未真实发送' : 'gateway: ' + gateway, now());

  return {
    sent: true,
    expiresIn: Math.floor(PW.OTP_TTL_MS / 1000),
    demo,
    demoCode: demo ? code : undefined,
    channel: 'sms',
    deliveryId,
    realSent: !demo,
    note: demo ? '演示模式：验证码不会真实发送' : '已提交短信网关',
  };
});

R('POST', '/api/v1/auth/login', null, (ctx) => {
  const { phone, password, code } = ctx.body;
  if (!phone) throw bad('缺少手机号');
  rateLimit('login:' + phone, Number(process.env.XQB_LOGIN_LIMIT || 10));

  const u = get('SELECT * FROM app_user WHERE phone = ?', phone);
  if (!u) throw notFound('账号不存在');
  if (u.status !== 'active') throw forbidden('账号已停用');

  const acc = get('SELECT * FROM auth_account WHERE user_id = ?', u.id);

  // ---- 方式一：密码 ----
  if (password != null) {
    if (!acc || !acc.password_hash) throw bad('该账号未设置密码，请用验证码登录');
    if (acc.locked_until && acc.locked_until > now()) throw forbidden('账号已锁定，请稍后再试');
    if (!PW.verifyPassword(password, acc.password_hash)) {
      const failed = (acc.failed_count || 0) + 1;
      const lock = failed >= 5 ? now() + 10 * 60 * 1000 : null;
      run('UPDATE auth_account SET failed_count=?, locked_until=? WHERE user_id=?', failed, lock, u.id);
      throw new ApiError(401, lock ? '密码错误次数过多，已锁定 10 分钟' : '密码错误');
    }
    run('UPDATE auth_account SET failed_count=0, locked_until=NULL WHERE user_id=?', u.id);
    run('UPDATE app_user SET last_login_at=? WHERE id=?', now(), u.id);
    return { token: TOKENS.issue(u), method: 'password', user: { id: u.id, name: u.name, role: u.role, org: u.org } };
  }

  // ---- 方式二：6 位短信验证码 ----
  if (code != null) {
    if (!PW.OTP_PATTERN.test(String(code))) throw bad('验证码必须是 6 位数字');
    const row = get(`SELECT * FROM otp_code WHERE phone=? AND used=0 ORDER BY created_at DESC LIMIT 1`, phone);
    if (!row) throw bad('请先获取验证码');
    if (row.expires_at < now()) throw bad('验证码已过期');
    if (row.attempts >= PW.OTP_MAX_ATTEMPTS) throw forbidden('验证码错误次数过多，请重新获取');
    if (row.code_hash !== PW.hashOtp(phone, String(code))) {
      run('UPDATE otp_code SET attempts = attempts + 1 WHERE id=?', row.id);
      throw new ApiError(401, '验证码错误');
    }
    run('UPDATE otp_code SET used=1 WHERE id=?', row.id);
    run('UPDATE app_user SET last_login_at=? WHERE id=?', now(), u.id);
    return { token: TOKENS.issue(u), method: 'otp', user: { id: u.id, name: u.name, role: u.role, org: u.org } };
  }

  // ---- 方式三：仅手机号（必须显式开启的演示通道） ----
  if (demoEnabled()) {
    run('UPDATE app_user SET last_login_at=? WHERE id=?', now(), u.id);
    return { token: TOKENS.issue(u), method: 'demo', demo: true, user: { id: u.id, name: u.name, role: u.role, org: u.org } };
  }

  throw bad('请使用密码或短信验证码登录');
});

R('GET', '/api/v1/auth/whoami', ['elder', 'family', 'village', 'agent', 'doctor', 'nurse', 'town'], (ctx) => {
  return { id: ctx.actor.id, name: ctx.actor.name, role: ctx.actor.role, org: ctx.actor.org, elderId: ctx.actor.elder_id || null };
});


R('GET', '/api/v1/me', ['elder', 'family', 'village', 'agent', 'doctor', 'nurse', 'town'], (ctx) => {
  const u = getUser(ctx.actor.id);
  return { id: u.id, name: u.name, role: u.role, org: u.org };
});

// ---------------- 工单 ----------------
R('POST', '/api/v1/orders', ['elder', 'family', 'village', 'agent'], (ctx) => {
  let { elderId } = ctx.body;
  const { itemCode: requestedItemCode, itemName, line, source, rawText, asrConfidence, application } = ctx.body;
  const itemCode = canonicalItemCode(requestedItemCode);

  // 老人：忽略客户端传入的 elderId，强制本人
  if (ctx.actor.role === 'elder') {
    if (!ctx.actor.elder_id) throw forbidden('账号未绑定老人档案');
    if (elderId && elderId !== ctx.actor.elder_id) throw forbidden('只能为本人发起诉求');
    elderId = ctx.actor.elder_id;
  }
  if (!elderId) throw bad('缺少老人档案');
  if (typeof itemCode !== 'string' || !itemCode) throw bad('缺少事项编码');
  const e = get('SELECT * FROM elder WHERE id = ?', elderId);
  if (!e) throw bad('老人不存在');

  const itemRow = get('SELECT name, category, active FROM service_item WHERE code = ?', itemCode);
  if ((itemRow && !itemRow.active) || (!itemRow && itemCode !== requestedItemCode)) {
    throw notFound('事项不存在或已停用');
  }
  const category = itemRow?.category || legacyItemCategory(itemCode);
  assertOrderSubmission(ctx.actor, elderId, itemCode, category);
  const consent = ctx.body.assistanceConsent;
  if (consent != null && (!['village','agent'].includes(ctx.actor.role) || typeof consent !== 'string' ||
      !consent.trim() || consent.trim().length > 300)) throw bad('请填写 300 字以内的代办确认方式');
  let record = null;
  let orderName = itemCode !== requestedItemCode ? itemRow.name : (itemName || itemCode);
  let orderLine = line || 'medical';
  let orderSource = source || 'voice';
  if (application !== undefined) {
    if (!itemRow) throw notFound('事项不存在或已停用');
    const fields = validateServiceApplication(itemCode, application, bad);
    const config = serviceApplicationConfig(itemCode);
    record = JSON.stringify({ fields, applicantId: ctx.actor.id, policy: config.policy });
    orderName = itemRow.name;
    orderLine = category;
    orderSource = ({ elder: 'system', family: 'family' })[ctx.actor.role] || 'village';
  }

  // 同一申请人短时间重复提交同一养老认证申请时，保留原单。
  if (['SOCIAL_CERT', 'DEMO_CERT'].includes(itemCode)) {
    const existing = get(`SELECT o.no,o.platform_state,o.assignment_state,o.assignee_id,o.assignee_name
      FROM service_order o WHERE o.elder_id=? AND o.item_code=? AND o.source=? AND o.created_at>=?
      AND (CASE WHEN json_valid(o.application_data) THEN json_extract(o.application_data,'$.fields') END)
        IS json_extract(COALESCE(?, '{}'),'$.fields')
      AND o.platform_state NOT IN ('done','terminated')
      AND EXISTS(SELECT 1 FROM status_log sl WHERE sl.order_no=o.no AND sl.actor_id=?
        AND sl.to_state='pending_accept' AND sl.from_state='-')
      ORDER BY o.created_at DESC LIMIT 1`, elderId, itemCode, orderSource, now() - 60_000, record, ctx.actor.id);
    if (existing) return {
      orderNo: existing.no, itemCode, category, platformState: existing.platform_state,
      assignmentState: existing.assignment_state,
      assignee: existing.assignee_id ? { id: existing.assignee_id, name: existing.assignee_name } : null,
      duplicate: true,
    };
  }

  ensureDutyToday();
  const no = nextNo('XQB');
  // 自动分派：只有具备该类别岗位授权的人才能接；没有就进入待分派
  const holders = postHolders(category).filter((h) => h.onDuty && staffCanServeVillage(getUser(h.userId) || {}, elderId));
  const auto = holders.length ? holders[0] : null;

  tx(() => {
    run(`INSERT INTO service_order(no,elder_id,item_code,item_name,line,source,platform_state,
         business_conclusion,result_source,ledger_conclusion,created_at,updated_at,promise_deadline,
         category,assignment_state,assignee_id,assignee_name,application_data)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      no, elderId, itemCode, orderName, orderLine, orderSource,
      'pending_accept', 'unknown', 'mock', 'follow_up', now(), now(), now() + 3 * 86400000,
      category, auto ? 'assigned' : 'pending_assignment',
      auto ? auto.userId : null, auto ? auto.name : null, record);
    run(`INSERT INTO assignment_log(id,order_no,action,from_user,to_user,reason,actor,at)
         VALUES(?,?,?,?,?,?,?,?)`,
      nextNo('AL'), no, 'auto', null, auto ? auto.userId : null,
      auto ? `按岗位 ${category} 自动分派` : `无 ${category} 岗位在岗人员，进入待分派`,
      'system', now());
    logStatus(no, '-', 'pending_accept', ctx.actor.id, ctx.actor.role,
      auto ? `发起诉求，自动派给${auto.name}` : '发起诉求，待分派');
    if (consent) audit(ctx.actor,elderId,'operate','村级代办确认 · ' + consent.trim() + ' · 工单 ' + no);
    if (rawText) {
      run('INSERT INTO ai_intent_record(id,order_no,elder_id,asr_text,asr_confidence,model_version,at) VALUES(?,?,?,?,?,?,?)',
        nextNo('AI'), no, elderId, rawText, asrConfidence || null, 'yanan-asr-v1.2', now());
    }
  });
  return {
    orderNo: no, itemCode, platformState: 'pending_accept',
    category,
    assignmentState: auto ? 'assigned' : 'pending_assignment',
    assignee: auto ? { id: auto.userId, name: auto.name } : null,
    note: auto ? null : '已登记，等待安排对应岗位工作人员',
  };
});

function familyGrants(actorId) {
  const at = now();
  return all(`SELECT a.* FROM family_authorization a WHERE a.user_id=? AND a.status='active'
              AND a.valid_from<=? AND a.valid_to>? AND EXISTS (
                SELECT 1 FROM contact_relation c WHERE c.elder_id=a.elder_id AND c.user_id=a.user_id AND c.verified=1
              ) ORDER BY a.created_at DESC`, actorId, at, at);
}

function visibleOrders(actor) {
  const base = 'SELECT o.* FROM service_order o';
  switch (actor.role) {
    case 'elder':
      return all(base + ' WHERE o.elder_id = ? ORDER BY o.created_at DESC LIMIT 200',
        actor.elder_id || '__none__');
    case 'family': {
      const allowed = new Map(familyGrants(actor.id).map((auth) => [auth.elder_id, scopesOfAuth(auth.id, auth.scope)])
        .filter(([, scopes]) => scopes.includes('ORDER_VIEW')));
      const ids = Array.from(allowed.keys());
      if (!ids.length) return [];
      return all(base + ` WHERE o.elder_id IN (${ids.map(() => '?').join(',')}) ORDER BY o.created_at DESC`, ...ids)
        .filter((o) => authorizedItem(allowed.get(o.elder_id), o.item_code)).slice(0, 200);
    }
    case 'village':
      return all(base + ' JOIN elder e ON e.id = o.elder_id WHERE e.village = ? ORDER BY o.created_at DESC LIMIT 200',
        actor.village || '');
    case 'town':
      return all(base + ` JOIN elder e ON e.id = o.elder_id
                          JOIN town_village_scope s ON s.village = e.village AND s.org = ?
                          WHERE EXISTS (SELECT 1 FROM order_handoff h WHERE h.order_no = o.no
                                        AND h.to_org = s.org AND h.status = 'accepted')
                          ORDER BY o.created_at DESC LIMIT 200`, actor.org || '');
    case 'agent':
    case 'doctor':
    case 'nurse':
      return all(base + ' JOIN elder e ON e.id = o.elder_id WHERE o.assignee_id = ? AND e.village = ? ORDER BY o.created_at DESC LIMIT 200',
        actor.id, actor.village || '');
    default:
      return [];
  }
}

function townHasOrder(actor, order) {
  return townHasJurisdiction(actor, order.elder_id) && !!get(
    "SELECT 1 FROM order_handoff WHERE order_no = ? AND to_org = ? AND status = 'accepted'",
    order.no, actor.org
  );
}

function assertOrderAccess(actor, order) {
  if (actor.role === 'village' && staffCanServeVillage(actor, order.elder_id)) return;
  if (actor.role === 'town' && townHasOrder(actor, order)) return;
  if (['agent', 'doctor', 'nurse'].includes(actor.role) && order.assignee_id === actor.id &&
      staffCanServeVillage(actor, order.elder_id)) return;
  if (actor.role === 'elder' && order.elder_id === actor.elder_id) return;
  if (actor.role === 'family') {
    assertElderScope(actor, order.elder_id, 'ORDER_VIEW');
    if (!authorizedItem(grantedScopes(actor.id, order.elder_id), order.item_code)) {
      throw forbidden('该事项不在授权范围内');
    }
    return;
  }
  throw forbidden('无权访问该工单');
}

function assertOrderWorker(actor, order, { accepting = false } = {}) {
  if (actor.role === 'town' && order.assignee_id === actor.id && townHasOrder(actor, order)) return;
  if (actor.role === 'village' && staffCanServeVillage(actor, order.elder_id)) {
    const assignee = order.assignee_id && getUser(order.assignee_id);
    if (assignee?.role !== 'town') return;
  }
  if (actor.role === 'agent' && staffCanServeVillage(actor, order.elder_id)) {
    if (order.assignee_id === actor.id) return;
    if (accepting && !order.assignee_id && get(
      'SELECT 1 FROM staff_post WHERE user_id = ? AND post_code = ? AND active = 1', actor.id, categoryOf(order)
    )) return;
  }
  throw forbidden('该工单不在你的办理范围内');
}

function assertOrderMaterialAccess(actor, order) {
  if (actor.role === 'family') {
    assertOrderAccess(actor, order);
    assertElderScope(actor, order.elder_id, 'ORDER_MATERIAL');
    const scope = familyScopeOfOrder(order);
    if (!scope) throw forbidden('该事项不支持家属补件');
    assertElderScope(actor, order.elder_id, scope);
    return;
  }
  if (actor.role === 'elder') return assertOrderAccess(actor, order);
  return assertOrderWorker(actor, order);
}

function canReadOrderDetails(actor, order) {
  if (actor.role !== 'family') return true;
  const scopes = grantedScopes(actor.id, order.elder_id);
  return scopes.includes('ORDER_VIEW') && scopes.includes(familyScopeOfOrder(order)) &&
    authorizedItem(scopes, order.item_code);
}

function assertOrderDetailAccess(actor, order) {
  assertOrderAccess(actor, order);
  if (!canReadOrderDetails(actor, order)) throw forbidden('未获得该类事项的详细材料与结果权限');
}
R('GET', '/api/v1/orders', ['elder', 'family', 'village', 'agent', 'doctor', 'nurse', 'town'], (ctx) => {
  const { state, limit, category, assignment } = ctx.query;
  let rows = visibleOrders(ctx.actor);
  if (state) rows = rows.filter((o) => o.platform_state === state);
  if (category) rows = rows.filter((o) => categoryOf(o) === category);
  if (assignment) rows = rows.filter((o) => (o.assignment_state || 'pending_assignment') === assignment);
  rows = rows.slice(0, Number(limit) || 50);
  return { total: rows.length, items: rows.map(mapOrder) };
});

function chinaDayStart() {
  const day = new Date(now() + 8 * 3600_000).toISOString().slice(0, 10);
  return Date.parse(day + 'T00:00:00+08:00');
}

function villageOrderState(order) {
  if (order.handoff_status === 'pending') return 'handoff';
  if (order.handoff_status !== 'accepted' && order.pending_materials && ['processing', 'need_materials'].includes(order.platform_state)) {
    return 'verification';
  }
  return order.platform_state;
}

function mapVillageOrder(order, at) {
  const ended = ['done', 'terminated'].includes(order.platform_state);
  return {
    no: order.no, elderId: order.elder_id, elderName: order.elder_name, group: order.group_name,
    itemName: order.item_name, assigneeId: order.assignee_id, assignee: order.assignee_name,
    category: categoryOf(order), state: villageOrderState(order), platformState: order.platform_state,
    createdAt: order.created_at, closedAt: order.closed_at, deadline: order.promise_deadline,
    overdue: !ended && order.promise_deadline != null && order.promise_deadline < at,
  };
}

function villageOrders(actor) {
  return all(`SELECT o.*, e.name AS elder_name, e.group_name,
    EXISTS(SELECT 1 FROM evidence ev WHERE ev.order_no=o.no AND ev.type='material'
      AND ev.verified=0 AND ev.file_path IS NOT NULL) AS pending_materials,
    (SELECT status FROM order_handoff h WHERE h.order_no=o.no ORDER BY h.created_at DESC, h.id DESC LIMIT 1) AS handoff_status
    FROM service_order o JOIN elder e ON e.id=o.elder_id
    WHERE e.village=? AND o.item_code NOT IN ('EMERGENCY','DEMO_RESCUE','RESCUE') ORDER BY o.created_at DESC, o.no DESC`, actor.village || '');
}

R('GET', '/api/v1/village/orders', ['village'], ({ actor, query }) => {
  const at = now();
  const today = chinaDayStart();
  const actorId = actor.id;
  const allOrders = villageOrders(actor).map(order => mapVillageOrder(order, at));
  const mine = row => row.assigneeId === actorId && ['pending_accept','processing','verification','awaiting_external'].includes(row.state);
  const groups = {
    all: () => true,
    mine,
    unassigned: row => !row.assigneeId && row.state === 'pending_accept',
    handled: row => row.assigneeId === actorId && ['done','terminated'].includes(row.state),
  };
  const search = String(query.q || '').slice(0, 80).trim().toLowerCase();
  const matches = allOrders.filter(row =>
    (Object.hasOwn(groups, query.scope) ? groups[query.scope] : groups.all)(row) &&
    (!query.state || (query.state === 'closed_today' ? row.state === 'done' && row.closedAt >= today : query.state === row.state)) &&
    (!query.category || row.category === query.category) &&
    (!query.assignee || row.assigneeId === query.assignee) &&
    (!query.elderId || row.elderId === query.elderId) &&
    (!query.overdue || row.overdue) &&
    (!query.since || row.createdAt >= Date.parse(query.since + 'T00:00:00+08:00')) &&
    (!query.until || row.createdAt < Date.parse(query.until + 'T00:00:00+08:00') + 24 * 3600_000) &&
    (!search || [row.no, row.elderName, row.itemName].some(value => String(value || '').toLowerCase().includes(search))));
  if (query.sort !== 'latest') matches.sort((a, b) => Number(b.overdue) - Number(a.overdue));
  const page = Math.min(Math.max(1, Math.floor(Number(query.page) || 1)), Math.max(1, Math.ceil(matches.length / 12)));
  const assignees = Array.from(new Map(allOrders.filter(row => row.assigneeId).map(row => [row.assigneeId, row.assignee])).entries());
  return {
    items: matches.slice((page - 1) * 12, page * 12), total: matches.length, page, pageSize: 12, assignees,
    stats: {
      mine: allOrders.filter(mine).length,
      pending: allOrders.filter(row => row.state === 'pending_accept').length,
      verification: allOrders.filter(row => row.state === 'verification').length,
      closedToday: allOrders.filter(row => row.state === 'done' && row.closedAt >= today).length,
      monthMine: allOrders.filter(row => row.assigneeId === actorId && row.createdAt >=
        Date.parse(new Date(today + 8 * 3600_000).toISOString().slice(0, 7) + '-01T00:00:00+08:00')).length,
    },
  };
});

R('GET', '/api/v1/village/residents', ['village'], ({ actor, query }) => {
  const q = String(query.q || '').trim().slice(0, 60);
  const like = '%' + q + '%';
  const columns = 'id,name,village,group_name AS groupName,phone_mask AS phone';
  const search = 'village=? AND (instr(name,?)>0 OR instr(group_name,?)>0 OR phone_mask LIKE ?)';
  const args = [actor.village || '', q, q, like];
  const total = get('SELECT COUNT(*) AS n FROM elder WHERE ' + search, ...args).n;
  const page = Math.min(Math.max(1, Math.floor(Number(query.page) || 1)), Math.max(1, Math.ceil(total / 20)));
  return { items: all('SELECT ' + columns + ' FROM elder WHERE ' + search + ' ORDER BY group_name,name LIMIT 20 OFFSET ?', ...args, (page - 1) * 20), total, page, pageSize: 20 };
});

R('GET', '/api/v1/village/residents/:id', ['village'], ({ actor, params }) => {
  const resident = get('SELECT id,name,village,group_name AS groupName,phone_mask AS phone FROM elder WHERE id=? AND village=?',
    params.id, actor.village || '');
  if (!resident) throw notFound('未找到辖区内的村民档案');
  audit(actor, resident.id, 'view_basic', '查看村级服务档案');
  const authorizations = all(`SELECT a.id, u.name, a.relation, a.status, a.valid_to AS expiresAt
    FROM family_authorization a JOIN app_user u ON u.id=a.user_id WHERE a.elder_id=? ORDER BY a.created_at DESC`, resident.id);
  return { resident, authorizations };
});

const mapOrder = (o) => ({
  no: o.no, elderId: o.elder_id, itemCode: o.item_code, itemName: o.item_name, line: o.line, source: o.source,
  canonicalItemCode: canonicalItemCode(o.item_code),
  category: categoryOf(o),
  assignmentState: o.assignment_state || 'pending_assignment',
  platformState: o.platform_state,
  businessConclusion: o.business_conclusion,
  resultSource: o.result_source,
  evidenceVerified: !!o.evidence_verified,
  ledgerConclusion: o.ledger_conclusion,
  closedScope: o.closed_scope,
  assignee: o.assignee_name,
  assigneeId: o.assignee_id,
  elderName: get('SELECT name FROM elder WHERE id=?', o.elder_id)?.name,
  createdAt: o.created_at,
  updatedAt: o.updated_at,
  promiseDeadline: o.promise_deadline,
  demo: o.result_source === 'mock',
  ...applicationMetadata(o.item_code, o.platform_state),
});

function mapOrderDetail(o, actor, flow = orderFlow(o, canReadOrderDetails(actor, o))) {
  const result = mapOrder(o);
  const record = o.application_data ? JSON.parse(o.application_data) : null;
  const canReadApplication = canReadOrderDetails(actor, o);
  const receipt = canReadApplication && o.result_source === 'official'
    ? get('SELECT id, source, result, verified_at FROM official_receipt WHERE order_no = ? AND verified = 1 ORDER BY verified_at DESC LIMIT 1', o.no)
    : null;
  return {
    ...result,
    ...flow,
    assigneeId: canReadApplication ? o.assignee_id : null,
    application: canReadApplication && record ? record.fields : null,
    applicantId: canReadApplication && record ? record.applicantId : null,
    policy: record ? record.policy : result.policy || null,
    officialReceipt: receipt
      ? { id: receipt.id, source: receipt.source, result: receipt.result, verifiedAt: receipt.verified_at }
      : null,
  };
}

function mapHandoff(task) {
  return task ? {
    id: task.id, orderNo: task.order_no, itemName: task.item_name,
    fromOrg: task.from_org, toOrg: task.to_org, status: task.status, note: task.note,
    requestedBy: task.requested_by, createdAt: task.created_at,
    decidedAt: task.decided_at, decidedBy: task.decided_by, reason: task.decision_reason,
  } : null;
}

function latestHandoff(no) {
  return get('SELECT * FROM order_handoff WHERE order_no=? ORDER BY created_at DESC, id DESC LIMIT 1', no);
}

function assertNoPendingHandoff(order) {
  if (latestHandoff(order.no)?.status === 'pending') throw conflict('请等待镇级签收或退回');
}

function orderFlow(order, details = true) {
  const task = latestHandoff(order.no);
  const confirmed = get(`SELECT actor_id, at FROM order_event WHERE order_no=? AND event_type='elder_confirm'
    AND CASE WHEN json_valid(payload) THEN json_extract(payload,'$.action')='confirm_result' ELSE 0 END LIMIT 1`, order.no);
  const roles = task?.status === 'accepted' ? ['town'] : ['village', 'agent'];
  let nextAction;
  if (order.platform_state === 'done' || (order.platform_state === 'terminated' && order.result_source === 'official')) {
    nextAction = confirmed
      ? { key: 'view_result', roles: ['elder', 'family'], label: '查看办理结果' }
      : { key: 'confirm_result', roles: ['elder', 'family'], label: '申请人查看并确认收到结果' };
  } else if (order.platform_state === 'terminated') {
    nextAction = { key: 'view_history', roles: ['elder', 'family'], label: '查看终止记录' };
  } else if (order.platform_state === 'need_materials') {
    nextAction = { key: 'supplement_materials', roles: ['elder', 'family'], label: '在原工单补交所需材料' };
  } else if (task?.status === 'pending') {
    nextAction = { key: 'sign_handoff', roles: ['town'], label: '等待镇级实名签收' };
  } else if (order.platform_state === 'pending_accept') {
    nextAction = { key: 'accept', roles, label: '等待村级受理' };
  } else if (order.platform_state === 'awaiting_external') {
    nextAction = { key: 'verify_result', roles, label: '等待经办人核验回执' };
  } else if (task?.status === 'accepted') {
    nextAction = { key: 'review_at_town', roles, label: '镇级审核中' };
  } else {
    nextAction = { key: 'review_at_village', roles, label: '村级预审中' };
  }
  return {
    handoff: details ? mapHandoff(task) : null,
    nextAction,
    confirmation: confirmed ? { ...(details ? { actorId: confirmed.actor_id } : {}), at: confirmed.at } : null,
  };
}

function requestedMaterials(no, activeOnly = true) {
  return all(`SELECT * FROM order_material_request WHERE order_no=?
    ${activeOnly ? 'AND resolved_at IS NULL' : ''} ORDER BY created_at, id`, no).map((request) => {
    const evidence = all(`SELECT e.id, e.verified FROM order_material_evidence link
      JOIN evidence e ON e.id=link.evidence_id AND e.order_no=?
      WHERE link.request_item_id=? ORDER BY e.uploaded_at, e.id`, no, request.id)
      .map((row) => ({ id: row.id, verified: !!row.verified }));
    const verifiedCount = evidence.filter((row) => row.verified).length;
    return {
      id: request.id, name: request.name, note: request.reason, requestedBy: request.requested_by,
      createdAt: request.created_at, resolvedAt: request.resolved_at,
      status: verifiedCount ? 'verified' : evidence.length ? 'pending' : 'missing',
      evidenceCount: evidence.length, verifiedCount, evidence,
    };
  });
}

R('GET', '/api/v1/orders/:no', ['elder', 'family', 'village', 'agent', 'doctor', 'nurse', 'town'], (ctx) => {
  const o = getOrder(ctx.params.no);
  if (!o) throw notFound('工单不存在');
  assertOrderAccess(ctx.actor, o);
  const details = canReadOrderDetails(ctx.actor, o);
  const events = details ? all('SELECT * FROM order_event WHERE order_no=? ORDER BY at', o.no) : [];
  const logs = all('SELECT * FROM status_log WHERE order_no=? ORDER BY at', o.no);
  const ev = details ? all('SELECT * FROM evidence WHERE order_no=? ORDER BY uploaded_at', o.no) : [];
  const flow = orderFlow(o, details);
  return {
    order: mapOrderDetail(o, ctx.actor, flow),
    ...flow,
    events: events.map((x) => ({ type: x.event_type, actor: x.actor_id, at: x.at, payload: x.payload })),
    timeline: logs.map((x) => ({ from: x.from_state, to: x.to_state, at: x.at,
      ...(details ? { actor: x.actor_id, reason: x.reason } : {}) })),
    evidence: ev.map((x) => ({ id: x.id, type: x.type, verified: !!x.verified, at: x.uploaded_at })),
  };
});

// 材料清单与缺失项（供页面展示"还缺什么"）
R('GET', '/api/v1/orders/:no/checklist', ['elder', 'family', 'village', 'agent', 'town'], (ctx) => {
  const o = getOrder(ctx.params.no);
  if (!o) throw notFound('工单不存在');
  assertOrderDetailAccess(ctx.actor, o);

  const item = get('SELECT * FROM service_item WHERE code = ?', canonicalItemCode(o.item_code));
  const config = o.application_data ? serviceApplicationConfig(o.item_code) : null;
  const required = item && !config ? (item.materials || '').split(',').filter(Boolean) : [];
  const ev = all('SELECT * FROM evidence WHERE order_no = ?', o.no);
  const verified = ev.filter((e) => e.verified);
  const requests = requestedMaterials(o.no);
  const flow = orderFlow(o);

  // 按材料名逐项核验：重复上传同一种材料不能抵消另一种材料的缺失
  const items = requests.length ? requests : required.map((name) => {
    const uploaded = ev.filter((e) => (e.material || '').trim() === name);
    const verifiedForName = uploaded.filter((e) => e.verified);
    return {
      name,
      status: verifiedForName.length ? 'verified' : (uploaded.length ? 'pending' : 'missing'),
      evidenceCount: uploaded.length,
      verifiedCount: verifiedForName.length,
    };
  });
  // 未核验（含待核验）都算尚未补齐；状态仍保留三态供页面区分
  const missing = items.filter((x) => x.status !== 'verified').map((x) => x.name);

  const NEXT = {
    pending_accept: '等待村委受理',
    processing: missing.length ? '请补交缺失材料' : '材料齐全，等待转交或办理',
    need_materials: '请补交缺失材料',
    awaiting_external: '已提交主管部门，等待结果',
    done: '已办结',
    terminated: '已终止',
  };

  return {
    orderNo: o.no,
    itemName: item ? item.name : o.item_name,
    required: requests.length ? requests.map(({ name }) => name) : required,
    suggested: config?.materials || [],
    items,
    verifiedCount: verified.length,
    missing,
    requests: requestedMaterials(o.no, false),
    ...flow,
    nextStep: requests.length || flow.handoff ? flow.nextAction.label
      : config ? applicationMetadata(o.item_code, o.platform_state).currentStep : NEXT[o.platform_state] || '处理中',
    note: config?.materialsNote || '材料清单以当地现行规定为准；本清单来自事项配置',
  };
});

function handoffTargets(order) {
  return all(`SELECT scope.org FROM town_village_scope scope
    JOIN elder e ON e.village=scope.village
    WHERE e.id=? AND EXISTS (SELECT 1 FROM app_user u WHERE u.role='town' AND u.status='active' AND u.org=scope.org)
    ORDER BY scope.org`, order.elder_id).map(({ org }) => ({ org }));
}

R('GET', '/api/v1/orders/:no/handoff-targets', ['village', 'agent'], (ctx) => {
  const o = getOrder(ctx.params.no);
  if (!o) throw notFound('工单不存在');
  assertOrderWorker(ctx.actor, o);
  return { items: handoffTargets(o) };
});

R('GET', '/api/v1/handoffs', ['village', 'agent', 'town'], (ctx) => {
  const actor = ctx.actor;
  const direction = ctx.query.direction || (actor.role === 'town' ? 'incoming' : 'outgoing');
  const base = `SELECT h.*, o.item_name FROM order_handoff h JOIN service_order o ON o.no=h.order_no
    JOIN elder e ON e.id=o.elder_id`;
  let rows;
  if (direction === 'incoming' && actor.role === 'town') {
    rows = all(base + ` JOIN town_village_scope scope ON scope.org=h.to_org AND scope.village=e.village
      WHERE h.to_org=? ORDER BY h.created_at DESC, h.id DESC LIMIT 100`, actor.org || '');
  } else if (direction === 'outgoing' && actor.role === 'village') {
    rows = all(base + ' WHERE h.from_org=? AND e.village=? ORDER BY h.created_at DESC, h.id DESC LIMIT 100',
      actor.org || '', actor.village || '');
  } else if (direction === 'outgoing' && actor.role === 'agent') {
    rows = all(base + ' WHERE h.requested_by=? AND e.village=? ORDER BY h.created_at DESC, h.id DESC LIMIT 100',
      actor.id, actor.village || '');
  } else {
    throw forbidden('无法查看该方向的转交任务');
  }
  return { items: rows.map(mapHandoff) };
});

R('POST', '/api/v1/orders/:no/handoffs', ['village', 'agent'], (ctx) => {
  const o = getOrder(ctx.params.no);
  if (!o) throw notFound('工单不存在');
  assertOrderWorker(ctx.actor, o);
  if (o.platform_state !== 'processing' || !o.assignee_id) throw conflict('请先完成受理和材料预审');
  if (latestHandoff(o.no)?.status === 'accepted') throw conflict('该工单已由镇级签收');
  assertNoPendingHandoff(o);
  const { toOrg, note } = ctx.body;
  const reason = typeof note === 'string' ? note.trim() : '';
  if (!reason || reason.length > 500) throw bad('请填写转交说明（最多 500 字）');
  if (!ctx.actor.org || !handoffTargets(o).some((target) => target.org === toOrg)) throw forbidden('接收机构不在该工单的转交范围内');

  const id = nextNo('HF');
  tx(() => {
    run(`INSERT INTO order_handoff(id,order_no,from_org,to_org,requested_by,status,note,created_at)
      VALUES(?,?,?,?,?,'pending',?,?)`, id, o.no, ctx.actor.org, toOrg, ctx.actor.id, reason, now());
    run('UPDATE service_order SET updated_at=? WHERE no=?', now(), o.no);
    logStatus(o.no, o.platform_state, o.platform_state, ctx.actor.id, ctx.actor.role, '转交至 ' + toOrg + '，等待签收');
    notifyOrderHousehold(o, 'order_handoff');
    logEvent(o.no, 'submit_external', ctx.actor.id, { handoffId: id, toOrg, status: 'pending' });
  });
  return mapHandoff(latestHandoff(o.no));
});

function decideHandoff(ctx, status) {
  const o = getOrder(ctx.params.no);
  if (!o) throw notFound('工单不存在');
  const task = get(`SELECT h.* FROM order_handoff h JOIN elder e ON e.id=?
    JOIN town_village_scope scope ON scope.org=h.to_org AND scope.village=e.village
    WHERE h.id=? AND h.order_no=? AND h.to_org=?`, o.elder_id, ctx.params.id, o.no, ctx.actor.org || '');
  if (!task) throw forbidden('该转交未投递至当前镇级机构');
  if (task.status !== 'pending' || o.platform_state !== 'processing') throw conflict('该转交已处理或工单状态已变化');
  const reason = typeof ctx.body.reason === 'string' ? ctx.body.reason.trim() : '';
  if (reason.length > 500 || (status === 'returned' && !reason)) throw bad('处理说明最多 500 字，退回时必填');
  const at = now();
  tx(() => {
    const updated = run(`UPDATE order_handoff SET status=?, decided_by=?, decided_at=?, decision_reason=?
      WHERE id=? AND status='pending'`, status, ctx.actor.id, at, reason || null, task.id);
    if (!updated.changes) throw conflict('该转交已处理');
    if (status === 'accepted') {
      touchOrder(o.no, { assignee_id: ctx.actor.id, assignee_name: ctx.actor.name, assigned_at: at, assignment_state: 'assigned' });
      run(`INSERT INTO assignment_log(id,order_no,action,from_user,to_user,reason,actor,at)
        VALUES(?,?,?,?,?,?,?,?)`, nextNo('AL'), o.no, 'reassign', o.assignee_id, ctx.actor.id,
        '镇级签收：' + task.to_org, ctx.actor.id, at);
    } else {
      run('UPDATE service_order SET updated_at=? WHERE no=?', at, o.no);
    }
    logStatus(o.no, o.platform_state, o.platform_state, ctx.actor.id, ctx.actor.role,
      status === 'accepted' ? '镇级签收：' + task.to_org : '镇级退回：' + reason);
    logEvent(o.no, status === 'accepted' ? 'sign' : 'return', ctx.actor.id, { handoffId: task.id, status, reason: reason || null });
  });
  return mapHandoff(latestHandoff(o.no));
}

R('POST', '/api/v1/orders/:no/handoffs/:id/accept', ['town'], (ctx) => decideHandoff(ctx, 'accepted'));
R('POST', '/api/v1/orders/:no/handoffs/:id/return', ['town'], (ctx) => decideHandoff(ctx, 'returned'));

// 转交责任部门/岗位（记录交给谁、何时、凭据）
R('POST', '/api/v1/orders/:no/transfer', ['village', 'agent'], (ctx) => {
  const o = getOrder(ctx.params.no);
  if (!o) throw notFound('工单不存在');
  assertOrderWorker(ctx.actor, o);
  assertNoPendingHandoff(o);
  if (['done', 'terminated'].includes(o.platform_state)) throw conflict('工单已结束');
  if (o.assignee_id !== ctx.actor.id && ctx.actor.role !== 'village') {
    throw forbidden('只能转交派给自己的工单');
  }
  const toOrg = String(ctx.body.toOrg || '').trim();
  if (!toOrg) throw bad('必须填写接收部门或岗位');
  if (!ctx.body.note) throw bad('必须填写转交说明或凭据');

  tx(() => {
    run(`INSERT INTO assignment_log(id,order_no,action,from_user,to_user,reason,actor,at)
         VALUES(?,?,?,?,?,?,?,?)`,
      nextNo('AL'), o.no, 'manual', ctx.actor.id, toOrg,
      '转交至 ' + toOrg + '：' + ctx.body.note, ctx.actor.id, now());
    logStatus(o.no, o.platform_state, 'awaiting_external', ctx.actor.id, ctx.actor.role,
      '转交至 ' + toOrg);
    logEvent(o.no, 'submit_external', ctx.actor.id, { toOrg, note: ctx.body.note });
    touchOrder(o.no, { platform_state: 'awaiting_external' });
  });
  return { orderNo: o.no, toOrg, at: now(), note: '已记录转交；官方结果仍需回执核验' };
});

R('POST', '/api/v1/orders/:no/accept', ['village', 'agent'], (ctx) => {
  const o = getOrder(ctx.params.no);
  if (!o) throw notFound('工单不存在');
  assertOrderWorker(ctx.actor, o, { accepting: true });
  if (o.platform_state !== 'pending_accept') throw conflict(`当前状态 ${o.platform_state} 不可接单`);
  tx(() => {
    // 原子抢占：只有仍在待受理的工单才能被改，避免两人同时接单
    const upd = run(`UPDATE service_order SET platform_state='processing', assignment_state='assigned', assignee_id=?, assignee_name=?, assigned_at=?, updated_at=?
                     WHERE no=? AND platform_state='pending_accept'`,
      ctx.actor.id, ctx.actor.name, now(), now(), o.no);
    if (!upd.changes) throw conflict('工单已被他人接单');
    run('INSERT INTO dispatch(id,order_no,to_user,to_name,by_user,at,accept_at) VALUES(?,?,?,?,?,?,?)',
      nextNo('DP'), o.no, ctx.actor.id, ctx.actor.name, ctx.actor.id, now(), now());
    logStatus(o.no, 'pending_accept', 'processing', ctx.actor.id, ctx.actor.role,
      '受理' + (ctx.body.opinion ? '：' + String(ctx.body.opinion).slice(0, 120) : ''));
    logEvent(o.no, 'accept', ctx.actor.id, { opinion: ctx.body.opinion || null });
    notifyOrderHousehold(o, 'order_accepted');
  });
  return { platformState: 'processing' };
});

R('POST', '/api/v1/orders/:no/need-materials', ['village', 'agent', 'town'], (ctx) => {
  const o = getOrder(ctx.params.no);
  if (!o) throw notFound('工单不存在');
  assertOrderWorker(ctx.actor, o);
  assertNoPendingHandoff(o);
  if (!['processing', 'need_materials'].includes(o.platform_state)) throw conflict('当前状态不可要求补件');
  if (requestedMaterials(o.no).length) throw conflict('该工单已有未完成的补件要求');
  const { missing, note } = ctx.body;
  if (!Array.isArray(missing) || missing.length === 0 || missing.length > 20 ||
      missing.some((name) => typeof name !== 'string' || !name.trim() || name.trim().length > 80)) {
    throw bad('请列明缺失材料（每项最多 80 字，最多 20 项）');
  }
  const reason = typeof note === 'string' ? note.trim() : '';
  if (reason.length > 500) throw bad('补件说明最多 500 字');
  const names = [...new Set(missing.map((name) => name.trim()))];
  tx(() => {
    for (const name of names) {
      run(`INSERT INTO order_material_request(id,order_no,name,requested_by,reason,created_at)
        VALUES(?,?,?,?,?,?)`, nextNo('MR'), o.no, name, ctx.actor.id, reason || null, now());
    }
    touchOrder(o.no, { platform_state: 'need_materials' });
    logStatus(o.no, o.platform_state, 'need_materials', ctx.actor.id, ctx.actor.role, '请求补交材料');
    logEvent(o.no, 'return', ctx.actor.id, { missing: names, reason: reason || null });
    notifyOrderHousehold(o, 'order_need_materials');
  });
  return { platformState: 'need_materials', items: requestedMaterials(o.no), ...orderFlow(getOrder(o.no)) };
});

R('POST', '/api/v1/orders/:no/materials-complete', ['village', 'agent', 'town'], (ctx) => {
  const o = getOrder(ctx.params.no);
  if (!o) throw notFound('工单不存在');
  assertOrderWorker(ctx.actor, o);
  assertNoPendingHandoff(o);
  if (o.platform_state !== 'need_materials') throw conflict('当前状态不在待补材料');
  const requests = requestedMaterials(o.no);
  if (requests.length === 0) throw conflict('尚未登记本次缺件清单，请经办人补录清单');
  if (requests.some((item) => item.status !== 'verified')) throw conflict('请核验本次请求中的每项材料');
  tx(() => {
    run('UPDATE order_material_request SET resolved_at=? WHERE order_no=? AND resolved_at IS NULL', now(), o.no);
    touchOrder(o.no, { platform_state: 'processing' });
    logStatus(o.no, 'need_materials', 'processing', ctx.actor.id, ctx.actor.role, '材料补齐');
    logEvent(o.no, 'material_added', ctx.actor.id, { note: ctx.body.note || null, requests: requests.map((item) => item.id) });
  });
  return { platformState: 'processing', ...orderFlow(getOrder(o.no)) };
});

R('POST', '/api/v1/orders/:no/submit-external', ['village', 'agent', 'town'], (ctx) => {
  const o = getOrder(ctx.params.no);
  if (!o) throw notFound('工单不存在');
  assertOrderWorker(ctx.actor, o);
  assertNoPendingHandoff(o);
  if (!['processing'].includes(o.platform_state)) throw conflict('当前状态不可提交外部');
  const logId = nextNo('EXT');
  tx(() => {
    touchOrder(o.no, { platform_state: 'awaiting_external', business_conclusion: 'pending', result_source: 'mock' });
    run(`INSERT INTO external_request_log(id,order_no,adapter,endpoint,request_masked,response_masked,result_source,status_code,idempotency_key,at)
         VALUES(?,?,?,?,?,?,?,?,?,?)`,
      logId, o.no, ctx.body.adapter || 'generic', '/submit', JSON.stringify({ ref: ctx.body.payloadRef || null }), null, 'mock', 200, null, now());
    logStatus(o.no, 'processing', 'awaiting_external', ctx.actor.id, ctx.actor.role, '提交外部（模拟）');
    logEvent(o.no, 'submit_external', ctx.actor.id, { adapter: ctx.body.adapter });
  });
  return { platformState: 'awaiting_external', businessConclusion: 'pending', resultSource: 'mock', demo: true, requestLogId: logId };
});

R('POST', '/api/v1/orders/:no/external-callback', ['village', 'agent', 'town'], (ctx) => {
  const o = getOrder(ctx.params.no);
  if (!o) throw notFound('工单不存在');
  assertOrderWorker(ctx.actor, o);
  assertNoPendingHandoff(o);
  const key = ctx.body.idempotencyKey || ctx.idempotencyKey;
  const fingerprint = JSON.stringify({ c: ctx.body.conclusion || 'pending', s: ctx.body.resultSource || 'mock' });
  if (key) {
    const dup = get('SELECT * FROM external_request_log WHERE idempotency_key = ?', key);
    if (dup) {
      if (dup.order_no !== o.no || (dup.request_masked && dup.request_masked !== fingerprint)) {
        throw conflict('同一幂等键已用于不同请求');
      }
      return { duplicated: true, resultSource: dup.result_source, at: dup.at };
    }
  }
  if (o.platform_state === 'done') throw conflict('工单已办结，拒绝迟到的外部回调');
  if (o.platform_state === 'terminated') throw conflict('工单已终止，拒绝外部回调');
  if (o.platform_state !== 'awaiting_external') throw conflict('当前状态不在待外部确认');
  const conclusion = ctx.body.conclusion || 'pending';
  // 回调只能写入 mock；official 必须由持有适配器密钥的服务端调用
  let source = 'mock';
  if (ctx.body.resultSource === 'official') {
    if (!process.env.XQB_ADAPTER_KEY || ctx.adapterKey !== process.env.XQB_ADAPTER_KEY) {
      throw forbidden('模拟回调不能声明为官方结果');
    }
    source = 'official';
  } else if (ctx.body.resultSource && ctx.body.resultSource !== 'mock') {
    throw bad('回调来源只能是 mock 或 official（需适配器密钥）');
  }
  tx(() => {
    touchOrder(o.no, { business_conclusion: conclusion, result_source: source });
    run(`INSERT INTO external_request_log(id,order_no,adapter,endpoint,request_masked,response_masked,result_source,status_code,idempotency_key,at)
         VALUES(?,?,?,?,?,?,?,?,?,?)`,
      nextNo('EXT'), o.no, 'callback', '/callback', fingerprint, null, source, 200, key || null, now());
    logEvent(o.no, 'external_result', ctx.actor.id, { conclusion, source });
  });
  return {
    businessConclusion: conclusion,
    resultSource: source,
    demo: source === 'mock',
    allowedToClose: source !== 'mock' && conclusion === 'success',
  };
});

// ================= R14.2：真实材料上传（受控存储 + 权限下载） =================
const UPLOAD_DIR = process.env.XQB_UPLOAD_DIR || require('path').join(__dirname, 'data', 'uploads');
const MAX_BYTES = 5 * 1024 * 1024;
const ALLOW_MIME = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'application/pdf': '.pdf' };

function ensureUploadDir() {
  const fs = require('fs');
  if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

/** 上传：base64 JSON（避免引入 multipart 依赖），落盘后用随机名，不暴露可猜 URL */
// ================= R14.3：官方回执登记与核验 =================
R('POST', '/api/v1/orders/:no/receipts', ['village', 'agent', 'town'], (ctx) => {
  const o = getOrder(ctx.params.no);
  if (!o) throw notFound('工单不存在');
  assertOrderWorker(ctx.actor, o);
  assertNoPendingHandoff(o);
  if (['done', 'terminated'].includes(o.platform_state)) throw conflict('工单已结束');
  const signed = latestHandoff(o.no)?.status === 'accepted';
  if (signed && !['processing', 'awaiting_external'].includes(o.platform_state)) throw conflict('请先完成材料审核');

  const { source, bizNo, result, evidenceId, issuedAt, elderId } = ctx.body;
  if (!source) throw bad('必须填写出具部门');
  if (!bizNo) throw bad('必须填写官方业务编号');
  if (!['success', 'failed', 'need_materials'].includes(result)) throw bad('回执结论不合法');
  if (!evidenceId) throw bad('必须上传回执文件');

  // 老人一致性：回执必须对应当前工单的老人
  if (elderId && elderId !== o.elder_id) throw bad('回执所属老人与工单不一致');

  const ev = get('SELECT * FROM evidence WHERE id = ? AND order_no = ?', evidenceId, o.no);
  if (!ev) throw bad('回执文件不存在或不属于该工单');
  if (signed && (ev.type !== 'receipt' || !ev.file_path || !ev.sha256)) throw bad('请先上传原工单的正式回执文件');

  // 业务编号唯一：防止一张回执重复办结多个工单
  const dup = get('SELECT * FROM official_receipt WHERE biz_no = ?', bizNo);
  if (dup) {
    if (dup.sha256 && ev.sha256 && dup.sha256 !== ev.sha256) {
      throw conflict('同一业务编号的回执文件指纹不一致，疑似被替换');
    }
    throw conflict('该业务编号已登记过回执');
  }

  const id = nextNo('RC');
  tx(() => {
    run(`INSERT INTO official_receipt(id,order_no,source,biz_no,result,issued_at,evidence_id,sha256,
          uploaded_by,uploaded_at,verified)
         VALUES(?,?,?,?,?,?,?,?,?,?,0)`,
      id, o.no, source, bizNo, result, issuedAt || now(), evidenceId, ev.sha256 || null, ctx.actor.id, now());
    if (signed && o.platform_state === 'processing') {
      touchOrder(o.no, { platform_state: 'awaiting_external' });
      logStatus(o.no, 'processing', 'awaiting_external', ctx.actor.id, ctx.actor.role, '已登记回执，等待核验');
    }
    logEvent(o.no, 'external_result', ctx.actor.id, { receiptId: id, bizNo, result, verified: false });
  });
  return { receiptId: id, verified: false, note: '已登记回执，需人工核验后方可作为办结依据' };
});

R('POST', '/api/v1/receipts/:id/verify', ['village', 'town'], (ctx) => {
  const r = get('SELECT * FROM official_receipt WHERE id = ?', ctx.params.id);
  if (!r) throw notFound('回执不存在');
  const order = getOrder(r.order_no);
  if (!order) throw notFound('工单不存在');
  assertOrderWorker(ctx.actor, order);
  assertNoPendingHandoff(order);
  if (['done', 'terminated'].includes(order.platform_state)) throw conflict('工单已结束');
  if (r.verified) throw conflict('该回执已核验');
  const note = typeof ctx.body.note === 'string' ? ctx.body.note.trim() : '';
  if (!note || note.length > 500) throw bad('核验必须记录依据（最多 500 字）');
  const next = r.result === 'need_materials' ? 'need_materials' : order.platform_state;

  tx(() => {
    run('UPDATE official_receipt SET verified=1, verified_by=?, verified_at=?, verify_note=? WHERE id=?',
      ctx.actor.id, now(), note, r.id);
    run('UPDATE evidence SET verified=1, verifier=?, verified_at=?, verify_note=? WHERE id=? AND order_no=?',
      ctx.actor.id, now(), note, r.evidence_id, r.order_no);
    touchOrder(r.order_no, {
      platform_state: next,
      business_conclusion: r.result === 'need_materials' ? 'pending' : r.result,
      result_source: 'official',
    });
    logStatus(r.order_no, order.platform_state, next, ctx.actor.id, ctx.actor.role, '回执核验：' + r.result);
    logEvent(r.order_no, 'external_result', ctx.actor.id, { receiptId: r.id, result: r.result, verified: true });
  });
  return { receiptId: r.id, result: r.result, verifiedBy: ctx.actor.name };
});

// ================= R14.7.1：远程问诊预约（时段+容量+并发） =================
const PERIOD_TIME = { am: ['08:00', '12:00'], pm: ['14:00', '17:00'] };

R('GET', '/api/v1/consult/doctors', ['elder', 'family', 'village', 'agent', 'doctor', 'nurse', 'town'], ({ actor, query }) => {
  ensureDutyToday();
  const elderId = actor.role === 'elder' ? actor.elder_id : query.elderId;
  if (elderId && actor.role === 'family') assertFamilyConsultAccess(actor, elderId, 'CONSULT_ASSIST');
  else if (elderId && actor.role !== 'elder') assertElderAccess(actor, elderId,'view_basic');
  const village = elderId ? get('SELECT village FROM elder WHERE id=?',elderId)?.village : actor.village;
  const items = all("SELECT id,name,org FROM app_user WHERE role='doctor' AND status='active' AND village=? ORDER BY name",village || '');
  return { items };
});

R('GET','/api/v1/consult/doctors/:id',['elder','family','village','doctor'],({ actor,params,query })=>{
  const doctor = get("SELECT id,name,org,village FROM app_user WHERE id=? AND role='doctor' AND status='active'",params.id);
  if (!doctor) throw notFound('没有找到村医');
  const elderId = actor.role === 'elder' ? actor.elder_id : query.elderId;
  if (actor.role === 'family') assertFamilyConsultAccess(actor,elderId,'CONSULT_ASSIST');
  if (elderId && actor.role === 'village') assertElderAccess(actor,elderId,'view_basic');
  const village = elderId ? get('SELECT village FROM elder WHERE id=?',elderId)?.village : actor.village;
  if (!village || village !== doctor.village) throw forbidden('该村医不在当前服务范围内');
  return doctor;
});

R('GET', '/api/v1/consult/slots', ['elder', 'family', 'village', 'agent', 'doctor', 'nurse', 'town'], (ctx) => {
  const { doctorId, date } = ctx.query;
  // 演示环境：按需生成未来 3 天时段（幂等）
  if (doctorId && date && demoEnabled()) {
    const day = new Date(String(date) + 'T00:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(day.valueOf()) || day.toISOString().slice(0, 10) !== date) {
      throw bad('预约日期格式不正确');
    }
    const docs = all("SELECT id FROM app_user WHERE role='doctor' AND status='active'");
    for (const d of docs) {
      for (const [period, st, et, cap] of [['am', '08:00', '12:00', 4], ['pm', '14:00', '17:00', 3]]) {
        const sid = `CS-${d.id}-${date}-${period}`;
        if (!get('SELECT 1 AS x FROM consult_slot WHERE id = ?', sid)) {
          run(`INSERT INTO consult_slot(id,doctor_id,slot_date,period,start_time,end_time,capacity,booked_count,status,created_at)
               VALUES(?,?,?,?,?,?,?,0,'open',?)`, sid, d.id, date, period, st, et, cap, now());
        }
      }
    }
  }
  const rows = doctorId && date
    ? all('SELECT * FROM consult_slot WHERE doctor_id=? AND slot_date=? ORDER BY period', doctorId, date)
    : all('SELECT * FROM consult_slot WHERE slot_date >= ? ORDER BY slot_date, period LIMIT 30', new Date().toISOString().slice(0, 10));
  return {
    items: rows.map((r) => ({
      id: r.id, doctorId: r.doctor_id, date: r.slot_date, period: r.period,
      startTime: r.start_time, endTime: r.end_time,
      capacity: r.capacity, booked: r.booked_count,
      remaining: Math.max(0, r.capacity - r.booked_count),
      status: r.status,
    })),
  };
});

R('POST','/api/v1/consult/slots',['doctor'],({actor,body})=>{
  const { date,period } = body;
  const day = Date.parse(date + 'T00:00:00+08:00');
  const capacity = Number(body.capacity);
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(day) || day < chinaDayStart() || day > chinaDayStart() + 60*86400_000 ||
      !Object.hasOwn(PERIOD_TIME,period) || !Number.isInteger(capacity) || capacity < 1 || capacity > 30) {
    throw bad('请选择未来 60 天内的日期、时段和 1 至 30 个名额');
  }
  const [start,end] = PERIOD_TIME[period];
  if (Date.parse(date+'T'+end+':00+08:00') <= now()) throw bad('该时段已结束');
  const id = 'CS-' + actor.id + '-' + date + '-' + period;
  const result = run(`INSERT INTO consult_slot(id,doctor_id,slot_date,period,start_time,end_time,capacity,booked_count,status,created_at)
    VALUES(?,?,?,?,?,?,?,0,'open',?) ON CONFLICT(doctor_id,slot_date,period) DO UPDATE SET
    capacity=excluded.capacity,status='open' WHERE consult_slot.booked_count<=excluded.capacity`,
    id,actor.id,date,period,start,end,capacity,now());
  if (!result.changes) throw conflict('名额不能低于已经预约的人数');
  return { id, date, period, capacity };
});

const CONSULT_TOPICS = ['近期身体不舒服', '慢病复诊', '体检报告解读', '用药问题', '复诊或转诊咨询'];

R('GET', '/api/v1/consult/topics', ['elder', 'family','village'], () => {
  const counts = new Map(all(`SELECT topic, COUNT(*) AS n FROM consult_appointment_input
    WHERE topic IS NOT NULL GROUP BY topic HAVING COUNT(*) >= 5`).map(row => [row.topic, Number(row.n)]));
  return { items: CONSULT_TOPICS.toSorted((a, b) => (counts.get(b) || 0) - (counts.get(a) || 0)) };
});

R('POST', '/api/v1/consult/appointments', ['elder', 'family', 'village', 'agent'], (ctx) => {
  let elderId = ctx.body.elderId;
  if (ctx.actor.role === 'elder') {
    if (!ctx.actor.elder_id) throw forbidden('账号未绑定老人档案');
    if (elderId && elderId !== ctx.actor.elder_id) throw forbidden('只能为本人预约');
    elderId = ctx.actor.elder_id;
  }
  if (!elderId) throw bad('缺少老人档案');
  if (ctx.actor.role === 'family') assertFamilyConsultAccess(ctx.actor, elderId, 'CONSULT_ASSIST');
  else assertContactAccess(ctx.actor, elderId);

  const { slotId, symptom, phone, topic, photo } = ctx.body;
  if (!slotId) throw bad('请选择预约时段');
  if (typeof symptom !== 'string' || symptom.trim().length < 2 || symptom.trim().length > 1000) throw bad('咨询问题需填写 2 至 1000 字');
  if (phone && !/^1[3-9]\d{9}$/.test(String(phone))) throw bad('联系电话格式不正确');
  if (topic && !CONSULT_TOPICS.includes(topic)) throw bad('请选择有效的咨询分类');
  let photoBody = null;
  if (photo != null) {
    if (typeof photo.dataBase64 !== 'string' || photo.dataBase64.length > 4 * Math.ceil(768 * 1024 / 3) ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(photo.dataBase64)) throw bad('请上传 768KB 以内的照片');
    photoBody = Buffer.from(photo.dataBase64, 'base64');
    const header = photoBody.subarray(0, 8).toString('hex');
    if (!(photo.mime === 'image/jpeg' && header.startsWith('ffd8ff')) &&
        !(photo.mime === 'image/png' && header === '89504e470d0a1a0a')) throw bad('照片须为 JPG 或 PNG');
  }

  const slot = get('SELECT * FROM consult_slot WHERE id = ?', slotId);
  if (!slot) throw notFound('时段不存在');
  const doctor = get("SELECT * FROM app_user WHERE id=? AND role='doctor' AND status='active'", slot.doctor_id);
  if (!doctor || !staffCanServeVillage(doctor, elderId)) throw forbidden('请选择当前老人所在村的村医');
  if (slot.status !== 'open') throw conflict('该时段已停诊');
  if (slot.slot_date < new Date().toISOString().slice(0, 10)) throw conflict('不能预约过去的日期');

  const dup = get("SELECT * FROM consult_appointment WHERE elder_id=? AND slot_id=? AND status IN ('pending','confirmed')", elderId, slotId);
  if (dup) throw conflict('您已预约该时段');

  const no = nextNo('CA');
  tx(() => {
    // 原子占位：只有还有余量才能 +1，防止并发超额
    const upd = run(`UPDATE consult_slot SET booked_count = booked_count + 1
                      WHERE id = ? AND status='open' AND booked_count < capacity`, slotId);
    if (!upd.changes) throw conflict('该时段已约满');
    run(`INSERT INTO consult_appointment(appointment_no,elder_id,doctor_id,slot_id,symptom,phone,status,created_at,updated_at)
         VALUES(?,?,?,?,?,?, 'pending', ?, ?)`,
      no, elderId, slot.doctor_id, slotId, String(symptom).trim(), phone || null, now(), now());
    if (topic || photoBody) {
      run('INSERT INTO consult_appointment_input(appointment_no,topic,photo_mime,photo_body) VALUES(?,?,?,?)',
        no, topic || null, photoBody ? photo.mime : null, photoBody);
    }
    run(`INSERT INTO consult_appointment_log(id,appointment_no,from_status,to_status,actor,note,at)
         VALUES(?,?,?,?,?,?,?)`, nextNo('CAL'), no, null, 'pending', ctx.actor.id, '提交预约', now());
    notifyInApp(slot.doctor_id,'consult_requested',no);
  });
  return { appointmentNo: no, status: 'pending', note: '预约已提交，等待卫生室确认' };
});

function assertFamilyConsultAccess(actor, elderId, scope) {
  assertElderScope(actor, elderId, scope);
  if (!authorizedItem(grantedScopes(actor.id, elderId), 'TEL_CONSULT')) throw forbidden('问诊不在授权事项内');
}

function canReadConsultNote(actor, appointment) {
  if (actor.role === 'family') return grantedScopes(actor.id, appointment.elder_id).includes('HEALTH_VIEW');
  return actor.role === 'elder' || actor.role === 'doctor';
}

function notifyConsultHousehold(appointment,template) {
  notifyInApp(elderAccountId(appointment.elder_id),template,appointment.appointment_no);
  for (const { user_id: userId } of all('SELECT DISTINCT user_id FROM contact_relation WHERE elder_id=? AND user_id IS NOT NULL AND verified=1',appointment.elder_id)) {
    const scopes = grantedScopes(userId,appointment.elder_id);
    if (scopes.includes('ORDER_VIEW') && authorizedItem(scopes,'TEL_CONSULT')) notifyInApp(userId,template,appointment.appointment_no);
  }
}

R('GET', '/api/v1/consult/appointments', ['elder', 'family', 'doctor', 'village'], (ctx) => {
  let rows;
  if (ctx.actor.role === 'elder') {
    rows = all('SELECT * FROM consult_appointment WHERE elder_id=? ORDER BY created_at DESC', ctx.actor.elder_id || '__none__');
  } else if (ctx.actor.role === 'doctor') {
    rows = all('SELECT * FROM consult_appointment WHERE doctor_id=? ORDER BY created_at DESC', ctx.actor.id);
  } else if (ctx.actor.role === 'family') {
    const ids = familyGrants(ctx.actor.id)
      .filter((r) => {
        const scopes = scopesOfAuth(r.id, r.scope);
        return scopes.includes('ORDER_VIEW') && authorizedItem(scopes, 'TEL_CONSULT');
      })
      .map((r) => r.elder_id);
    rows = ids.length
      ? all(`SELECT * FROM consult_appointment WHERE elder_id IN (${ids.map(() => '?').join(',')}) ORDER BY created_at DESC`, ...ids)
      : [];
  } else {
    rows = all(`SELECT a.* FROM consult_appointment a JOIN elder e ON e.id=a.elder_id
                WHERE e.village=? ORDER BY a.created_at DESC LIMIT 50`, ctx.actor.village || '');
  }
  return { items: rows.map((r) => ({
    appointmentNo: r.appointment_no, elderId: r.elder_id, doctorId: r.doctor_id, slotId: r.slot_id,
    elderName: get('SELECT name FROM elder WHERE id=?', r.elder_id)?.name,
    status: r.status, createdAt: r.created_at, symptom: canReadConsultNote(ctx.actor, r) ? r.symptom : null,
    doctorName: get('SELECT name FROM app_user WHERE id=?', r.doctor_id)?.name,
    date: get('SELECT slot_date FROM consult_slot WHERE id=?', r.slot_id)?.slot_date,
  })) };
});

R('GET', '/api/v1/consult/appointments/:no', ['elder', 'family', 'doctor', 'village', 'agent', 'town'], (ctx) => {
  const a = get('SELECT * FROM consult_appointment WHERE appointment_no = ?', ctx.params.no);
  if (!a) throw notFound('预约不存在');
  const isOwner = ctx.actor.role === 'elder' && a.elder_id === ctx.actor.elder_id;
  const isDoctor = ctx.actor.role === 'doctor' && a.doctor_id === ctx.actor.id;
  const isStaff = ['village', 'town', 'agent'].includes(ctx.actor.role) && staffHasRelation(ctx.actor, a.elder_id);
  if (!isOwner && !isDoctor && !isStaff) {
    if (ctx.actor.role === 'family') {
      assertFamilyConsultAccess(ctx.actor, a.elder_id, 'ORDER_VIEW');
    } else throw forbidden('无权查看该预约');
  }
  const hasDetail = canReadConsultNote(ctx.actor, a);
  const slot = get('SELECT slot_date, start_time, end_time FROM consult_slot WHERE id=?', a.slot_id);
  const doctor = get('SELECT name FROM app_user WHERE id=?', a.doctor_id);
  const followup = hasDetail ? get('SELECT note, recorded_at FROM consult_followup WHERE appointment_no=?', a.appointment_no) : null;
  const input = hasDetail ? get('SELECT topic,photo_mime,photo_body FROM consult_appointment_input WHERE appointment_no=?', a.appointment_no) : null;
  const logs = all('SELECT * FROM consult_appointment_log WHERE appointment_no=? ORDER BY at', a.appointment_no);
  return {
    appointmentNo: a.appointment_no, elderId: a.elder_id, doctorId: a.doctor_id, slotId: a.slot_id,
    symptom: hasDetail ? a.symptom : null, phone: (isOwner || isDoctor || ctx.actor.role === 'family' && hasDetail) ? a.phone : null,
    status: a.status, createdAt: a.created_at, doctorName: doctor?.name, date: slot?.slot_date,
    elderName: get('SELECT name FROM elder WHERE id=?',a.elder_id)?.name,
    startTime: slot?.start_time, endTime: slot?.end_time, followup,
    canCancel: isOwner || isDoctor || (isStaff && ctx.actor.role === 'village') ||
      (ctx.actor.role === 'family' && grantedScopes(ctx.actor.id,a.elder_id).includes('CONSULT_ASSIST')),
    photo: input?.photo_body ? `data:${input.photo_mime};base64,${Buffer.from(input.photo_body).toString('base64')}` : null,
    timeline: logs.map((l) => ({
      from: l.from_status, to: l.to_status, at: l.at,
      note: hasDetail || (isStaff && l.actor === ctx.actor.id && l.note?.startsWith('村委改约：')) ? l.note : null,
    })),
  };
});

function transitionAppointment(ctx, fromStatuses, toStatus, note, { release = false, record } = {}) {
  const a = get('SELECT * FROM consult_appointment WHERE appointment_no = ?', ctx.params.no);
  if (!a) throw notFound('预约不存在');
  if (ctx.actor.role === 'doctor' && a.doctor_id !== ctx.actor.id) throw forbidden('不是你的预约');
  if (ctx.actor.role === 'village' && !staffCanServeVillage(ctx.actor, a.elder_id)) throw forbidden('预约不在你的村级办理范围内');
  if (!fromStatuses.includes(a.status)) throw conflict(`当前状态 ${a.status} 不能执行该操作`);
  tx(() => {
    run('UPDATE consult_appointment SET status=?, updated_at=? WHERE appointment_no=? AND status=?',
      toStatus, now(), a.appointment_no, a.status);
    if (release) run('UPDATE consult_slot SET booked_count = booked_count - 1 WHERE id=? AND booked_count > 0', a.slot_id);
    if (record) record(a);
    run(`INSERT INTO consult_appointment_log(id,appointment_no,from_status,to_status,actor,note,at)
         VALUES(?,?,?,?,?,?,?)`, nextNo('CAL'), a.appointment_no, a.status, toStatus, ctx.actor.id, note, now());
    const template = { confirmed:'consult_confirmed',completed:'consult_completed',cancelled:'consult_cancelled' }[toStatus];
    if (template) notifyConsultHousehold(a,template);
    if (toStatus === 'cancelled' && a.doctor_id !== ctx.actor.id) notifyInApp(a.doctor_id,template,a.appointment_no);
  });
  return { appointmentNo: a.appointment_no, status: toStatus };
}

R('POST', '/api/v1/consult/appointments/:no/confirm', ['doctor', 'village'], (ctx) =>
  transitionAppointment(ctx, ['pending'], 'confirmed', ctx.actor.role === 'village' ? '村委已确认预约安排' : '村医确认预约'));
R('POST', '/api/v1/consult/appointments/:no/reschedule', ['village'], (ctx) => {
  const a = get('SELECT * FROM consult_appointment WHERE appointment_no=?', ctx.params.no);
  if (!a) throw notFound('预约不存在');
  if (!staffCanServeVillage(ctx.actor, a.elder_id)) throw forbidden('预约不在你的村级办理范围内');
  if (!['pending','confirmed'].includes(a.status)) throw conflict('该预约已结束');
  const note = String(ctx.body.note || '').trim();
  if (!note || note.length > 300) throw bad('请填写 300 字以内的改约原因');
  const slot = get('SELECT * FROM consult_slot WHERE id=? AND doctor_id=?', ctx.body.slotId || '', a.doctor_id);
  if (!slot || slot.id === a.slot_id || slot.status !== 'open') throw bad('请选择该村医的其他可预约时段');
  if (Date.parse(slot.slot_date + 'T' + slot.end_time + ':00+08:00') <= now()) throw conflict('新时段已结束');
  if (get("SELECT 1 FROM consult_appointment WHERE elder_id=? AND slot_id=? AND status IN ('pending','confirmed')", a.elder_id, slot.id)) {
    throw conflict('该村民已预约新时段');
  }
  tx(() => {
    if (!run("UPDATE consult_slot SET booked_count=booked_count+1 WHERE id=? AND status='open' AND booked_count<capacity", slot.id).changes) {
      throw conflict('新时段已约满');
    }
    const changed = run("UPDATE consult_appointment SET slot_id=?, status='pending', updated_at=? WHERE appointment_no=? AND status=? AND slot_id=?",
      slot.id, now(), a.appointment_no, a.status, a.slot_id);
    if (!changed.changes) throw conflict('预约已经更新，请刷新');
    run('UPDATE consult_slot SET booked_count=booked_count-1 WHERE id=? AND booked_count>0', a.slot_id);
    run('INSERT INTO consult_appointment_log(id,appointment_no,from_status,to_status,actor,note,at) VALUES(?,?,?,?,?,?,?)',
      nextNo('CAL'), a.appointment_no, a.status, 'pending', ctx.actor.id, '村委改约：' + note, now());
    notifyConsultHousehold(a,'consult_rescheduled');
    notifyInApp(a.doctor_id,'consult_rescheduled',a.appointment_no);
  });
  return { appointmentNo: a.appointment_no, slotId: slot.id, status: 'pending' };
});
R('POST', '/api/v1/consult/appointments/:no/complete', ['doctor'], (ctx) => {
  const note = String(ctx.body.note || '').trim();
  const prescriptionRef = String(ctx.body.prescriptionRef || '').trim();
  const prescriptionUntil = String(ctx.body.prescriptionUntil || '').trim();
  const instructions = String(ctx.body.instructions || '').trim();
  const nurseId = String(ctx.body.nurseId || '').trim();
  if (note.length > 1000 || prescriptionRef.length > 100 || instructions.length > 1000) throw bad('记录内容过长');
  if (prescriptionRef || prescriptionUntil || instructions || nurseId) {
    if (!prescriptionRef || !prescriptionUntil || !instructions || !nurseId || !note) {
      throw bad('交接用药提醒时需填写接诊记录、处方编号、截止日期、医嘱原文和护理员');
    }
    const end = new Date(prescriptionUntil + 'T00:00:00Z');
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(prescriptionUntil) || !Number.isFinite(end.valueOf()) || end.toISOString().slice(0, 10) !== prescriptionUntil || prescriptionUntil < today) {
      throw bad('提醒截止日期不能早于今天');
    }
  }
  return transitionAppointment(ctx, ['confirmed'], 'completed', '完成问诊', {
    record(a) {
      if (nurseId) {
        const nurse = get("SELECT * FROM app_user WHERE id=? AND role='nurse' AND status='active'", nurseId);
        if (!nurse || !staffCanServeVillage(nurse, a.elder_id)) throw forbidden('只能交给该老人所在村的护理员');
      }
      if (note) run('INSERT INTO consult_followup(appointment_no,note,prescription_ref,prescription_until,instructions,nurse_id,recorded_at) VALUES(?,?,?,?,?,?,?)',
        a.appointment_no, note, prescriptionRef || null, prescriptionUntil || null, instructions || null, nurseId || null, now());
    },
  });
});

R('GET', '/api/v1/consult/appointments/:no/nurses', ['doctor'], (ctx) => {
  const a = get('SELECT * FROM consult_appointment WHERE appointment_no=? AND doctor_id=?', ctx.params.no, ctx.actor.id);
  if (!a) throw notFound('预约不存在');
  const items = all("SELECT * FROM app_user WHERE role='nurse' AND status='active'")
    .filter((nurse) => staffCanServeVillage(nurse, a.elder_id)).map(({ id, name }) => ({ id, name,
      responsible: Boolean(get("SELECT 1 FROM care_team WHERE elder_id=? AND staff_id=? AND service_role='nurse' AND status='active'", a.elder_id,id)) }));
  return { items };
});

R('GET', '/api/v1/medication-reminders', ['elder', 'family', 'nurse'], (ctx) => {
  const actor = ctx.actor;
  const elderId = actor.role === 'elder' ? actor.elder_id : ctx.query.elderId;
  if (actor.role === 'family') assertFamilyConsultAccess(actor, elderId, 'HEALTH_VIEW');
  const base = `SELECT a.appointment_no, a.elder_id, e.name AS elder_name, u.name AS doctor_name, f.prescription_ref,
                       f.instructions, f.reminder_time, f.reminded_day, f.prescription_until
                FROM consult_followup f JOIN consult_appointment a ON a.appointment_no=f.appointment_no
                JOIN elder e ON e.id=a.elder_id
                JOIN app_user u ON u.id=a.doctor_id WHERE f.prescription_ref IS NOT NULL`;
  const rows = actor.role === 'nurse'
    ? all(base + ' AND f.nurse_id=? ORDER BY f.recorded_at DESC', actor.id).filter((row) => staffCanServeVillage(actor, row.elder_id))
    : all(base + ' AND a.elder_id=? AND f.reminder_time IS NOT NULL ORDER BY f.recorded_at DESC', elderId || '');
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format();
  return { items: rows.filter((row) => row.prescription_until >= today) };
});

R('POST', '/api/v1/medication-reminders/:no', ['nurse'], (ctx) => {
  const row = get(`SELECT f.*, a.elder_id FROM consult_followup f JOIN consult_appointment a
                   ON a.appointment_no=f.appointment_no WHERE f.appointment_no=? AND f.nurse_id=? AND f.prescription_ref IS NOT NULL`,
    ctx.params.no, ctx.actor.id);
  if (!row || !staffCanServeVillage(ctx.actor, row.elder_id)) throw forbidden('这条处方提醒未交给当前护理员');
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format();
  if (row.prescription_until < date) throw conflict('处方提醒已到期');
  let time = row.reminder_time;
  if (ctx.body.reminded === true) {
    if (!time) throw bad('请先设置提醒时间');
    if (row.reminded_day === date) return { time, remindedDay: date };
  } else {
    time = String(ctx.body.time || '');
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) throw bad('请填写有效的每日提醒时间');
  }
  const remindedDay = ctx.body.reminded === true ? date : row.reminded_day;
  tx(() => {
    run('UPDATE consult_followup SET reminder_time=?,reminded_day=? WHERE appointment_no=?', time, remindedDay, row.appointment_no);
    run(`INSERT INTO consult_appointment_log(id,appointment_no,from_status,to_status,actor,note,at)
         VALUES(?,?, 'completed','completed',?,?,?)`, nextNo('CAL'), row.appointment_no, ctx.actor.id,
      ctx.body.reminded === true ? '护理员已记录当日提醒' : '护理员设置每日提醒时间', now());
  });
  return { time, remindedDay };
});

R('GET', '/api/v1/elder-avatar', ['elder', 'family'], (ctx) => {
  const elderId = ctx.actor.role === 'elder' ? ctx.actor.elder_id : ctx.query.elderId;
  if (ctx.actor.role === 'family') assertElderScope(ctx.actor, elderId, 'ELDER_PROFILE');
  const row = get('SELECT mime,image FROM elder_avatar WHERE elder_id=?', elderId || '');
  return { avatar: row ? `data:${row.mime};base64,${Buffer.from(row.image).toString('base64')}` : null };
});

R('POST', '/api/v1/elder-avatar', ['elder'], (ctx) => {
  const elderId = ctx.actor.elder_id;
  if (!elderId) throw forbidden('账号未绑定老人档案');
  const { mime, dataBase64 } = ctx.body;
  if (!['image/jpeg','image/png'].includes(mime) || typeof dataBase64 !== 'string' || dataBase64.length > 350000) throw bad('请选择不超过 250KB 的 PNG 或 JPEG 照片');
  const photo = Buffer.from(dataBase64, 'base64');
  const valid = mime === 'image/png' ? photo.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
    : photo[0] === 0xff && photo[1] === 0xd8 && photo[2] === 0xff;
  if (!valid || photo.length > 250 * 1024) throw bad('无法读取该照片');
  run(`INSERT INTO elder_avatar(elder_id,mime,image,updated_at) VALUES(?,?,?,?)
       ON CONFLICT(elder_id) DO UPDATE SET mime=excluded.mime,image=excluded.image,updated_at=excluded.updated_at`, elderId, mime, photo, now());
  return { saved: true };
});
R('POST', '/api/v1/consult/appointments/:no/cancel', ['elder', 'family', 'doctor', 'village'], (ctx) => {
  const a = get('SELECT * FROM consult_appointment WHERE appointment_no = ?', ctx.params.no);
  if (!a) throw notFound('预约不存在');
  const isOwner = ctx.actor.role === 'elder' && a.elder_id === ctx.actor.elder_id;
  const isDoctor = ctx.actor.role === 'doctor' && a.doctor_id === ctx.actor.id;
  const isStaff = ctx.actor.role === 'village' && staffCanServeVillage(ctx.actor, a.elder_id);
  let allowed = isOwner || isDoctor || isStaff;
  if (!allowed && ctx.actor.role === 'family') {
    assertFamilyConsultAccess(ctx.actor, a.elder_id, 'CONSULT_ASSIST');
    allowed = true;
  }
  if (!allowed) throw forbidden('无权取消该预约');
  return transitionAppointment(ctx, ['pending', 'confirmed'], 'cancelled', '取消预约', { release: true });
});

function readFollowup(id) {
  const row = get(`SELECT f.*,a.doctor_id,a.elder_id,e.name AS elder_name,u.name AS doctor_name
    FROM health_followup f JOIN consult_appointment a ON a.appointment_no=f.appointment_no
    JOIN elder e ON e.id=a.elder_id JOIN app_user u ON u.id=a.doctor_id WHERE f.id=?`,id);
  if (!row) throw notFound('未找到随访');
  return row;
}

function assertFollowupAccess(actor,row) {
  if (actor.role === 'elder' && actor.elder_id === row.elder_id) return;
  if (actor.role === 'doctor' && actor.id === row.doctor_id) return;
  if (actor.role === 'family') { assertFamilyConsultAccess(actor,row.elder_id,'HEALTH_VIEW'); return; }
  throw forbidden('不在该随访的服务范围内');
}

R('GET','/api/v1/health/followups',['doctor','elder','family'],({actor,query})=>{
  const column = actor.role === 'doctor' ? 'a.doctor_id' : 'a.elder_id';
  const owner = actor.role === 'doctor' ? actor.id : actor.role === 'elder' ? actor.elder_id : query.elderId;
  if (!owner) throw bad('请选择服务对象');
  if (actor.role === 'family') assertFamilyConsultAccess(actor,owner,'HEALTH_VIEW');
  const items = all(`SELECT f.id,f.due_date AS dueDate,f.state,a.appointment_no AS appointmentNo,e.name AS elderName
    FROM health_followup f JOIN consult_appointment a ON a.appointment_no=f.appointment_no JOIN elder e ON e.id=a.elder_id
    WHERE ${column}=? ORDER BY f.state='completed',f.due_date,f.created_at LIMIT 100`,owner);
  return { items };
});

R('GET','/api/v1/health/followups/:id',['doctor','elder','family'],({actor,params})=>{
  const row = readFollowup(params.id);
  assertFollowupAccess(actor,row);
  return { id:row.id,appointmentNo:row.appointment_no,dueDate:row.due_date,state:row.state,
    purpose:row.purpose,outcome:row.outcome,elderName:row.elder_name,doctorName:row.doctor_name,completedAt:row.completed_at };
});

function notifyHealthHousehold(elderId,template,ref) {
  notifyInApp(elderAccountId(elderId),template,ref);
  for (const { user_id: userId } of all('SELECT DISTINCT user_id FROM contact_relation WHERE elder_id=? AND user_id IS NOT NULL AND verified=1',elderId)) {
    const scopes = grantedScopes(userId,elderId);
    if (scopes.includes('HEALTH_VIEW') && authorizedItem(scopes,'TEL_CONSULT')) notifyInApp(userId,template,ref);
  }
}

R('POST','/api/v1/health/followups',['doctor'],({actor,body})=>{
  const appointment = get("SELECT * FROM consult_appointment WHERE appointment_no=? AND doctor_id=?",
    body.appointmentNo || '',actor.id);
  if (!appointment) throw notFound('未找到本人负责的预约');
  if (appointment.status !== 'completed') throw conflict('请先完成接诊记录');
  const dueDate = String(body.dueDate || '');
  const day = Date.parse(dueDate + 'T00:00:00+08:00');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || !Number.isFinite(day) || day < chinaDayStart() ||
      new Date(day+8*3600_000).toISOString().slice(0,10) !== dueDate || day > chinaDayStart()+365*86400_000) throw bad('请选择有效的随访日期');
  const purpose = String(body.purpose || '').trim();
  if (!purpose || purpose.length > 500) throw bad('请填写 500 字以内的随访安排');
  return tx(()=>{
    const existing = get('SELECT id,state FROM health_followup WHERE appointment_no=? AND due_date=?',appointment.appointment_no,dueDate);
    if (existing) return existing;
    const id = nextNo('HFU');
    run("INSERT INTO health_followup(id,appointment_no,due_date,purpose,state,created_at) VALUES(?,?,?,?,'pending',?)",
      id,appointment.appointment_no,dueDate,purpose,now());
    notifyHealthHousehold(appointment.elder_id,'followup_created',id);
    return { id,state:'pending' };
  });
});

R('POST','/api/v1/health/followups/:id/complete',['doctor'],({actor,params,body})=>{
  const row = readFollowup(params.id);
  assertFollowupAccess(actor,row);
  const outcome = String(body.outcome || '').trim();
  if (!outcome || outcome.length > 1000) throw bad('请记录实际随访情况');
  return tx(()=>{
    if (!run("UPDATE health_followup SET state='completed',outcome=?,completed_at=? WHERE id=? AND state='pending'",outcome,now(),row.id).changes) {
      throw conflict('该随访已记录结果');
    }
    notifyHealthHousehold(row.elder_id,'followup_done',row.id);
    return { id:row.id,state:'completed' };
  });
});

const NURSING_SUBJECTS = ['doctor','nurse','elder','family','village'];
const NURSING_QUERY = `SELECT t.*,p.appointment_no,p.nurse_id,p.suggestion,p.checklist,
  a.elder_id,a.doctor_id,e.name AS elder_name,e.village,d.name AS doctor_name,n.name AS nurse_name
  FROM nursing_task t JOIN nursing_plan p ON p.id=t.plan_id JOIN consult_appointment a ON a.appointment_no=p.appointment_no
  JOIN elder e ON e.id=a.elder_id JOIN app_user d ON d.id=a.doctor_id JOIN app_user n ON n.id=p.nurse_id`;

function nursingAccess(actor,row) {
  if (actor.role==='doctor' && actor.id===row.doctor_id) return true;
  if (actor.role==='nurse' && actor.id===row.nurse_id && staffCanServeVillage(actor,row.elder_id)) return true;
  if (actor.role==='elder' && actor.elder_id===row.elder_id) return true;
  if (actor.role==='family') { assertFamilyConsultAccess(actor,row.elder_id,'HEALTH_VIEW'); return true; }
  if (actor.role==='village' && staffCanServeVillage(actor,row.elder_id)) return false;
  throw forbidden('该照护任务不在您的服务范围内');
}

function nursingTaskSummary(row) {
  return {id:row.id,planId:row.plan_id,appointmentNo:row.appointment_no,elderId:row.elder_id,elderName:row.elder_name,
    nurseName:row.nurse_name,doctorName:row.doctor_name,dueDate:row.due_date,state:row.state,completedAt:row.completed_at};
}

R('GET','/api/v1/care/tasks',NURSING_SUBJECTS,({actor,query})=>{
  const permission = {
    doctor:['a.doctor_id',actor.id], nurse:['p.nurse_id',actor.id], elder:['a.elder_id',actor.elder_id],
    family:['a.elder_id',query.elderId], village:['e.village',actor.village],
  };
  const [column,value] = permission[actor.role];
  if (!value) throw bad('请选择服务对象');
  if (actor.role==='family') assertFamilyConsultAccess(actor,value,'HEALTH_VIEW');
  const rows = all(NURSING_QUERY + ` WHERE ${column}=? ORDER BY t.state='completed',t.due_date,t.id LIMIT 100`,value);
  return {items:rows.filter(row=>actor.role!=='nurse' || row.village===actor.village).map(nursingTaskSummary)};
});

R('GET','/api/v1/care/tasks/:id',NURSING_SUBJECTS,({actor,params})=>{
  const row = get(NURSING_QUERY + ' WHERE t.id=?',params.id);
  if (!row) throw notFound('没有这项照护任务');
  const clinical = nursingAccess(actor,row);
  const events = all(`SELECT l.action,l.note,l.at,u.name AS actor FROM nursing_task_log l
    JOIN app_user u ON u.id=l.actor_id WHERE l.task_id=? ORDER BY l.at,l.id`,row.id)
    .map(e=>clinical?e:{...e,note:null});
  return { ...nursingTaskSummary(row), events, suggestion:clinical?row.suggestion:null,
    checklist:clinical?JSON.parse(row.checklist):[], checked:clinical?JSON.parse(row.checked||'[]'):[], outcome:clinical?row.outcome:null };
});

R('POST','/api/v1/care/plans',['doctor'],({actor,body})=>{
  const a = get("SELECT * FROM consult_appointment WHERE appointment_no=? AND doctor_id=? AND status='completed'",body.appointmentNo||'',actor.id);
  if (!a) throw forbidden('只能为本人完成的接诊登记护理建议');
  const nurse = getUser(body.nurseId || '');
  if (!nurse || nurse.role!=='nurse' || nurse.status!=='active' || !staffCanServeVillage(nurse,a.elder_id) ||
    !get("SELECT 1 FROM care_team WHERE elder_id=? AND staff_id=? AND service_role='nurse' AND status='active'",a.elder_id,nurse.id)) {
    throw forbidden('请先由村委为这位老人配置责任护理员');
  }
  const suggestion = String(body.suggestion||'').trim();
  const checklist = Array.isArray(body.checklist) ? [...new Set(body.checklist.map(v=>String(v).trim()).filter(Boolean))] : [];
  const dates = Array.isArray(body.dates) ? [...new Set(body.dates.map(String))].sort() : [];
  if (!suggestion || suggestion.length>1000 || !checklist.length || checklist.length>12 || checklist.some(x=>x.length>100)) {
    throw bad('请填写护理建议与至少一项执行清单');
  }
  if (!dates.length || dates.length>14 || dates.some(date=>{
    const at = Date.parse(date+'T00:00:00+08:00');
    return !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(at) || at<chinaDayStart() ||
      at>chinaDayStart()+90*86400_000 || new Date(at+8*3600_000).toISOString().slice(0,10)!==date;
  })) throw bad('请选择未来 90 天内的有效服务日期，最多 14 天');
  const hash = createHash('sha256').update(JSON.stringify([a.appointment_no,nurse.id,suggestion,checklist,dates])).digest('hex');
  return tx(()=>{
    const existing = get('SELECT id FROM nursing_plan WHERE request_fingerprint=?',hash);
    if (existing) return { id:existing.id,tasks:all('SELECT id FROM nursing_task WHERE plan_id=? ORDER BY due_date',existing.id).map(t=>t.id) };
    const id = nextNo('NPL');
    run('INSERT INTO nursing_plan(id,appointment_no,nurse_id,suggestion,checklist,created_at,request_fingerprint) VALUES(?,?,?,?,?,?,?)',
      id,a.appointment_no,nurse.id,suggestion,JSON.stringify(checklist),now(),hash);
    const tasks = dates.map(date=>{
      const task = nextNo('NTS');
      run("INSERT INTO nursing_task(id,plan_id,due_date,state,updated_at) VALUES(?,?,?,'offered',?)",task,id,date,now());
      run("INSERT INTO nursing_task_log(id,task_id,actor_id,action,at) VALUES(?,?,?,'assigned',?)",nextNo('NL'),task,actor.id,now());
      notifyInApp(nurse.id,'care_task',task);
      notifyHealthHousehold(a.elder_id,'care_scheduled',task);
      return task;
    });
    return {id,tasks};
  });
});

const NURSING_TRANSITIONS = {
  accept:['nurse','offered','accepted'], start:['nurse','accepted','in_service'],
  report:['nurse','in_service','exception'], resolve:['doctor','exception','in_service'], complete:['nurse','in_service','completed'],
};
R('POST','/api/v1/care/tasks/:id/transition',['doctor','nurse'],({actor,params,body})=>{
  const row = get(NURSING_QUERY + ' WHERE t.id=?',params.id);
  if (!row) throw notFound('没有这项照护任务');
  nursingAccess(actor,row);
  const {action} = body;
  if (!Object.hasOwn(NURSING_TRANSITIONS,action)) throw bad('请选择有效的护理操作');
  const [role,from,to] = NURSING_TRANSITIONS[action];
  if (role!==actor.role) throw forbidden('当前角色不能执行这项操作');
  if (row.state!==from) throw conflict('任务状态已变化，请刷新');
  const note = String(body.note||'').trim();
  if (['report','resolve','complete'].includes(action) && (!note || note.length>1000)) throw bad('请登记实际情况或处理意见');
  let checked = null;
  if (action==='complete') {
    const steps = JSON.parse(row.checklist);
    const values = Array.isArray(body.checked)?body.checked:[];
    if (!steps.every((_,i)=>values.includes(i))) throw bad('请逐项确认服务清单');
    checked = JSON.stringify(steps.map((_,i)=>i));
  }
  return tx(()=>{
    const at = now();
    const update = run(`UPDATE nursing_task SET state=?,updated_at=?,outcome=?,checked=?,completed_at=? WHERE id=? AND state=?`,
      to,at,to==='completed'?note:null,checked,to==='completed'?at:null,row.id,from);
    if (!update.changes) throw conflict('任务已被处理，请刷新');
    run('INSERT INTO nursing_task_log(id,task_id,actor_id,action,note,at) VALUES(?,?,?,?,?,?)',
      nextNo('NL'),row.id,actor.id,action,note||null,at);
    if (action==='report') notifyInApp(row.doctor_id,'care_exception',row.id);
    if (action==='resolve') notifyInApp(row.nurse_id,'care_reviewed',row.id);
    if (action==='complete') notifyHealthHousehold(row.elder_id,'care_done',row.id);
    return { id:row.id,state:to };
  });
});

// ================= R14.4：统一审计流水与导出 =================
function buildAudit(orderNo) {
  const logs = all('SELECT * FROM status_log WHERE order_no = ?', orderNo).map((x) => ({
    at: x.at, source: 'status_log', id: x.id, actor: x.actor_id, role: x.actor_role,
    action: `${x.from_state || '-'}→${x.to_state}`, note: x.reason || null,
  }));
  const assigns = all('SELECT * FROM assignment_log WHERE order_no = ?', orderNo).map((x) => ({
    at: x.at, source: 'assignment_log', id: x.id, actor: x.actor, role: null,
    action: '分派/' + x.action, note: x.reason || null,
  }));
  const evs = all('SELECT * FROM evidence WHERE order_no = ?', orderNo).map((x) => ({
    at: x.uploaded_at, source: 'evidence', id: x.id, actor: x.uploader, role: null,
    action: (x.material || x.type) + (x.verified ? '（已核验）' : '（待核验）'),
    note: x.sha256 ? 'sha256:' + x.sha256.slice(0, 12) : null,
  }));
  const rcs = all('SELECT * FROM official_receipt WHERE order_no = ?', orderNo).map((x) => ({
    at: x.uploaded_at, source: 'official_receipt', id: x.id, actor: x.uploaded_by, role: null,
    action: '回执登记 ' + x.result, note: x.biz_no + (x.verified ? '（人工已核验）' : '（待核验）'),
  }));
  const events = [].concat(logs, assigns, evs, rcs)
    .sort((a, b) => (a.at - b.at) || String(a.id).localeCompare(String(b.id)));
  return events;
}

// 冻结/解冻（争议材料）
R('POST', '/api/v1/evidence/:id/hold', ['village', 'town'], (ctx) => {
  const e = get('SELECT * FROM evidence WHERE id = ?', ctx.params.id);
  if (!e) throw notFound('材料不存在');
  const reason = String(ctx.body.reason || '').trim();
  if (!reason) throw bad('冻结必须填写原因');
  run('UPDATE evidence SET legal_hold = 1 WHERE id = ?', e.id);
  run(`INSERT INTO evidence_access_log(id,evidence_id,order_no,actor,action,at) VALUES(?,?,?,?,?,?)`,
    nextNo('EA'), e.id, e.order_no, ctx.actor.id, 'hold:' + reason.slice(0, 40), now());
  return { evidenceId: e.id, legalHold: true };
});

R('POST', '/api/v1/evidence/:id/release', ['village', 'town'], (ctx) => {
  const e = get('SELECT * FROM evidence WHERE id = ?', ctx.params.id);
  if (!e) throw notFound('材料不存在');
  run('UPDATE evidence SET legal_hold = 0 WHERE id = ?', e.id);
  run(`INSERT INTO evidence_access_log(id,evidence_id,order_no,actor,action,at) VALUES(?,?,?,?,?,?)`,
    nextNo('EA'), e.id, e.order_no, ctx.actor.id, 'release', now());
  return { evidenceId: e.id, legalHold: false };
});

// 密钥轮换：把存量文件的数据密钥重新包装为当前主密钥
R('POST', '/api/v1/admin/rewrap', ['village', 'town'], (ctx) => {
  const rows = all('SELECT id, enc_iv, enc_tag, key_wrapped, key_iv, key_tag, key_version FROM evidence WHERE key_wrapped IS NOT NULL');
  let done = 0; const failed = [];
  for (const r of rows) {
    try {
      const wrapped = FILE_CRYPTO.rewrap({
        alg: 'aes-256-gcm', iv: r.enc_iv, tag: r.enc_tag,
        keyWrapped: r.key_wrapped, keyIv: r.key_iv, keyTag: r.key_tag,
      });
      run('UPDATE evidence SET key_wrapped=?, key_iv=?, key_tag=?, key_version=? WHERE id=?',
        wrapped.keyWrapped, wrapped.keyIv, wrapped.keyTag, wrapped.keyVersion, r.id);
      done++;
    } catch (e) { failed.push({ id: r.id, reason: e.message }); }
  }
  run(`INSERT INTO evidence_access_log(id,evidence_id,order_no,actor,action,at) VALUES(?,?,?,?,?,?)`,
    nextNo('EA'), 'rewrap', null, ctx.actor.id, `rewrap:${done}`, now());
  return { total: rows.length, rewrapped: done, failed };
});

// 保留期扫描（默认 dry-run，生产不删除）
R('GET', '/api/v1/retention/scan', ['village', 'town'], (ctx) => {
  const days = Number(process.env.XQB_RETENTION_DAYS || 30);
  const autoDelete = process.env.XQB_RETENTION_AUTO_DELETE === '1';
  const cutoff = now() - days * 86400000;
  const rows = all(`SELECT e.id, e.order_no, e.material, e.uploaded_at, e.legal_hold
                      FROM evidence e WHERE e.uploaded_at < ?`, cutoff);
  const held = rows.filter((r) => r.legal_hold);
  const deletable = rows.filter((r) => !r.legal_hold);
  const heldTotal = get('SELECT COUNT(*) AS n FROM evidence WHERE legal_hold = 1').n;
  return {
    policyDays: days,
    heldTotal,
    autoDelete,
    candidates: rows.length,
    held: held.length,
    deletable: deletable.length,
    deleted: 0,
    note: autoDelete ? '已开启自动删除（需主管部门书面口径）' : '生产默认：只扫描不删除',
  };
});

R('GET', '/api/v1/orders/:no/audit', ['elder', 'family', 'village', 'agent', 'town'], (ctx) => {
  const o = getOrder(ctx.params.no);
  if (!o) throw notFound('工单不存在');
  assertOrderDetailAccess(ctx.actor, o);

  const events = buildAudit(o.no);
  const receiptVerified = !!get("SELECT 1 AS x FROM official_receipt WHERE order_no = ? AND verified = 1", o.no);
  const closeLogged = !!get("SELECT 1 AS x FROM status_log WHERE order_no = ? AND to_state = 'done'", o.no);
  const inconsistent = (receiptVerified && !closeLogged) ? ['回执已核验但缺少办结状态记录'] : [];

  // 老人/家属只给简化流水，不暴露内部审计细节
  const simplified = ['elder', 'family'].includes(ctx.actor.role);
  return {
    orderNo: o.no,
    platformState: o.platform_state,
    resultSource: o.result_source,
    businessConclusion: o.business_conclusion,
    inconsistent,
    canExport: ['village', 'town'].includes(ctx.actor.role),
    events: simplified
      ? events.filter((e) => e.source === 'status_log').map((e) => ({ at: e.at, action: e.action, note: e.note }))
      : events,
    note: '流水来自各业务表汇总，非不可篡改存证',
  };
});

R('GET', '/api/v1/orders/:no/audit.csv', ['village', 'town'], (ctx) => {
  const o = getOrder(ctx.params.no);
  if (!o) throw notFound('工单不存在');
  assertOrderAccess(ctx.actor, o);

  const events = buildAudit(o.no);
  const esc = (v) => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@]/.test(s)) s = "'" + s;          // 防 CSV 公式注入
    if (/[",\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  };
  const rows = [['工单号', o.no, '', '', '', ''], ['时间', '来源表', '记录ID', '操作人', '动作', '说明']]
    .concat(events.map((e) => [new Date(e.at).toISOString(), e.source, e.id, e.actor || '', e.action, e.note || '']));
  const csv = '\uFEFF' + rows.map((r) => r.map(esc).join(',')).join('\r\n');

  // 导出留痕
  run(`INSERT INTO notification_delivery(id,channel,target,template,ref_no,status,result,created_at)
       VALUES(?,?,?,?,?,?,?,?)`,
    nextNo('NTF'), 'inapp', ctx.actor.id, 'audit_export', o.no, 'delivered', 'exported by ' + ctx.actor.id, now());

  return { __fileInline: csv, filename: `audit-${o.no}.csv`, mime: 'text/csv; charset=utf-8' };
});

R('GET', '/api/v1/orders/:no/receipts', ['elder', 'family', 'village', 'agent', 'town'], (ctx) => {
  const o = getOrder(ctx.params.no);
  if (!o) throw notFound('工单不存在');
  assertOrderDetailAccess(ctx.actor, o);
  const rows = all('SELECT * FROM official_receipt WHERE order_no = ? ORDER BY uploaded_at', o.no);
  return {
    items: rows.map((r) => ({
      id: r.id, source: r.source, bizNo: r.biz_no, result: r.result,
      evidenceId: r.evidence_id,
      verified: !!r.verified, verifiedBy: r.verified_by, verifiedAt: r.verified_at,
      uploadedAt: r.uploaded_at,
    })),
    note: '回执由人工登记，仅代表系统收到文件；正式接入需官方接口或可验证凭据',
  };
});

const UPLOAD_HITS = new Map();     // user -> [ts]
const UPLOAD_INFLIGHT = new Map(); // user -> count
const UPLOAD_LIMIT = Number(process.env.XQB_UPLOAD_LIMIT || 10);      // 每分钟
const UPLOAD_CONCURRENCY = Number(process.env.XQB_UPLOAD_CONCURRENCY || 3);
const QUARANTINE = require('path').join(__dirname, 'data', 'quarantine');

function uploadRateGuard(uid) {
  const nowTs = now();
  const arr = (UPLOAD_HITS.get(uid) || []).filter((x) => nowTs - x < 60000);
  if (arr.length >= UPLOAD_LIMIT) throw new ApiError(429, '上传过于频繁，请稍后再试');
  arr.push(nowTs); UPLOAD_HITS.set(uid, arr);
  const inflight = UPLOAD_INFLIGHT.get(uid) || 0;
  if (inflight >= UPLOAD_CONCURRENCY) throw new ApiError(429, '同时上传的文件过多，请等待完成');
  UPLOAD_INFLIGHT.set(uid, inflight + 1);
}

R('POST', '/api/v1/evidence/upload', ['elder', 'family', 'village', 'agent', 'town'], (ctx) => {
  const { orderNo, material, mime, dataBase64, type, requestItemId } = ctx.body;
  if (typeof orderNo !== 'string' || !orderNo || (requestItemId != null && typeof requestItemId !== 'string') ||
      (!requestItemId && (typeof material !== 'string' || !material.trim()))) throw bad('缺少工单或材料名称');
  const order = getOrder(orderNo);
  if (!order) throw notFound('工单不存在');
  assertOrderMaterialAccess(ctx.actor, order);
  assertNoPendingHandoff(order);
  if (['done', 'terminated'].includes(order.platform_state)) throw conflict('工单已结束');
  const request = requestItemId && get(
    'SELECT * FROM order_material_request WHERE id=? AND order_no=? AND resolved_at IS NULL',
    requestItemId, orderNo
  );
  if (requestItemId && (!request || order.platform_state !== 'need_materials')) {
    throw conflict('此补件要求已失效或不属于当前工单');
  }
  if (request && type && type !== 'material') throw bad('缺件附件的类型必须是材料');
  if (!request && type !== 'receipt' && get(
    'SELECT 1 FROM order_material_request WHERE order_no=? AND resolved_at IS NULL LIMIT 1', orderNo
  )) throw bad('请选择本次补件清单中的一项');

  uploadRateGuard(ctx.actor.id);
  try {
    return doUpload(ctx, { orderNo, material: request ? request.name : material.trim(), mime, dataBase64, type, request });
  } finally {
    UPLOAD_INFLIGHT.set(ctx.actor.id, Math.max(0, (UPLOAD_INFLIGHT.get(ctx.actor.id) || 1) - 1));
  }
});

function doUpload(ctx, { orderNo, material, mime, dataBase64, type, request }) {
  if (!mime || !ALLOW_MIME[mime]) throw bad('只允许 jpg/png/webp/pdf');
  if (!dataBase64) throw bad('缺少文件内容');

  let buf;
  try { buf = Buffer.from(String(dataBase64), 'base64'); } catch { throw bad('文件内容格式不正确'); }
  if (!buf.length) throw bad('文件为空');
  if (buf.length > MAX_BYTES) throw bad('单个文件不能超过 5MB');

  // 魔数与声明类型必须一致：只验证格式，不代表文件来自官方
  const magicOk = {
    'image/png': buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    'image/jpeg': buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
    'image/webp': buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP',
    'application/pdf': buf.slice(0, 5).toString('ascii') === '%PDF-',
  }[mime];
  if (!magicOk) {
    try {
      const fs0 = require('fs');
      if (!fs0.existsSync(QUARANTINE)) fs0.mkdirSync(QUARANTINE, { recursive: true });
      const qname = 'q-' + Date.now() + '-' + require('crypto').randomBytes(6).toString('hex') + '.bin';
      fs0.writeFileSync(require('path').join(QUARANTINE, qname), buf);
      run(`INSERT INTO evidence_access_log(id,evidence_id,order_no,actor,action,at) VALUES(?,?,?,?,?,?)`,
        nextNo('EA'), 'quarantine:' + qname, orderNo, ctx.actor.id, 'quarantined', now());
    } catch (e) { /* 隔离失败不改变拒绝结论 */ }
    throw bad('文件内容与声明的类型不一致（格式校验未通过），已隔离');
  }

  // 隐私：去除 EXIF（GPS/设备型号等），再做指纹与加密
  buf = FILE_CRYPTO.stripExif(buf, mime);
  if (!buf.length) throw bad('文件处理失败');

  ensureUploadDir();
  const crypto = require('crypto');
  const sha = crypto.createHash('sha256').update(buf).digest('hex');   // 明文指纹，用于完整性核对

  const dupEv = request
    ? get(`SELECT e.* FROM evidence e JOIN order_material_evidence link ON link.evidence_id=e.id
      WHERE e.order_no=? AND link.request_item_id=? AND e.sha256=?`, orderNo, request.id, sha)
    : get('SELECT * FROM evidence WHERE order_no=? AND material=? AND type=? AND sha256=?', orderNo, material, type || 'material', sha);
  if (dupEv) {
    return { evidenceId: dupEv.id, material, requestItemId: request?.id || null, duplicated: true, verified: !!dupEv.verified,
      note: '相同文件已存在，未重复新增' };
  }
  const name = `${sha.slice(0, 12)}-${crypto.randomBytes(8).toString('hex')}${ALLOW_MIME[mime]}.enc`;
  const { cipher, meta } = FILE_CRYPTO.encryptFile(buf);
  const storage = require('fs');
  const file = require('path').join(UPLOAD_DIR, name);
  storage.writeFileSync(file, cipher, { flag: 'wx' });

  const id = nextNo('EV');
  try {
    tx(() => {
      run(`INSERT INTO evidence(id,order_no,type,file_ref,uploader,uploaded_at,watermark,verified,material,
            file_path,mime,bytes,sha256,enc_alg,enc_iv,enc_tag,key_wrapped,key_iv,key_tag,key_version)
           VALUES(?,?,?,?,?,?,?,0,?,?,?,?,?,?,?,?,?,?,?,?)`,
        id, orderNo, type || 'material', name, ctx.actor.id, now(), null, material,
        name, mime, buf.length, sha,
        meta.alg, meta.iv, meta.tag, meta.keyWrapped, meta.keyIv, meta.keyTag, meta.keyVersion);
      if (request) run('INSERT INTO order_material_evidence(request_item_id,evidence_id) VALUES(?,?)', request.id, id);
      logEvent(orderNo, 'material_added', ctx.actor.id, { evidenceId: id, material, requestItemId: request?.id || null });
    });
  } catch (e) {
    storage.rmSync(file, { force: true });
    throw e;
  }

  return { evidenceId: id, material, requestItemId: request?.id || null, bytes: buf.length, mime, sha256: sha.slice(0, 16), verified: false };
}

/** 下载：必须通过工单对象级权限校验，不提供公开静态目录 */
R('GET', '/api/v1/evidence/:id/file', ['elder', 'family', 'village', 'agent', 'doctor', 'nurse', 'town'], (ctx) => {
  const e = get('SELECT * FROM evidence WHERE id = ?', ctx.params.id);
  if (!e) throw notFound('材料不存在');
  if (!e.file_path) throw notFound('该记录没有附件');
  const order = getOrder(e.order_no);
  if (!order) throw notFound('工单不存在');
  try {
    assertOrderDetailAccess(ctx.actor, order);
  } catch (err) {
    run(`INSERT INTO evidence_access_log(id,evidence_id,order_no,actor,action,at) VALUES(?,?,?,?,?,?)`,
      nextNo('EA'), e.id, e.order_no, ctx.actor.id, 'denied', now());
    throw err;
  }

  const full = require('path').join(UPLOAD_DIR, e.file_path);
  const fs = require('fs');
  if (!fs.existsSync(full)) {
    run(`INSERT INTO evidence_access_log(id,evidence_id,order_no,actor,action,at) VALUES(?,?,?,?,?,?)`,
      nextNo('EA'), e.id, e.order_no, ctx.actor.id, 'missing', now());
    throw notFound('文件已不存在');
  }
  // 解密后下发；解密与下载都留痕
  let plain;
  try {
    plain = FILE_CRYPTO.decryptFile(fs.readFileSync(full), {
      alg: e.enc_alg, iv: e.enc_iv, tag: e.enc_tag,
      keyWrapped: e.key_wrapped, keyIv: e.key_iv, keyTag: e.key_tag,
    });
  } catch (err) {
    run(`INSERT INTO evidence_access_log(id,evidence_id,order_no,actor,action,at) VALUES(?,?,?,?,?,?)`,
      nextNo('EA'), e.id, e.order_no, ctx.actor.id, 'decrypt_failed', now());
    throw conflict('文件解密失败，请重新上传或联系管理员');
  }
  // 完整性：解密后重新计算指纹，与入库明文指纹比对（篡改可发现）
  const sha = require('crypto').createHash('sha256').update(plain).digest('hex');
  if (e.sha256 && sha !== e.sha256) {
    run(`INSERT INTO evidence_access_log(id,evidence_id,order_no,actor,action,at) VALUES(?,?,?,?,?,?)`,
      nextNo('EA'), e.id, e.order_no, ctx.actor.id, 'tamper_detected', now());
    throw conflict('文件完整性校验失败（可能被篡改），已阻止下载');
  }

  run(`INSERT INTO evidence_access_log(id,evidence_id,order_no,actor,action,at) VALUES(?,?,?,?,?,?)`,
    nextNo('EA'), e.id, e.order_no, ctx.actor.id, 'view', now());
  return { __fileInline: plain, mime: e.mime, filename: e.file_path.replace(/\.enc$/, '') };
});

R('POST', '/api/v1/evidence', ['village', 'agent', 'family'], (ctx) => {
  const { orderNo, type, fileRef, watermark, mime, size, material } = ctx.body;
  if (!orderNo || !fileRef) throw bad('缺少工单号或文件');
  const ALLOW = ['material', 'receipt', 'service_photo', 'signature', 'payment', 'other'];
  if (type && !ALLOW.includes(type)) throw bad('证据类型不合法');
  const MIME = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
  if (mime && !MIME.includes(mime)) throw bad('只允许 jpg/png/webp/pdf');
  if (size != null && Number(size) > 5 * 1024 * 1024) throw bad('单个文件不能超过 5MB');
  const order = getOrder(orderNo);
  if (!order) throw notFound('工单不存在');
  assertOrderMaterialAccess(ctx.actor, order);
  assertNoPendingHandoff(order);
  if (ctx.actor.role === 'family' && type && type !== 'material') throw forbidden('家属只能补充办理材料');
  if (['done', 'terminated'].includes(order.platform_state)) throw conflict('该工单已结束');
  const id = nextNo('EV');
  run('INSERT INTO evidence(id,order_no,type,file_ref,uploader,uploaded_at,watermark,verified,material) VALUES(?,?,?,?,?,?,?,0,?)',
    id, orderNo, type || 'material', fileRef, ctx.actor.id, now(), watermark || null, material || null);
  logEvent(orderNo, 'material_added', ctx.actor.id, { evidenceId: id, type: type || 'material' });
  return { evidenceId: id, verified: false };
});

R('GET', '/api/v1/evidence/:id', ['village', 'agent', 'family', 'elder'], (ctx) => {
  const e = get('SELECT * FROM evidence WHERE id = ?', ctx.params.id);
  if (!e) throw notFound('证据不存在');
  const o = getOrder(e.order_no);
  if (!o) throw notFound('工单不存在');
  assertOrderDetailAccess(ctx.actor, o);
  if (ctx.actor.role === 'family' || ctx.actor.role === 'elder') {
    audit(ctx.actor, o.elder_id, 'evidence', '查看证据 ' + e.id);
  }
  return { id: e.id, orderNo: e.order_no, type: e.type, verified: !!e.verified, at: e.uploaded_at, watermark: e.watermark };
});

R('POST', '/api/v1/evidence/:id/verify', ['village', 'agent', 'town'], (ctx) => {
  const e = get('SELECT * FROM evidence WHERE id = ?', ctx.params.id);
  if (!e) throw notFound('证据不存在');
  const o = getOrder(e.order_no);
  if (!o) throw notFound('工单不存在');
  assertOrderWorker(ctx.actor, o);
  assertNoPendingHandoff(o);
  if (['done', 'terminated'].includes(o.platform_state)) throw conflict('工单已结束');
  if (e.verified) return { verified: true };
  tx(() => {
    run('UPDATE evidence SET verified=1, verifier=?, verified_at=? WHERE id=?', ctx.actor.id, now(), e.id);
    logEvent(e.order_no, 'sign', ctx.actor.id, { action: 'verify_evidence', evidenceId: e.id });
  });
  return { verified: true };
});

R('POST', '/api/v1/orders/:no/complete', ['village', 'agent', 'town'], (ctx) => {
  const o = getOrder(ctx.params.no);
  if (!o) throw notFound('工单不存在');
  assertOrderWorker(ctx.actor, o);
  assertNoPendingHandoff(o);
  if (['done', 'terminated'].includes(o.platform_state)) throw conflict('工单已结束');
  if (o.platform_state === 'need_materials' || requestedMaterials(o.no).length) throw conflict('请先完成补件核验');
  const { businessConclusion, evidenceId, closedScope, closeReasonCode } = ctx.body;

  const dbConclusion = businessConclusion || 'na';

  // 来源由服务端推导：只有存在 official 回调记录的工单才可记为 official
  const officialReceipt = get("SELECT * FROM official_receipt WHERE order_no = ? AND verified = 1 ORDER BY verified_at DESC LIMIT 1", o.no);
  const hasOfficial = !!officialReceipt;
  let dbSource = 'manual';
  if (ctx.body.resultSource === 'official') {
    if (!hasOfficial) throw forbidden('没有经核验的官方回执，不能记为官方办结');
    if (!['village', 'town'].includes(ctx.actor.role)) throw forbidden('仅村委或签收后的镇级经办人可登记官方结果');
    if (!['success', 'failed'].includes(officialReceipt.result) || officialReceipt.result !== dbConclusion) {
      throw bad('需按经核验的回执结论登记结果');
    }
    if (latestHandoff(o.no)?.status === 'accepted' && officialReceipt.evidence_id !== evidenceId) {
      throw bad('请关联经核验的回执文件');
    }
    dbSource = 'official';
  } else if (ctx.body.resultSource === 'mock') {
    throw bad('模拟结果不能作为业务办结');
  }

  // 任何办结都需要一条已核验证据（数据库 CHECK 同样要求）
  const ev = evidenceId ? get('SELECT * FROM evidence WHERE id = ? AND order_no = ?', evidenceId, o.no) : null;
  if (!ev) throw bad('办结必须关联证据');
  if (!ev.verified) throw bad('证据尚未核验，不能办结');
  if (dbConclusion === 'success' && dbSource === 'mock') throw bad('模拟结果不能作为业务已办结');
  if (dbConclusion === 'success' && dbSource === 'manual' && !ev.verified) throw bad('人工登记需已核验凭据');
  if (!['na', 'success'].includes(dbConclusion) && !(dbSource === 'official' && dbConclusion === 'failed')) {
    throw bad('该业务结论不能作为办结依据');
  }
  const next = dbConclusion === 'failed' ? 'terminated' : 'done';
  const needLedger = closedScope || closeReasonCode;

  tx(() => {
    // 并发/重复办结守卫：只改 updated_at，真正状态变更交给下面一次写入
    const claimed = run(`UPDATE service_order SET updated_at=?
                           WHERE no=? AND platform_state NOT IN ('done','terminated')`, now(), o.no);
    if (!claimed.changes) throw conflict('该工单已办结，重复请求被拒绝');
    touchOrder(o.no, {
      platform_state: next,
      business_conclusion: dbConclusion,
      result_source: dbSource,
      evidence_verified: 1,
      ledger_conclusion: needLedger ? 'closed' : 'assisted',
      closed_scope: closedScope || null,
      close_reason_code: closeReasonCode || null,
      ...(next === 'terminated' ? { terminate_reason: 'official_result_failed' } : {}),
      closed_at: now(),
    });
    logStatus(o.no, o.platform_state, next, ctx.actor.id, ctx.actor.role, `经办结果（${dbConclusion}/${dbSource}）`);
    logEvent(o.no, 'sign', ctx.actor.id, { action: 'close_order', conclusion: dbConclusion, evidenceId });
    notifyOrderHousehold(o, 'order_done');
  });
  return { platformState: next, businessConclusion: dbConclusion, resultSource: dbSource, demo: dbSource === 'mock' };
});

R('POST', '/api/v1/orders/:no/confirm-result', ['elder', 'family'], (ctx) => {
  const o = getOrder(ctx.params.no);
  if (!o) throw notFound('工单不存在');
  assertOrderAccess(ctx.actor, o);
  if (ctx.actor.role === 'family') assertElderScope(ctx.actor, o.elder_id, 'ORDER_CONFIRM');
  if (o.platform_state !== 'done' && !(o.platform_state === 'terminated' && o.result_source === 'official')) {
    throw conflict('该工单尚无可确认的结果');
  }
  return tx(() => {
    const current = orderFlow(o).confirmation;
    if (current) return { confirmation: current };
    logEvent(o.no, 'elder_confirm', ctx.actor.id, { action: 'confirm_result', actorRole: ctx.actor.role });
    run('UPDATE service_order SET updated_at=? WHERE no=?', now(), o.no);
    return { confirmation: orderFlow(o).confirmation };
  });
});

R('POST', '/api/v1/orders/:no/terminate', ['village'], (ctx) => {
  const o = getOrder(ctx.params.no);
  if (!o) throw notFound('工单不存在');
  assertOrderWorker(ctx.actor, o);
  assertNoPendingHandoff(o);
  if (['done', 'terminated'].includes(o.platform_state)) throw conflict('工单已结束');
  if (!ctx.body.reasonCode) throw bad('终止必须填写原因码');
  tx(() => {
    touchOrder(o.no, { platform_state: 'terminated', terminate_reason: ctx.body.reasonCode, closed_at: now() });
    logStatus(o.no, o.platform_state, 'terminated', ctx.actor.id, ctx.actor.role, ctx.body.reasonCode);
    logEvent(o.no, 'reject', ctx.actor.id, { reason: ctx.body.reasonCode });
  });
  return { platformState: 'terminated' };
});

// ---------------- 医保台账 ----------------
function assertHouseholdAccess(actor, household) {
  if (actor.role === 'town') {
    if (get('SELECT 1 FROM town_village_scope WHERE org=? AND village=?', actor.org || '', household.village)) return;
  } else if (actor.village === household.village) return;
  throw forbidden('此户医保记录不在你的辖区内');
}

R('GET', '/api/v1/insurance/households', ['village', 'agent', 'town'], (ctx) => {
  const year = Number(ctx.query.year) || 2027;
  const items = ctx.actor.role === 'town'
    ? all(`SELECT h.* FROM insurance_household h JOIN town_village_scope s ON s.village=h.village
            WHERE s.org=? AND h.year=? ORDER BY h.household_no`, ctx.actor.org || '', year)
    : all('SELECT * FROM insurance_household WHERE year=? AND village=? ORDER BY household_no', year, ctx.actor.village || '');
  return { items };
});

R('POST', '/api/v1/insurance/households/import', ['village'], (ctx) => {
  const { year = 2027, sourceOrg, authorizationRef, count } = ctx.body;
  if (!sourceOrg) throw bad('缺少名单来源');
  return {
    imported: count || 0, resultSource: 'mock', demo: true,
    note: `名单已导入（演示）· 来源：${sourceOrg} · 授权依据：${authorizationRef || '未填写'}`,
    year,
  };
});

R('GET', '/api/v1/insurance/households/:id/summary', ['village', 'agent', 'town'], (ctx) => {
  const h = get('SELECT * FROM insurance_household WHERE id = ?', ctx.params.id);
  if (!h) throw notFound('户不存在');
  assertHouseholdAccess(ctx.actor, h);
  const rows = all('SELECT * FROM insurance_person_record WHERE household_id = ?', h.id);
  const OPEN_CODES = ['unreachable', 'pending_payment'];
  const cnt = (codes) => rows.filter((r) => codes.includes(r.conclusion_code)).length;
  const openCnt = rows.filter((r) => !r.conclusion_code || OPEN_CODES.includes(r.conclusion_code)).length;
  const verified = rows.length - openCnt;
  const paid = cnt(['resident_paid']);
  const noNeed = cnt(['employee_insured', 'out_migrated', 'deceased']);
  return {
    household: { id: h.id, no: h.household_no, year: h.year, memberTotal: rows.length },
    counts: { verified, paid, noNeed, open: openCnt },
    sumOk: rows.length === verified + openCnt,
    records: rows.map((r) => ({ id: r.id, name: r.person_name, type: r.insure_type, conclusion: r.conclusion_code, closedScope: r.closed_scope })),
  };
});

R('POST', '/api/v1/insurance/records/:id/verify', ['village', 'agent'], (ctx) => {
  const r = get('SELECT * FROM insurance_person_record WHERE id = ?', ctx.params.id);
  if (!r) throw notFound('记录不存在');
  assertHouseholdAccess(ctx.actor, get('SELECT village FROM insurance_household WHERE id=?', r.household_id));
  const { insureType, verifyMethod, conclusionCode, closedScope, evidenceId, note } = ctx.body;
  const allowed = ['resident_paid', 'resident_subsidized', 'employee_insured', 'out_migrated', 'deceased', 'refused', 'unreachable', 'pending_payment'];
  if (!allowed.includes(conclusionCode)) throw bad('结论码不合法');
  if (['resident_paid', 'resident_subsidized', 'deceased'].includes(conclusionCode) && !evidenceId) {
    throw bad('该结论需要上传凭据');
  }
  tx(() => {
    run(`UPDATE insurance_person_record SET insure_type=?, verify_method=?, conclusion_code=?, closed_scope=?, handled_by=?, handled_at=?, evidence_id=?, note=?, updated_at=? WHERE id=?`,
      insureType || 'unknown', verifyMethod || 'door', conclusionCode,
      closedScope || 'this_round', ctx.actor.id, now(), evidenceId || null, note || null, now(), r.id);
    const rows = all('SELECT * FROM insurance_person_record WHERE household_id = ?', r.household_id);
    const OPEN = ['unreachable', 'pending_payment'];
    const verified = rows.filter((x) => x.conclusion_code && !OPEN.includes(x.conclusion_code)).length;
    run('UPDATE insurance_household SET verified_cnt=?, paid_cnt=?, no_need_cnt=?, open_cnt=?, updated_at=? WHERE id=?',
      verified,
      rows.filter((x) => x.conclusion_code === 'resident_paid').length,
      rows.filter((x) => ['employee_insured', 'out_migrated', 'deceased'].includes(x.conclusion_code)).length,
      rows.filter((x) => !x.conclusion_code || OPEN.includes(x.conclusion_code)).length,
      now(), r.household_id);
  });
  return {
    conclusionCode,
    ledgerConclusion: 'closed',
    businessConclusion: conclusionCode === 'employee_insured' ? 'na' : 'pending',
    resultSource: 'manual',
    demo: false,
    note: conclusionCode === 'employee_insured' ? '已参加职工医保，无需重复参保（不写缴费成功）' : null,
  };
});

R('POST', '/api/v1/insurance/records/:id/close', ['village'], (ctx) => {
  const r = get('SELECT * FROM insurance_person_record WHERE id = ?', ctx.params.id);
  if (!r) throw notFound('记录不存在');
  assertHouseholdAccess(ctx.actor, get('SELECT village FROM insurance_household WHERE id=?', r.household_id));
  if (r.conclusion_code === 'unreachable') throw bad('无法联系的记录不允许销号，应保持待跟进');
  if (!ctx.body.closeReasonCode || !ctx.body.evidenceId) throw bad('销号需要原因码与证据');
  tx(() => {
    run('UPDATE insurance_person_record SET closed_scope=?, note=?, updated_at=? WHERE id=?',
      ctx.body.closedScope || 'this_round', ctx.body.note || null, now(), r.id);
  });
  return { closed: true, closedScope: ctx.body.closedScope || 'this_round' };
});

// ---------------- 代买代送 ----------------
/** 代买订单 → 关联服务工单 → 对象级授权（老人本人/家属授权/工作人员业务关系） */
function assertPurchaseAccess(actor, purchase) {
  const order = getOrder(purchase.order_no);
  if (!order) throw notFound('关联工单不存在');
  assertOrderAccess(actor, order);
  return order;
}

/** 按关联工单过滤当前用户可见的代买单 */
function visiblePurchases(actor) {
  const rows = all('SELECT * FROM purchase_order ORDER BY created_at DESC LIMIT 200');
  return rows.filter((p) => {
    const order = getOrder(p.order_no);
    if (!order) return false;
    try { assertOrderAccess(actor, order); return true; } catch { return false; }
  });
}

R('POST', '/api/v1/purchase/orders', ['elder', 'family', 'village', 'agent'], (ctx) => {
  const { orderNo } = ctx.body;
  const o = getOrder(orderNo);
  if (!o) throw notFound('关联工单不存在');
  assertOrderAccess(ctx.actor, o);
  if (!/代买|代送/.test(o.item_name || '')) throw bad('关联工单不是代买代送事项');
  if (['done','terminated'].includes(o.platform_state)) throw conflict('已结束的服务工单不可建代买单');
  const existing = get('SELECT id FROM purchase_order WHERE order_no=? ORDER BY created_at DESC LIMIT 1', orderNo);
  if (existing) throw conflict('该工单已有代买订单，请先查询并恢复');
  const id = nextNo('PO');
  run('INSERT INTO purchase_order(id,order_no,status,created_at) VALUES(?,?,?,?)', id, orderNo, 'quoting', now());
  return { purchaseId: id, status: 'quoting' };
});

const mapPurchase = (p) => {
  const items = all('SELECT * FROM purchase_order_item WHERE purchase_id = ?', p.id);
  const pays = all('SELECT * FROM purchase_payment WHERE purchase_id = ? ORDER BY at', p.id);
  const paid = pays.filter((x) => x.kind === 'pay' || x.kind === 'supplement').reduce((s, x) => s + x.amount, 0);
  const refunded = pays.filter((x) => x.kind === 'refund').reduce((s, x) => s + x.amount, 0);
  return {
    id: p.id,
    orderNo: p.order_no,
    status: p.status,
    quoteAmount: p.quote_amount || 0,
    paidAmount: paid,
    refundedAmount: refunded,
    diff: paid - refunded - (p.quote_amount || 0),
    confirmedAt: p.confirmed_at,
    items: items.map((i) => ({ name: i.name, qty: i.qty, unit: i.unit, unitPrice: i.unit_price, amount: i.amount, needPrescription: !!i.need_prescription })),
    payments: pays.map((x) => ({ kind: x.kind, amount: x.amount, method: x.method, at: x.at })),
  };
};

R('GET', '/api/v1/purchase/orders', ['village', 'agent', 'elder', 'family'], (ctx) => {
  const rows = ctx.query.orderNo
    ? all('SELECT * FROM purchase_order WHERE order_no = ? ORDER BY created_at DESC', ctx.query.orderNo)
    : visiblePurchases(ctx.actor);
  return { items: rows.map(mapPurchase) };
});

R('GET', '/api/v1/purchase/orders/:id', ['village', 'agent', 'elder', 'family'], (ctx) => {
  if (!ctx.params.id) throw bad('缺少代买单 ID');
  const p = get('SELECT * FROM purchase_order WHERE id = ?', ctx.params.id);
  if (!p) throw notFound('代买单不存在');
  assertPurchaseAccess(ctx.actor, p);
  assertPurchaseAccess(ctx.actor, p);
  return mapPurchase(p);
});

R('POST', '/api/v1/purchase/orders/:id/items', ['elder', 'family', 'agent'], (ctx) => {
  const p = get('SELECT * FROM purchase_order WHERE id = ?', ctx.params.id);
  if (!p) throw notFound('代买单不存在');
  assertPurchaseAccess(ctx.actor, p);
  if (p.status !== 'quoting') throw conflict('报价后不能改商品');
  const { name, qty, unit, unitPrice, needPrescription } = ctx.body;
  if (!name || qty == null || unitPrice == null) throw bad('商品名、数量、单价必填');
  if (!Number.isSafeInteger(Number(qty)) || Number(qty) <= 0) throw bad('数量必须为正整数');
  if (!Number.isSafeInteger(Number(unitPrice)) || Number(unitPrice) <= 0) throw bad('单价必须为正整数分');
  if (!Number.isInteger(Number(unitPrice))) throw bad('单价必须是整数分');
  const amount = Math.round(qty * unitPrice);
  run('INSERT INTO purchase_order_item(id,purchase_id,name,qty,unit,unit_price,amount,need_prescription) VALUES(?,?,?,?,?,?,?,?)',
    nextNo('PI'), p.id, name, qty, unit || '件', unitPrice, amount, needPrescription ? 1 : 0);
  return mapPurchase(p);
});

R('POST', '/api/v1/purchase/orders/:id/quote', ['agent', 'village'], (ctx) => {
  const p = get('SELECT * FROM purchase_order WHERE id = ?', ctx.params.id);
  if (!p) throw notFound('代买单不存在');
  assertPurchaseAccess(ctx.actor, p);
  const items = all('SELECT * FROM purchase_order_item WHERE purchase_id = ?', p.id);
  if (p.status !== 'quoting' || p.confirmed_at) throw conflict('当前状态不可重新报价');
  if (!items.length) throw bad('没有商品，无法报价');
  const amount = items.reduce((s, x) => s + x.amount, 0);
  run('UPDATE purchase_order SET quote_amount=?, quote_at=?, quote_by=? WHERE id=?',
    amount, now(), ctx.actor.id, p.id);
  return { ...mapPurchase(get('SELECT * FROM purchase_order WHERE id = ?', p.id)), quoteAmount: amount, needConfirm: true };
});

R('POST', '/api/v1/purchase/orders/:id/confirm', ['elder', 'family'], (ctx) => {
  const p = get('SELECT * FROM purchase_order WHERE id = ?', ctx.params.id);
  if (!p) throw notFound('代买单不存在');
  assertPurchaseAccess(ctx.actor, p);
  if (p.status !== 'quoting') throw conflict('当前状态不可确认报价');
  if (!p.quote_amount) throw bad('尚未报价');
  run('UPDATE purchase_order SET status=?, confirmed_by=?, confirmed_at=? WHERE id=?', 'confirmed', ctx.actor.id, now(), p.id);
  return mapPurchase(get('SELECT * FROM purchase_order WHERE id = ?', p.id));
});

R('POST', '/api/v1/purchase/orders/:id/pay', ['agent', 'family', 'elder'], (ctx) => {
  const { kind = 'pay', amount, method, payer } = ctx.body;
  const p = get('SELECT * FROM purchase_order WHERE id = ?', ctx.params.id);
  if (!p) throw notFound('代买单不存在');
  assertPurchaseAccess(ctx.actor, p);
  if (p.status !== 'confirmed') throw conflict('报价尚未确认或订单已结束，不能支付');
  if (!amount) throw bad('金额必填');
  if (!Number.isSafeInteger(Number(amount)) || Number(amount) <= 0) throw bad('金额必须是正整数分');
  if (!['pay','supplement','refund'].includes(kind)) throw bad('资金流水类型不合法');
  run('INSERT INTO purchase_payment(id,purchase_id,kind,amount,method,payer,at) VALUES(?,?,?,?,?,?,?)',
    nextNo('PY'), p.id, kind, amount, method || 'cash', payer || ctx.actor.name, now());
  return mapPurchase(get('SELECT * FROM purchase_order WHERE id = ?', p.id));
});

R('POST', '/api/v1/purchase/orders/:id/sign', ['agent', 'village'], (ctx) => {
  const p = get('SELECT * FROM purchase_order WHERE id = ?', ctx.params.id);
  if (!p) throw notFound('代买单不存在');
  assertPurchaseAccess(ctx.actor, p);
  const ev = get('SELECT * FROM evidence WHERE id = ?', ctx.body.evidenceId);
  if (p.status !== 'confirmed') throw conflict('报价未确认或订单已签收，不能签收');
  if (!ev || ev.type !== 'service_photo' || ev.order_no !== p.order_no) throw bad('签收必须有属于当前服务工单的照片证据');
  run('UPDATE purchase_order SET status=? WHERE id=?', 'signed', p.id);
  return { ...mapPurchase(get('SELECT * FROM purchase_order WHERE id = ?', p.id)), evidenceId: ev.id };
});

R('POST', '/api/v1/purchase/orders/:id/settle', ['village'], (ctx) => {
  const p = get('SELECT * FROM purchase_order WHERE id = ?', ctx.params.id);
  if (!p) throw notFound('代买单不存在');
  assertPurchaseAccess(ctx.actor, p);
  if (p.status !== 'signed') throw conflict('未签收不能结算');
  const pays = all("SELECT * FROM purchase_payment WHERE purchase_id=? AND kind IN ('pay','supplement')", p.id);
  const refunds = all("SELECT * FROM purchase_payment WHERE purchase_id=? AND kind='refund'", p.id);
  const paid = pays.reduce((s, x) => s + x.amount, 0);
  const refunded = refunds.reduce((s, x) => s + x.amount, 0);
  if (paid - refunded !== p.quote_amount) {
    throw bad(`金额不平：应付 ${p.quote_amount}，已付 ${paid}，已退 ${refunded}`);
  }
  run('UPDATE purchase_order SET status=? WHERE id=?', 'settled', p.id);
  return { ...mapPurchase(get('SELECT * FROM purchase_order WHERE id = ?', p.id)), paid, refunded };
});

// ---------------- AI 与政策 ----------------
R('POST', '/api/v1/ai/asr', ['elder', 'family', 'village', 'agent'], (ctx) => {
  const text = ctx.body.text || '';
  const conf = text ? 0.78 : 0;
  return { text, confidence: conf, model: 'yanan-asr-v1.2', needConfirm: conf < 0.85, demo: true };
});

R('POST', '/api/v1/ai/intent', ['elder', 'family', 'village', 'agent'], (ctx) => {
  const t = String(ctx.body.text || '');
  const isMed = /医保|参保|报销/.test(t);
  const candidates = isMed
    ? [{ intent: 'MED_INS_ENROLL', score: 0.62 }, { intent: 'MED_INS_REIMBURSE', score: 0.21 }]
    : [{ intent: 'SOCIAL_CERT', score: 0.55 }, { intent: 'POLICY_QUERY', score: 0.3 }];
  return { candidates, accepted: candidates[0].score >= 0.8, needHuman: true };
});

R('POST', '/api/v1/ai/intent/confirm', ['village', 'agent'], (ctx) => {
  const { recordId, intent } = ctx.body;
  if (!intent) throw bad('缺少意图');
  run('UPDATE ai_intent_record SET corrected_intent=?, corrected_by=? WHERE id=?', intent, ctx.actor.id, recordId);
  return { ok: true };
});

R('GET', '/api/v1/policies', null, (ctx) => {
  return { items: all("SELECT * FROM policy WHERE status='published' AND (effective_to IS NULL OR effective_to > ?)", now()) };
});

const POLICY_RECIPIENT_SQL = `SELECT r.id,r.elder_id AS elderId,e.name AS elderName,r.followed_at AS followedAt,
  r.followup_note AS followupNote,d.created_at AS createdAt,d.body,d.village,d.item_code AS itemCode,
  p.title,p.source_org AS sourceOrg,p.source_url AS sourceUrl,u.name AS sender
  FROM village_policy_recipient r JOIN village_policy_dispatch d ON d.id=r.dispatch_id JOIN policy p ON p.id=d.policy_id
  JOIN elder e ON e.id=r.elder_id JOIN app_user u ON u.id=d.created_by`;

function householdUsers(elderId, allowed) {
  return all(`SELECT DISTINCT u.id FROM contact_relation c JOIN app_user u ON c.user_id=u.id
    WHERE c.elder_id=? AND c.verified=1 AND u.role='family' AND u.status='active'`,elderId)
    .filter(u=>allowed(grantedScopes(u.id,elderId)));
}

function policyScope(scopes,itemCode) {
  return itemCode ? scopes.includes('ORDER_VIEW') && authorizedItem(scopes,itemCode) : scopes.includes('ELDER_PROFILE');
}

function canViewPolicy(actor,row) {
  if (actor.role==='village') return actor.village===row.village && staffCanServeVillage(actor,row.elderId);
  if (actor.role==='elder') return actor.elder_id===row.elderId;
  return policyScope(grantedScopes(actor.id,row.elderId),row.itemCode);
}

function policyReceipt(row,actor) {
  const owner = elderAccountId(row.elderId);
  const reader = actor.role==='village' ? owner : actor.id;
  const ownRead = reader ? get('SELECT read_at FROM village_policy_read WHERE recipient_id=? AND user_id=?',row.id,reader) : undefined;
  const {followupNote,...publicRow} = row;
  return {...publicRow,readAt:ownRead?.read_at||null,
    followupNote:actor.role==='village' ? followupNote : undefined};
}

R('GET','/api/v1/policy-outreach',['village','elder','family'],({actor})=>{
  const [condition,value] = {
    village:['d.village=?',actor.village], elder:['e.id=?',actor.elder_id],
    family:['EXISTS (SELECT 1 FROM contact_relation c WHERE c.elder_id=e.id AND c.user_id=? AND c.verified=1)',actor.id],
  }[actor.role];
  const rows = all(POLICY_RECIPIENT_SQL+' WHERE '+condition+' ORDER BY d.created_at DESC,r.id LIMIT 100', value||'')
    .filter(row=>canViewPolicy(actor,row)).map(row=>policyReceipt(row,actor));
  const choices = actor.role==='village' ? all(`SELECT id,title,source_org AS sourceOrg FROM policy WHERE status='published'
    AND source_url LIKE 'https://%' AND (effective_from IS NULL OR effective_from<=?)
    AND (effective_to IS NULL OR effective_to>=?) ORDER BY updated_at DESC`,now(),now()) : undefined;
  return {items:rows,choices};
});

R('POST','/api/v1/policy-outreach',['village'],({actor,body})=>{
  const policy = body.policyId ? get(`SELECT id FROM policy WHERE id=? AND status='published' AND source_url LIKE 'https://%'
    AND (effective_from IS NULL OR effective_from<=?) AND (effective_to IS NULL OR effective_to>=?)`,body.policyId,now(),now()) : null;
  const title = String(body.title||'').trim();
  const sourceOrg = String(body.sourceOrg||'').trim();
  let sourceUrl;
  if (!policy) {
    try { sourceUrl = new URL(body.sourceUrl); } catch { throw bad('请填写可核对的政府政策来源链接'); }
    if (sourceUrl.protocol!=='https:' || !sourceUrl.hostname.endsWith('.gov.cn') || sourceUrl.username || sourceUrl.password ||
        !title || title.length>120 || !sourceOrg || sourceOrg.length>80 || sourceUrl.href.length>1000) {
      throw bad('请填写政策标题、发布机构和 HTTPS 政府网站链接');
    }
  }
  const elderId = String(body.elderId||'');
  if (!elderId || !staffCanServeVillage(actor,elderId)) throw forbidden('请选择本村服务对象');
  const note = String(body.note||'').trim();
  const key = String(body.requestKey||'');
  if (!note || note.length>1000 || !/^[a-z0-9-]{12,64}$/i.test(key)) throw bad('请填写送达说明');
  const item = body.itemCode ? get('SELECT code FROM service_item WHERE code=? AND active=1',canonicalItemCode(body.itemCode)) : null;
  if (body.itemCode && !item) throw bad('所选事项暂不可办理');
  return tx(()=>{
    const existing = get('SELECT r.id FROM village_policy_dispatch d JOIN village_policy_recipient r ON r.dispatch_id=d.id WHERE d.created_by=? AND d.request_key=?',actor.id,key);
    if (existing) return existing;
    const dispatch = nextNo('VPD'), id = nextNo('VPR');
    let policyId = policy?.id;
    if (!policyId) {
      policyId = nextNo('POL');
      run(`INSERT INTO policy(id,title,source_org,source_url,region_code,status,owner_user,updated_at)
        VALUES(?,?,?,?,?,'published',?,?)`,policyId,title,sourceOrg,sourceUrl.href,actor.village,actor.id,now());
    }
    run('INSERT INTO village_policy_dispatch(id,policy_id,village,item_code,body,created_by,created_at,request_key) VALUES(?,?,?,?,?,?,?,?)',
      dispatch,policyId,actor.village,item?.code||null,note,actor.id,now(),key);
    run('INSERT INTO village_policy_recipient(id,dispatch_id,elder_id) VALUES(?,?,?)',id,dispatch,elderId);
    notifyInApp(elderAccountId(elderId),'policy_outreach',id);
    for (const user of householdUsers(elderId,scopes=>policyScope(scopes,item?.code))) notifyInApp(user.id,'policy_outreach',id);
    audit(actor,elderId,'view_basic','登记政策送达 '+id);
    return {id};
  });
});

function readPolicyRecipient(actor,id) {
  const row = get(POLICY_RECIPIENT_SQL+' WHERE r.id=?',id);
  if (!row) throw notFound('没有这条政策通知');
  if (!canViewPolicy(actor,row)) throw forbidden('没有该服务对象的政策查看授权');
  return row;
}

R('GET','/api/v1/policy-outreach/:id',['village','elder','family'],({actor,params})=>policyReceipt(readPolicyRecipient(actor,params.id),actor));
R('POST','/api/v1/policy-outreach/:id/read',['elder','family'],({actor,params})=>{
  const row = readPolicyRecipient(actor,params.id);
  run('INSERT OR IGNORE INTO village_policy_read(recipient_id,user_id,read_at) VALUES(?,?,?)',row.id,actor.id,now());
  return policyReceipt(row,actor);
});
R('POST','/api/v1/policy-outreach/:id/followup',['village'],({actor,params,body})=>{
  const row = readPolicyRecipient(actor,params.id);
  const note = String(body.note||'').trim();
  if (!note || note.length>300) throw bad('请填写实际联系情况');
  tx(()=>{
    run('UPDATE village_policy_recipient SET followed_at=?,followed_by=?,followup_note=? WHERE id=?',now(),actor.id,note,row.id);
    audit(actor,row.elderId,'view_basic','政策回访 '+row.id+' '+note);
  });
  return {id:row.id};
});

// ---------------- 授权与审计 ----------------
function assertGrantAdministrator(actor, elderId) {
  if (actor.role === 'elder' && actor.elder_id === elderId) return;
  if (actor.role === 'village' && staffCanServeVillage(actor, elderId)) return;
  throw forbidden('只能管理本人或本村老人的授权');
}

R('GET', '/api/v1/authorizations', ['elder', 'family', 'village'], (ctx) => {
  const actor = ctx.actor;
  const base = `SELECT a.*, e.name AS elder_name, u.name AS family_name
                FROM family_authorization a JOIN elder e ON e.id = a.elder_id
                JOIN app_user u ON u.id = a.user_id`;
  const at = now();
  const read = {
    family: () => all(base + ` WHERE a.user_id=? AND a.status='active' AND a.valid_from<=? AND a.valid_to>?
                              AND EXISTS (SELECT 1 FROM contact_relation c
                                          WHERE c.elder_id=a.elder_id AND c.user_id=a.user_id AND c.verified=1)
                              ORDER BY a.created_at DESC`,
      actor.id, at, at),
    elder: () => all(base + ' WHERE a.elder_id=? ORDER BY a.created_at DESC', actor.elder_id || ''),
    village: () => all(base + ' WHERE e.village=? ORDER BY a.created_at DESC', actor.village || ''),
  };
  const items = read[actor.role]().map((row) => ({
    id: row.id, elderId: row.elder_id, elderName: row.elder_name, userId: row.user_id, familyName: row.family_name,
    relation: row.relation, scopes: scopesOfAuth(row.id, row.scope), validFrom: row.valid_from, validTo: row.valid_to,
    status: row.status === 'active' && row.valid_to <= at ? 'expired' : row.status,
  }));
  if (actor.role !== 'elder') return { items };
  const eligible = all(`SELECT DISTINCT c.elder_id, c.user_id, c.relation, u.name AS family_name
      FROM contact_relation c JOIN app_user u ON u.id=c.user_id
      WHERE c.elder_id=? AND c.verified=1 AND u.role='family' AND u.status='active'`, actor.elder_id || '')
    .map((row) => ({ elderId: row.elder_id, userId: row.user_id, familyName: row.family_name, relation: row.relation }));
  return { items, eligible };
});

R('POST', '/api/v1/authorizations', ['elder', 'village'], (ctx) => {
  const { elderId, userId, relation, scope, scopes, days = 365 } = ctx.body;
  if (!elderId || !userId) throw bad('缺少老人或家属');
  assertGrantAdministrator(ctx.actor, elderId);
  if (ctx.actor.role !== 'elder') throw forbidden('家属授权须由老人本人确认');
  const contact = get(`SELECT c.relation FROM contact_relation c JOIN app_user u ON u.id = c.user_id
                        WHERE c.elder_id=? AND c.user_id=? AND c.verified=1 AND u.role='family' AND u.status='active'`,
    elderId, userId);
  if (!contact) throw forbidden('授权对象必须是已核验并绑定账号的家属');
  if (!Number.isInteger(days) || days < 1 || days > 365) throw bad('授权有效期必须为 1 至 365 天');
  const specified = scopes ?? scope;
  const requested = specified == null ? ['ELDER_PROFILE'] : normalizeGrantScopes(specified);
  const at = now();
  const validTo = at + days * 86400000;
  const exist = get('SELECT * FROM family_authorization WHERE elder_id = ? AND user_id = ?', elderId, userId);
  const id = exist?.id || nextNo('AUTH');
  const verifiedRelation = contact.relation || '亲属';
  if (relation && relation !== verifiedRelation) throw bad('亲属关系与核验记录不一致');
  tx(() => {
    run(`INSERT INTO family_authorization(id,elder_id,user_id,relation,scope,grant_type,valid_from,valid_to,status,created_at)
         VALUES(?,?,?,?,?,?,?,?,'active',?)
         ON CONFLICT(elder_id,user_id) DO UPDATE SET relation=excluded.relation, scope=excluded.scope,
         grant_type=excluded.grant_type, valid_from=excluded.valid_from, valid_to=excluded.valid_to,
         status='active', revoked_by=NULL, revoked_at=NULL, revoke_reason=NULL`,
      id, elderId, userId, verifiedRelation, requested.join(','), 'elder_grant', at, validTo, at);
    run('DELETE FROM family_authorization_scope WHERE auth_id=?', id);
    for (const code of requested) {
      run('INSERT INTO family_authorization_scope(auth_id,scope_code) VALUES (?,?)', id, code);
    }
    logFamilyGrant(id, exist ? 'updated' : 'granted', ctx.actor.id, requested.join(','));
  });
  return { id, status: 'active', scopes: requested, validTo, ...(exist ? { reactivated: true } : {}) };
});

R('DELETE', '/api/v1/authorizations/:id', ['elder', 'village'], (ctx) => {
  const auth = get('SELECT * FROM family_authorization WHERE id=?', ctx.params.id);
  if (!auth) throw notFound('授权不存在');
  assertGrantAdministrator(ctx.actor, auth.elder_id);
  if (auth.status === 'revoked') return { revoked: true };
  tx(() => {
    run("UPDATE family_authorization SET status='revoked', revoked_by=?, revoked_at=? WHERE id=?",
      ctx.actor.id, now(), auth.id);
    logFamilyGrant(auth.id, 'revoked', ctx.actor.id, null);
  });
  return { revoked: true };
});

R('GET', '/api/v1/audit/access', ['village', 'town'], (ctx) => {
  const actor = ctx.actor;
  const base = `SELECT a.* FROM access_audit a JOIN elder e ON e.id = a.target_elder`;
  const items = actor.role === 'village'
    ? all(base + ' WHERE e.village=? ORDER BY a.at DESC LIMIT 100', actor.village || '')
    : all(base + ` JOIN town_village_scope s ON s.village=e.village
                   WHERE s.org=? AND EXISTS (SELECT 1 FROM service_order o
                      JOIN order_handoff h ON h.order_no=o.no
                      WHERE o.elder_id=e.id AND h.to_org=s.org AND h.status='accepted')
                   ORDER BY a.at DESC LIMIT 100`, actor.org || '');
  return { items };
});


// ================= V2.2 第二批：联系人调度 =================
// 事项类别（决定由哪个岗位负责）
const CATEGORY_OF_ITEM = {
  MED_INS_ENROLL: 'medical', MED_INS_PAY: 'medical',
  SOCIAL_CERT: 'social', DEMO_CERT: 'social',
  SUBSIDY_OLD: 'civil', SUBSIDY: 'civil', CIVIL_HELP: 'civil',
  LIFE_BUY: 'life', LIFE_REPAIR: 'life', DEMO_CLINIC: 'health', DEMO_FAMILY: 'general',
  DEMO_RESCUE: 'general',
};
function legacyItemCategory(itemCode) {
  return Object.hasOwn(CATEGORY_OF_ITEM, itemCode) ? CATEGORY_OF_ITEM[itemCode] : 'unclassified';
}

function categoryOf(order) {
  const itemCode = canonicalItemCode(order.item_code);
  if (order.category && (order.category !== 'unclassified' || itemCode === order.item_code)) return order.category;
  const it = get('SELECT category FROM service_item WHERE code = ?', itemCode);
  if (it) return it.category;
  return legacyItemCategory(itemCode);
}

/** 具备该类别岗位授权、且在岗的人员 */
function postHolders(category) {
  const rows = all(
    `SELECT sp.user_id, sp.post_code, sp.title, u.name, a.status AS availability, d.end_at
       FROM staff_post sp
       JOIN app_user u ON u.id = sp.user_id
       LEFT JOIN staff_availability a ON a.user_id = sp.user_id
       LEFT JOIN staff_duty_schedule d ON d.user_id = sp.user_id AND d.date = ?
      WHERE sp.post_code = ? AND sp.active = 1`,
    new Date().toISOString().slice(0, 10), category,
  );
  return rows.map((r) => ({
    userId: r.user_id, name: r.name, title: r.title,
    onDuty: !!r.end_at && r.end_at > now(),
    available: (r.availability || 'offline') === 'available',
  }));
}

const SERVICE_ITEM = {
  RESCUE: '紧急呼叫',
  CLINIC: '远程问诊',
  CERT: '社保认证协助',
  FAMILY: '亲情连线',
  POLICY: '政策播报',
  SUBSIDY: '高龄补贴',
};

const todayStr = () => new Date().toISOString().slice(0, 10);

function onDutyStaff(role) {
  const rows = all(
    `SELECT s.*, u.name, u.role AS user_role, a.status AS availability
       FROM staff_duty_schedule s
       JOIN app_user u ON u.id = s.user_id
       LEFT JOIN staff_availability a ON a.user_id = s.user_id
      WHERE s.date = ? AND s.role = ? AND s.end_at > ?
      ORDER BY s.start_at`,
    todayStr(), role, now(),
  );
  return rows.map((r) => ({
    userId: r.user_id,
    name: r.name,
    role: r.role,
    shift: r.shift,
    available: (r.availability || 'offline') === 'available',
    availability: r.availability || 'offline',
  }));
}

function verifiedContacts(elderId) {
  return all('SELECT * FROM contact_relation WHERE elder_id = ? AND verified = 1 ORDER BY is_primary DESC', elderId)
    .map((c) => ({ id: c.id, name: c.name, phoneMask: c.phone_mask, relation: c.relation, primary: !!c.is_primary }));
}

/** 老人/家属/工作人员 三方校验：谁能查这位老人的联系人 */

/** R16.2.1：家属细粒度授权校验（后端强制，不依赖前端隐藏按钮） */
const LEGACY_SCOPE_MAP = {
  view_basic: ['ELDER_PROFILE', 'ORDER_VIEW'],
  view_health: ['HEALTH_VIEW'],
  operate: ['SOCIAL_ASSIST', 'MEDICAL_ASSIST', 'CIVIL_ASSIST', 'ORDER_CREATE'],
  receive_alert: ['EMERGENCY_NOTICE'],
};

const FAMILY_SCOPE_CODES = new Set([
  ...Object.values(LEGACY_SCOPE_MAP).flat(),
  'AGRI_ASSIST', 'INDUSTRY_ASSIST', 'CONSULT_ASSIST', 'ORDER_MATERIAL', 'ORDER_CONFIRM', 'ORDER_WITHDRAW',
]);

function familyItemScope(category) {
  return {
    social: 'SOCIAL_ASSIST', medical: 'MEDICAL_ASSIST', civil: 'CIVIL_ASSIST',
    life: 'AGRI_ASSIST', general: 'INDUSTRY_ASSIST', health: 'CONSULT_ASSIST',
  }[category];
}

function familyScopeOfOrder(order) {
  const code = canonicalItemCode(order.item_code);
  const configured = get('SELECT category FROM service_item WHERE code=?', code)?.category;
  const legacy = legacyItemCategory(code);
  return familyItemScope(configured || (legacy === 'unclassified' ? null : legacy));
}

function normalizeGrantScopes(value) {
  const values = typeof value === 'string' ? value.split(',') : value;
  if (!Array.isArray(values) || !values.length || values.length > 60) throw bad('请选择有效的授权范围');
  const scopes = values.flatMap((value) => {
    if (typeof value !== 'string') throw bad('授权范围不正确');
    const code = value.trim();
    if (Object.hasOwn(LEGACY_SCOPE_MAP, code)) return LEGACY_SCOPE_MAP[code];
    if (FAMILY_SCOPE_CODES.has(code)) return [code];
    if (code.startsWith('ITEM:')) {
      const itemCode = canonicalItemCode(code.slice(5));
      if (get('SELECT 1 FROM service_item WHERE code=? AND active=1', itemCode)) return ['ITEM:' + itemCode];
    }
    throw bad('未知的授权范围');
  });
  return Array.from(new Set(scopes));
}

function authorizedItem(scopes, itemCode) {
  const items = scopes.filter((code) => code.startsWith('ITEM:'));
  const target = canonicalItemCode(itemCode);
  return !items.length || items.some((scope) => canonicalItemCode(scope.slice(5)) === target);
}

function scopesOfAuth(authId, legacyScope) {
  const rows = all('SELECT scope_code FROM family_authorization_scope WHERE auth_id = ?', authId);
  if (rows.length) return rows.map((r) => r.scope_code);
  return Array.from(new Set(String(legacyScope || '').split(',').flatMap((scope) => {
    const code = scope.trim();
    if (Object.hasOwn(LEGACY_SCOPE_MAP, code)) return LEGACY_SCOPE_MAP[code];
    return FAMILY_SCOPE_CODES.has(code) ? [code] : [];
  })));
}

function activeFamilyGrant(userId, elderId) {
  const at = now();
  return get(`SELECT a.* FROM family_authorization a WHERE a.elder_id=? AND a.user_id=? AND a.status='active'
              AND a.valid_from<=? AND a.valid_to>? AND EXISTS (
                SELECT 1 FROM contact_relation c WHERE c.elder_id=a.elder_id AND c.user_id=a.user_id AND c.verified=1
              )`, elderId, userId, at, at);
}

function logFamilyGrant(id, action, actor, note) {
  run(`INSERT INTO family_authorization_event(id,auth_id,action,actor,note,at) VALUES(?,?,?,?,?,?)`,
    nextNo('FAE'), id, action, actor, note, now());
}

const SCOPE_LABEL = {
  ELDER_PROFILE: '查看老人基本资料',
  HEALTH_VIEW: '查看健康与用药信息',
  ORDER_VIEW: '查看办理记录',
  ORDER_CREATE: '发起代办申请',
  ORDER_MATERIAL: '补充办事材料',
  ORDER_CONFIRM: '确认办理结果',
  CONSULT_ASSIST: '问诊预约协助',
  SOCIAL_ASSIST: '社保事项协助',
  MEDICAL_ASSIST: '医保事项协助',
  CIVIL_ASSIST: '民政补贴协助',
  AGRI_ASSIST: '惠农事项协助',
  EMERGENCY_NOTICE: '接收紧急通知',
};

function assertElderScope(actor, elderId, scopeCode) {
  if (actor.role !== 'family') return;
  const auth = activeFamilyGrant(actor.id, elderId);
  if (!auth) throw forbidden('未获授权或授权已过期/撤销');
  const scopes = scopesOfAuth(auth.id, auth.scope);
  if (!scopes.includes(scopeCode)) {
    logFamilyGrant(auth.id, 'denied', actor.id, '缺少授权范围 ' + scopeCode);
    const label = SCOPE_LABEL[scopeCode] || '该项服务';
    throw forbidden('您还没有获得老人的「' + label + '」授权，请向老人申请后重试');
  }
  return auth;
}

function grantedScopes(actorId, elderId) {
  const auth = activeFamilyGrant(actorId, elderId);
  if (!auth) return [];
  return scopesOfAuth(auth.id, auth.scope);
}

function assertContactAccess(actor, elderId) {
  if (actor.role === 'elder') {
    if (elderId !== actor.elder_id) throw forbidden('只能查看本人联系人');
    return;
  }
  if (actor.role === 'family') { assertElderAccess(actor, elderId, 'view_basic'); return; }
  assertElderAccess(actor, elderId, 'view_basic');
}

R('GET', '/api/v1/contacts/family', ['elder', 'family', 'village', 'agent'], (ctx) => {
  const elderId = ctx.query.elderId || ctx.actor.elder_id;
  if (!elderId) throw bad('缺少老人档案');
  assertContactAccess(ctx.actor, elderId);
  return { elderId, items: verifiedContacts(elderId) };
});

R('GET', '/api/v1/staff/on-duty', ['elder', 'family', 'village', 'agent', 'doctor', 'nurse', 'town'], (ctx) => {
  ensureDutyToday();
  const role = ctx.query.role;
  const doctors = onDutyStaff('doctor');
  const village = onDutyStaff('village');
  return role ? { role, items: role === 'doctor' ? doctors : village } : { doctors, village };
});

R('GET', '/api/v1/staff/schedule', ['doctor', 'nurse', 'village'], (ctx) => {
  const today = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const end = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000 + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return { items: all(`SELECT date,shift,start_at AS startAt,end_at AS endAt FROM staff_duty_schedule
    WHERE user_id=? AND role=? AND date>=? AND date<? ORDER BY date,start_at`, ctx.actor.id, ctx.actor.role, today, end) };
});

R('GET', '/api/v1/contacts/resolve', ['elder', 'family', 'village', 'agent', 'doctor', 'nurse', 'town'], (ctx) => {
  const service = String(ctx.query.service || '').toUpperCase();
  let elderId = ctx.query.elderId || ctx.actor.elder_id;
  if (!SERVICE_ITEM[service]) throw bad('未知服务类型');
  // 医护/村委不绑定老人档案时，必须显式指定老人，避免越权查看
  if (!elderId) {
    if (['doctor', 'nurse', 'village', 'town'].includes(ctx.actor.role)) throw bad('缺少老人档案');
    throw bad('缺少老人档案');
  }
  assertContactAccess(ctx.actor, elderId);

  const base = { service, itemName: SERVICE_ITEM[service], elderId };

  if (service === 'POLICY') {
    return { ...base, mode: 'broadcast', candidates: [], note: '政策播报无需通话，走语音播报 + 送达确认' };
  }

  if (service === 'FAMILY') {
    const items = verifiedContacts(elderId).map((c) => ({
      type: 'family', id: c.id, name: c.name, label: c.relation + (c.primary ? '（主联系人）' : ''),
      available: true, reason: '已验证亲属',
    }));
    return { ...base, mode: 'select', candidates: items, fallback: items.length ? null : 'no_contact' };
  }

  if (service === 'CLINIC') {
    const items = onDutyStaff('doctor')
      .filter((d) => d.available)
      .map((d) => ({ type: 'doctor', id: d.userId, name: d.name, label: '值班村医', available: true, reason: '今日值班且空闲' }));
    const busy = onDutyStaff('doctor').filter((d) => !d.available).map((d) => d.name);
    return {
      ...base, mode: 'select', candidates: items,
      fallback: items.length ? null : 'queue',
      note: busy.length ? `忙线：${busy.join('、')}，不参与匹配` : null,
    };
  }

  if (service === 'CERT' || service === 'SUBSIDY') {
    const category = service === 'CERT' ? 'social' : 'civil';
    // 与工单分派使用同一套岗位匹配，避免"工单归社保、电话却打给民政"
    const items = postHolders(category).filter((h) => h.onDuty).map((h) => ({
      type: 'village', id: h.userId, name: h.name,
      label: (CATEGORY_TEXT[category] || category) + '负责人',
      available: h.available, reason: '岗位授权 + 今日值班',
    }));
    return { ...base, mode: 'select', candidates: items, fallback: items.length ? null : 'dispatch_queue' };
  }

  // RESCUE
  const fam = verifiedContacts(elderId).map((c) => ({
    type: 'family', id: c.id, name: c.name, label: c.relation, available: true, reason: '已验证亲属',
  }));
  // 紧急呼叫：值班村医即使忙线也在通知名单内（忙线只影响问诊匹配，不影响求助通知）
  const docs = onDutyStaff('doctor').map((d) => ({
    type: 'doctor', id: d.userId, name: d.name, label: '值班村医',
    available: d.available, reason: d.available ? '今日值班' : '今日值班（忙线，仍通知）',
  }));
  const vills = onDutyStaff('village').map((v) => ({
    type: 'village', id: v.userId, name: v.name, label: '值班村委', available: v.available, reason: '今日值班',
  }));
  // 村长/村支书：无论是否值班都要通知，忙线或未接转为短信
  const managers = all(`SELECT m.user_id, m.title, m.channel, u.name
                          FROM emergency_manager m JOIN app_user u ON u.id = m.user_id`)
    .map((m) => ({
      type: 'manager', id: m.user_id, name: m.name, label: m.title,
      available: false, channel: m.channel, reason: '紧急管理责任人（不要求值班）',
    }));
  return {
    ...base, mode: 'broadcast',
    candidates: fam.concat(docs, vills, managers),
    hotline: { name: '120 急救', tel: '120', note: '法定应急渠道，页面直接拨号，平台不代拨' },
    fallback: null,
  };
});

// ---------------- 会话 ----------------
R('POST', '/api/v1/calls', ['elder', 'family', 'village', 'agent', 'doctor', 'nurse'], (ctx) => {
  const { targetType, orderNo, kind } = ctx.body;
  let targetId = ctx.body.targetId;
  let targetIdResolved = targetId;
  if (!targetType || !targetId) throw bad('缺少联系对象');
  if (!['family', 'doctor', 'village'].includes(targetType)) throw bad('联系对象类型不合法');

  // 目标必须真实可用
  if (targetType === 'doctor' || targetType === 'village') {
    const list = onDutyStaff(targetType);
    const hit = list.find((x) => x.userId === targetId && x.available);
    if (!hit) throw conflict('该人员当前不在岗或忙线，无法发起通话');
  } else {
    const c = get('SELECT * FROM contact_relation WHERE id = ? AND verified = 1', targetId);
    if (!c) throw bad('联系人不存在或未验证');
    if (ctx.actor.role === 'elder' && c.elder_id !== ctx.actor.elder_id) throw forbidden('只能联系本人绑定的亲属');
    // 家属联系人若已绑定平台账号，参与者用账号 ID，便于"本人接听"
    if (c.user_id) targetIdResolved = c.user_id;
  }

  const id = nextNo('CALL');
  tx(() => {
    run(`INSERT INTO call_session(id,order_no,initiator,target,kind,status,started_at)
         VALUES(?,?,?,?,?,?,?)`,
      id, orderNo || null, ctx.actor.id, targetId, kind || 'video', 'calling', now());
    run('INSERT INTO call_participant(id,session_id,user_id,role) VALUES(?,?,?,?)',
      nextNo('CP'), id, ctx.actor.id, ctx.actor.role);
    run('INSERT INTO call_participant(id,session_id,user_id,role) VALUES(?,?,?,?)',
      nextNo('CP'), id, targetIdResolved, targetType);
  });
  return {
    sessionId: id, status: 'calling',
    note: '已创建会话邀请，尚未接通；对方接听后才会建立音视频',
    gateway: process.env.XQB_RTC_PROVIDER ? 'configured' : 'not_configured',
  };
});

R('POST', '/api/v1/calls/:id/respond', ['family', 'doctor', 'village', 'agent', 'nurse'], (ctx) => {
  const s = get('SELECT * FROM call_session WHERE id = ?', ctx.params.id);
  if (!s) throw notFound('会话不存在');
  const part = get('SELECT * FROM call_participant WHERE session_id = ? AND user_id = ?', s.id, ctx.actor.id);
  if (!part) throw forbidden('不是本次会话的参与者');
  if (s.status !== 'calling') throw conflict('会话已结束或已响应');
  const accept = !!ctx.body.accept;
  tx(() => {
    run('UPDATE call_session SET status = ? WHERE id = ?', accept ? 'accepted' : 'rejected', s.id);
    if (accept) run('UPDATE call_participant SET joined_at = ? WHERE id = ?', now(), part.id);
  });
  return { sessionId: s.id, status: accept ? 'accepted' : 'rejected', note: accept ? '已接听（演示环境无真实音视频）' : null };
});

R('POST', '/api/v1/calls/:id/end', ['elder', 'family', 'village', 'agent', 'doctor', 'nurse'], (ctx) => {
  const s = get('SELECT * FROM call_session WHERE id = ?', ctx.params.id);
  if (!s) throw notFound('会话不存在');
  const part = get('SELECT * FROM call_participant WHERE session_id = ? AND user_id = ?', s.id, ctx.actor.id);
  if (!part) throw forbidden('不是本次会话的参与者');
  run('UPDATE call_session SET status = ?, ended_at = ? WHERE id = ?', 'ended', now(), s.id);
  run('UPDATE call_participant SET left_at = ? WHERE id = ?', now(), part.id);
  return { sessionId: s.id, status: 'ended' };
});

// ---------------- 紧急求助 ----------------
R('POST', '/api/v1/emergencies', ['elder', 'family', 'village', 'agent'], (ctx) => {
  let elderId = ctx.body.elderId;
  if (ctx.actor.role === 'elder') {
    if (!ctx.actor.elder_id) throw forbidden('账号未绑定老人档案');
    if (elderId && elderId !== ctx.actor.elder_id) throw forbidden('只能为本人求助');
    elderId = ctx.actor.elder_id;
  }
  if (!elderId) throw bad('缺少老人档案');
  assertContactAccess(ctx.actor, elderId);

  const level = ['normal', 'urgent', 'critical'].includes(ctx.body.level) ? ctx.body.level : 'urgent';
  const id = nextNo('EMG');

  const fam = householdUsers(elderId,scopes=>scopes.includes('EMERGENCY_NOTICE')).map(({id})=>getUser(id));
  const inVillage = (id) => staffCanServeVillage(getUser(id) || {}, elderId);
  const docs = onDutyStaff('doctor').filter((d) => d.available && inVillage(d.userId));
  const responsible = all(`SELECT u.id AS userId,u.name FROM care_team c JOIN app_user u ON u.id=c.staff_id
    WHERE c.elder_id=? AND c.status='active' AND c.service_role='doctor' AND u.role='doctor' AND u.status='active'`,elderId)
    .filter(d=>inVillage(d.userId));
  const vills = onDutyStaff('village').filter(v => inVillage(v.userId));
  const managers = all(`SELECT m.user_id, m.title, u.name FROM emergency_manager m JOIN app_user u ON u.id=m.user_id
    WHERE u.status='active' AND u.village=(SELECT village FROM elder WHERE id=?)`, elderId);
  const targets = [].concat(
    fam.map((c) => ({ type: 'family', id: c.id, name: c.name })),
    [...new Map([...docs,...responsible].map(d=>[d.userId,d])).values()].map(d=>({ type:'doctor', id:d.userId, name:d.name })),
    vills.map((v) => ({ type: 'village', id: v.userId, name: v.name })),
    managers.map((m) => ({ type: 'manager', id: m.user_id, name: m.name, channel: 'sms' })),
  );

  const sessionId = nextNo('CALL');
  tx(() => {
    run('INSERT INTO emergency_event(id,elder_id,session_id,level,status,created_at) VALUES(?,?,?,?,?,?)',
      id, elderId, sessionId, level, 'open', now());
    run(`INSERT INTO call_session(id,order_no,initiator,target,kind,status,started_at) VALUES(?,?,?,?,?,?,?)`,
      sessionId, null, ctx.actor.id, 'emergency', 'emergency', 'calling', now());
    run('INSERT INTO call_participant(id,session_id,user_id,role) VALUES(?,?,?,?)',
      nextNo('CP'), sessionId, ctx.actor.id, ctx.actor.role);
    for (const target of new Set(targets.map(t=>t.id))) notifyInApp(target,'emergency_notify',id);
  });

  return {
    eventId: id, sessionId, level, status: 'open',
    targets,
    hotline: { name: '120 急救', tel: '120' },
    dispatchedTo120: false,
    note: '求助已登记；如需急救，请直接拨打 120。',
    gateway: process.env.XQB_SMS_PROVIDER ? 'configured' : 'not_configured',
  };
});

R('GET', '/api/v1/system/scheduler', ['village', 'town'], () => {
  const runs = all('SELECT * FROM scheduler_run_log ORDER BY started_at DESC LIMIT 10');
  const last = runs[0] || null;
  return {
    config: {
      timeoutMs: Number(process.env.XQB_EMG_TIMEOUT_MS || 120000),
      handlingMs: Number(process.env.XQB_EMG_HANDLING_MS || 600000),
      superviseMs: Number(process.env.XQB_EMG_SUPERVISE_MS || 300000),
      maxSupervise: Number(process.env.XQB_EMG_MAX_SUPERVISE || 3),
      intervalMs: Number(process.env.XQB_SCHED_INTERVAL_MS || 60000),
      testMode: Number(process.env.XQB_EMG_TIMEOUT_MS || 120000) < 30000,
    },
    lastRun: last,
    recent: runs.map((r) => ({
      id: r.id, startedAt: r.started_at, finishedAt: r.finished_at,
      scanned: r.scanned, escalated: r.escalated, supervised: r.supervised, error: r.error,
    })),
    note: 'testMode=true 表示当前使用秒级测试阈值，不可用于正式环境',
  };
});

R('POST', '/api/v1/emergencies/maintenance/scan', ['village', 'town'], (ctx) => {
  // 供定时任务/运维调用；内部按数据库状态幂等，重复调用不会重复升级
  const result = EMG.scan();
  return { ...result, gateway: process.env.XQB_SMS_PROVIDER ? 'configured' : 'not_configured' };
});

function readEmergency(id) {
  const event = get(`SELECT e.*, r.name AS elder_name, r.village, r.group_name, r.phone_mask,
      cs.initiator, actor.role AS source_role, responder.name AS responder
    FROM emergency_event e JOIN elder r ON r.id=e.elder_id
    LEFT JOIN call_session cs ON cs.id=e.session_id LEFT JOIN app_user actor ON actor.id=cs.initiator
    LEFT JOIN app_user responder ON responder.id=e.ack_by WHERE e.id=?`, id);
  if (!event) throw notFound('事件不存在');
  return event;
}

function assertEmergencyWorker(actor, event) {
  if (actor.role === 'town' && townHasJurisdiction(actor, event.elder_id)) return;
  if (staffCanServeVillage(actor, event.elder_id) && (['village','agent'].includes(actor.role) ||
    event.ack_by === actor.id || get('SELECT 1 FROM notification_delivery WHERE ref_no=? AND target=?', event.id, actor.id))) return;
  throw forbidden('事件不在你的响应范围内');
}

function emergencyView(event) {
  return {
    id: event.id, elderName: event.elder_name, village: event.village, group: event.group_name, phone: event.phone_mask,
    level: event.level, status: event.status, source: event.source_role, responder: event.responder,
    createdAt: event.created_at, ackAt: event.ack_at, escalatedAt: event.escalated_at, closedAt: event.closed_at,
    responseState: event.status === 'closed' ? 'closed' : !event.ack_at ? 'waiting' : event.status === 'upgraded' ? 'followup' : 'handling',
    overdue: !event.ack_at && event.status !== 'closed' && now() - event.created_at >= Number(process.env.XQB_EMG_TIMEOUT_MS || 120_000),
  };
}

function logEmergency(event, actor, action, note = null) {
  run('INSERT INTO emergency_action_log(id,event_id,actor_id,action,note,at) VALUES(?,?,?,?,?,?)',
    nextNo('EML'), event.id, actor.id, action, note, now());
}

R('GET', '/api/v1/village/emergencies', ['village'], ({ actor }) => {
  const rows = all(`SELECT e.*, r.name AS elder_name, r.village, r.group_name, r.phone_mask,
      requester.role AS source_role, responder.name AS responder
    FROM emergency_event e JOIN elder r ON r.id=e.elder_id
    LEFT JOIN call_session cs ON cs.id=e.session_id LEFT JOIN app_user requester ON requester.id=cs.initiator
    LEFT JOIN app_user responder ON responder.id=e.ack_by
    WHERE r.village=? ORDER BY e.closed_at IS NOT NULL, e.ack_at IS NOT NULL,
      CASE e.level WHEN 'critical' THEN 0 WHEN 'urgent' THEN 1 ELSE 2 END, e.created_at`, actor.village || '');
  const legacy = all(`SELECT o.no, o.created_at AS createdAt, r.name AS elderName
    FROM service_order o JOIN elder r ON r.id=o.elder_id WHERE r.village=?
    AND o.item_code IN ('EMERGENCY','DEMO_RESCUE','RESCUE') ORDER BY o.created_at DESC,o.no DESC`, actor.village || '');
  return { items: rows.map(emergencyView), legacy };
});

R('GET', '/api/v1/emergencies/:id', ['elder','family','doctor','nurse','village','agent','town'], ({ actor, params }) => {
  const event = readEmergency(params.id);
  if (actor.role === 'elder' || actor.role === 'family') {
    if (actor.role === 'elder') assertContactAccess(actor, event.elder_id);
    else if (!grantedScopes(actor.id,event.elder_id).includes('EMERGENCY_NOTICE') ||
      !get("SELECT 1 FROM notification_delivery WHERE target=? AND ref_no=? AND template IN ('emergency_notify','emergency_coordination')",
        actor.id,event.id)) throw forbidden('未获该紧急事件的联系授权');
    return { event: emergencyView(event), timeline: [] };
  }
  assertEmergencyWorker(actor, event);
  audit(actor, event.elder_id, 'view_basic', '查看紧急事件协调记录');
  const timeline = all(`SELECT l.action,l.note,l.at,u.name AS actor FROM emergency_action_log l
    LEFT JOIN app_user u ON u.id=l.actor_id WHERE l.event_id=? ORDER BY l.at,l.id`, event.id);
  const recipients = ['village','agent','town'].includes(actor.role) && event.status !== 'closed'
    ? all(`SELECT DISTINCT u.id,u.name,u.role FROM app_user u WHERE u.status='active' AND
      ((u.village=? AND u.role IN ('doctor','nurse')) OR (u.role='family' AND EXISTS
      (SELECT 1 FROM contact_relation c WHERE c.elder_id=? AND c.user_id=u.id AND c.verified=1)))
      ORDER BY u.role,u.name`, event.village, event.elder_id)
      .filter(u=>u.role!=='family' || grantedScopes(u.id,event.elder_id).includes('EMERGENCY_NOTICE')) : [];
  const contact = actor.role === 'village' ? get("SELECT phone FROM app_user WHERE elder_id=? AND role='elder' AND status='active' LIMIT 1", event.elder_id) : null;
  return { event: emergencyView(event), timeline, recipients, contactPhone: /^1[3-9]\d{9}$/.test(contact?.phone || '') ? contact.phone : null };
});

const PERSONAL_MESSAGE_ROLES = ['elder','family','doctor','nurse','village','agent','town'];
const PERSONAL_MESSAGE_SQL = `SELECT n.id,n.template,n.ref_no AS ref,n.status,n.created_at AS createdAt,r.read_at AS readAt
  FROM notification_delivery n LEFT JOIN notification_read r ON r.notification_id=n.id AND r.user_id=n.target
  WHERE n.target=? AND n.channel='inapp'`;
R('GET', '/api/v1/notifications/mine', PERSONAL_MESSAGE_ROLES, ({ actor }) => ({
  items: all(PERSONAL_MESSAGE_SQL + ' ORDER BY n.created_at DESC,n.id DESC LIMIT 50', actor.id),
}));
R('GET', '/api/v1/notifications/mine/:id', PERSONAL_MESSAGE_ROLES, ({ actor, params }) => {
  const row = get(PERSONAL_MESSAGE_SQL + ' AND n.id=?', actor.id, params.id);
  if (!row) throw notFound('没有这条通知');
  return row;
});
R('POST', '/api/v1/notifications/mine/:id/read', PERSONAL_MESSAGE_ROLES, ({ actor, params }) => {
  const row = get(PERSONAL_MESSAGE_SQL + ' AND n.id=?', actor.id, params.id);
  if (!row) throw notFound('没有这条通知');
  run('INSERT OR IGNORE INTO notification_read(notification_id,user_id,read_at) VALUES(?,?,?)', row.id,actor.id,now());
  return { readAt: get('SELECT read_at FROM notification_read WHERE notification_id=?',row.id).read_at };
});

R('POST', '/api/v1/emergencies/:id/coordinate', ['village','agent','town'], (ctx) => {
  const event = readEmergency(ctx.params.id);
  assertEmergencyWorker(ctx.actor, event);
  if (!event.ack_at || event.status === 'closed') throw conflict('请先确认响应，已结案事件不能追加协调');
  const note = String(ctx.body.note || '').trim();
  if (!note || note.length > 500) throw bad('请填写 500 字以内的协调内容');
  const recipient = ctx.body.recipientId ? getUser(ctx.body.recipientId) : null;
  if (ctx.body.recipientId && (!recipient || recipient.status !== 'active' ||
    !(['doctor','nurse'].includes(recipient.role) && recipient.village === event.village) &&
    !(recipient.role === 'family' && grantedScopes(recipient.id,event.elder_id).includes('EMERGENCY_NOTICE')))) {
    throw forbidden('接收人不在该紧急事件的协作范围内');
  }
  tx(() => {
    logEmergency(event, ctx.actor, recipient ? 'notify' : 'note', recipient ? '协调 ' + recipient.name + '：' + note : note);
    if (recipient) run(`INSERT INTO notification_delivery(id,channel,target,template,ref_no,status,result,created_at)
      VALUES(?,?,?,?,?,'queued',NULL,?)`, nextNo('NTF'), 'inapp', recipient.id, 'emergency_coordination', event.id, now());
  });
  return { queued: !!recipient };
});

R('POST', '/api/v1/emergencies/:id/ack', ['doctor', 'village', 'agent', 'town'], (ctx) => {
  const ev = readEmergency(ctx.params.id);
  assertEmergencyWorker(ctx.actor, ev);
  if (ev.ack_at || ev.status === 'closed') throw conflict('事件已响应或结案');
  tx(() => {
    if (!run("UPDATE emergency_event SET status='acknowledged', ack_by=?, ack_at=? WHERE id=? AND ack_at IS NULL AND status<>'closed'", ctx.actor.id, now(), ev.id).changes) {
      throw conflict('事件已响应或结案');
    }
    run("UPDATE notification_delivery SET status='delivered',result='acknowledged' WHERE ref_no=? AND target=? AND status='queued'", ev.id, ctx.actor.id);
    logEmergency(ev, ctx.actor, 'ack');
  });
  return { eventId: ev.id, status: 'acknowledged', ackBy: ctx.actor.name };
});

R('POST', '/api/v1/emergencies/:id/escalate', ['village', 'town'], (ctx) => {
  const ev = readEmergency(ctx.params.id);
  assertEmergencyWorker(ctx.actor, ev);
  if (ev.status === 'closed') throw conflict('事件已关闭，不能再次升级');
  if (ev.status === 'upgraded') {
    // 幂等：重复升级不重复通知、不重复写审计
    return { eventId: ev.id, status: 'upgraded', duplicated: true, escalatedAt: ev.escalated_at };
  }
  const reason = String(ctx.body.reason || '超时未确认').trim();
  tx(() => {
    run("UPDATE emergency_event SET status='upgraded', escalated_at=? WHERE id=? AND status<>'upgraded'", now(), ev.id);
    run(`INSERT INTO notification_delivery(id,channel,target,template,ref_no,status,result,created_at)
         VALUES(?,?,?,?,?,?,?,?)`,
      nextNo('NTF'), 'inapp', ev.elder_id, 'emergency_escalated', ev.id, 'queued',
      process.env.XQB_SMS_PROVIDER ? 'queued' : 'gateway_not_configured', now());
    run(`INSERT INTO assignment_log(id,order_no,action,from_user,to_user,reason,actor,at)
         VALUES(?,?,?,?,?,?,?,?)`, nextNo('AL'), 'EMG:' + ev.id, 'manual', null, null, reason, ctx.actor.id, now());
    logEmergency(ev, ctx.actor, 'escalate', reason);
  });
  return {
    eventId: ev.id, status: 'upgraded', reason,
    gateway: process.env.XQB_SMS_PROVIDER ? 'configured' : 'not_configured',
    note: '已升级并生成待通知记录；网关未配置时不会真实送达，请同时拨打 120',
  };
});


// ================= V2.2 第三批：未接 / 候诊 / 回访 / 通知 =================

/** 未接：仅当会话仍在 calling 时有效；同时生成一条待通知记录 */
R('POST', '/api/v1/calls/:id/missed', ['elder', 'family', 'village', 'agent', 'doctor', 'nurse'], (ctx) => {
  const s = get('SELECT * FROM call_session WHERE id = ?', ctx.params.id);
  if (!s) throw notFound('会话不存在');
  const part = get('SELECT * FROM call_participant WHERE session_id = ? AND user_id = ?', s.id, ctx.actor.id);
  if (!part) throw forbidden('不是本次会话的参与者');
  if (s.status !== 'calling') throw conflict('会话已接通或已结束');

  tx(() => {
    run('UPDATE call_session SET status = ?, ended_at = ? WHERE id = ?', 'missed', now(), s.id);
    run(`INSERT INTO notification_delivery(id,channel,target,template,ref_no,status,result,created_at)
         VALUES(?,?,?,?,?,?,?,?)`,
      nextNo('NTF'), 'inapp', s.target, 'call_missed', s.id, 'queued',
      process.env.XQB_SMS_PROVIDER ? 'queued' : 'gateway_not_configured', now());
  });
  return {
    sessionId: s.id, status: 'missed',
    notified: true,
    gateway: process.env.XQB_SMS_PROVIDER ? 'configured' : 'not_configured',
    note: '对方未接听，已生成待通知记录；未产生"已接通"结论',
  };
});

// ---------------- 问诊候诊 ----------------
R('POST', '/api/v1/consultations/queue', ['elder', 'family', 'village', 'agent'], (ctx) => {
  let elderId = ctx.body.elderId;
  if (ctx.actor.role === 'elder') {
    if (!ctx.actor.elder_id) throw forbidden('账号未绑定老人档案');
    if (elderId && elderId !== ctx.actor.elder_id) throw forbidden('只能为本人排队');
    elderId = ctx.actor.elder_id;
  }
  if (!elderId) throw bad('缺少老人档案');
  assertContactAccess(ctx.actor, elderId);

  const waiting = get("SELECT * FROM consultation_queue WHERE elder_id = ? AND status = 'waiting'", elderId);
  if (waiting) return { queueId: waiting.id, status: 'waiting', reused: true, position: 1 };

  const id = nextNo('CQ');
  run('INSERT INTO consultation_queue(id,elder_id,order_no,status,created_at,note) VALUES(?,?,?,?,?,?)',
    id, elderId, ctx.body.orderNo || null, 'waiting', now(), ctx.body.note || null);
  const ahead = get("SELECT COUNT(*) AS n FROM consultation_queue WHERE status='waiting'").n;
  return { queueId: id, status: 'waiting', position: ahead, note: '已进入候诊队列，值班医生空闲后会接诊' };
});

R('GET', '/api/v1/consultations/queue/me', ['elder', 'family', 'doctor', 'nurse', 'village'], (ctx) => {
  if (ctx.actor.role === 'elder') {
    const rows = all('SELECT * FROM consultation_queue WHERE elder_id = ? ORDER BY created_at DESC LIMIT 20', ctx.actor.elder_id);
    return { scope: 'self', items: rows };
  }
  if (ctx.actor.role === 'family') {
    const ids = all("SELECT elder_id FROM family_authorization WHERE user_id=? AND status='active' AND valid_to > ?", ctx.actor.id, now()).map((r) => r.elder_id);
    if (!ids.length) return { scope: 'family', items: [] };
    const ph = ids.map(() => '?').join(',');
    return { scope: 'family', items: all(`SELECT * FROM consultation_queue WHERE elder_id IN (${ph}) ORDER BY created_at DESC LIMIT 20`, ...ids) };
  }
  const items = all("SELECT q.*, e.name AS elder_name FROM consultation_queue q JOIN elder e ON e.id = q.elder_id WHERE q.status IN ('waiting','accepted') ORDER BY q.created_at LIMIT 50");
  return { scope: 'staff', items };
});

R('POST', '/api/v1/consultations/:id/accept', ['doctor', 'nurse'], (ctx) => {
  const q = get('SELECT * FROM consultation_queue WHERE id = ?', ctx.params.id);
  if (!q) throw notFound('候诊记录不存在');
  if (q.status !== 'waiting') throw conflict('该候诊已被接诊或已取消');

  const me = onDutyStaff('doctor').find((d) => d.userId === ctx.actor.id && d.available);
  if (!me) throw conflict('当前不在岗或忙线，无法接诊');

  const upd = run("UPDATE consultation_queue SET status='accepted', accepted_by=?, accepted_at=? WHERE id=? AND status='waiting'",
    ctx.actor.id, now(), q.id);
  if (!upd.changes) throw conflict('该候诊已被他人接诊');

  return { queueId: q.id, status: 'accepted', doctor: ctx.actor.name, note: '接诊成功；问诊记录需另行填写' };
});

// ---------------- 紧急回访 ----------------
R('POST', '/api/v1/emergencies/:id/follow-up', ['village', 'doctor', 'agent', 'town'], (ctx) => {
  const ev = readEmergency(ctx.params.id);
  assertEmergencyWorker(ctx.actor, ev);
  if (!ev.ack_at || ev.status === 'closed') throw conflict('事件未响应或已结案');
  const note = String(ctx.body.note || '').trim();
  if (!note || note.length > 500) throw bad('请填写 500 字以内的实际回访情况');
  tx(() => {
    if (!run("UPDATE emergency_event SET status='closed',closed_at=? WHERE id=? AND status<>'closed' AND ack_at IS NOT NULL", now(), ev.id).changes) {
      throw conflict('事件状态已变化，请刷新');
    }
    logEmergency(ev, ctx.actor, 'close', note);
  });

  return {
    eventId: ev.id, status: 'closed',
    followUpBy: ctx.actor.name, note,
    note2: '回访结果仅代表已完成联系，不代表健康评估结论',
  };
});

// ---------------- 通知 ----------------
R('GET', '/api/v1/notifications', ['village', 'agent', 'doctor', 'nurse', 'town'], (ctx) => {
  const status = ctx.query.status;
  const rows = status
    ? all('SELECT * FROM notification_delivery WHERE status = ? ORDER BY created_at DESC LIMIT 100', status)
    : all('SELECT * FROM notification_delivery ORDER BY created_at DESC LIMIT 100');
  return { items: rows, gateway: process.env.XQB_SMS_PROVIDER ? 'configured' : 'not_configured' };
});

R('POST', '/api/v1/notifications/:id/retry', ['village', 'agent'], (ctx) => {
  const n = get('SELECT * FROM notification_delivery WHERE id = ?', ctx.params.id);
  if (!n) throw notFound('通知记录不存在');
  if (!process.env.XQB_SMS_PROVIDER) {
    throw new ApiError(503, '短信/消息网关未配置，无法重发');
  }
  run("UPDATE notification_delivery SET status='queued', result=? WHERE id=?", 'retry:' + now(), n.id);
  return { id: n.id, status: 'queued' };
});



// ================= V2.2 第十二批：事项目录与督办进度 =================
const CATEGORY_OF_POST = { social: 'social', medical: 'medical', civil: 'civil', health: 'health', life: 'life', general: 'general' };

function itemMaterials(item) {
  const config = serviceApplicationConfig(item.code);
  return config
    ? { materials: config.materials, materialsNote: config.materialsNote }
    : { materials: (item.materials || '').split(',').filter(Boolean) };
}

function catalogItems(category) {
  const rows = category
    ? all('SELECT * FROM service_item WHERE active = 1 AND category = ? ORDER BY code', category)
    : all('SELECT * FROM service_item WHERE active = 1 ORDER BY category, code');
  return rows.filter((it) => canonicalItemCode(it.code) === it.code).map((it) => {
    const map = get('SELECT post_code FROM service_post_mapping WHERE item_code = ? ORDER BY priority LIMIT 1', it.code);
    const post = map ? map.post_code : null;
    const holders = post ? postHolders(post).map((h) => ({
      userId: h.userId, name: h.name, title: h.title, onDuty: h.onDuty, available: h.available,
    })) : [];
    return {
      code: it.code, aliases: itemCodeAliases(it.code), name: it.name, category: it.category, channel: it.channel,
      ...itemMaterials(it),
      source: it.source, slaHours: it.sla_hours,
      post: post ? { code: post, title: CATEGORY_TEXT[post] || post } : null,
      holders,
      onDutyCount: holders.filter((h) => h.onDuty).length,
      assignable: holders.some((h) => h.onDuty),
    };
  });
}

R('GET', '/api/v1/catalog', ['elder', 'family', 'village', 'agent', 'doctor', 'nurse', 'town'], (ctx) => {
  ensureDutyToday();
  const items = catalogItems(ctx.query.category);
  const groups = {};
  items.forEach((i) => { (groups[i.category] = groups[i.category] || []).push(i); });
  return { total: items.length, categories: Object.keys(groups), groups, items };
});

R('GET', '/api/v1/catalog/:code', ['elder', 'family', 'village', 'agent', 'doctor', 'nurse', 'town'], (ctx) => {
  ensureDutyToday();
  const code = canonicalItemCode(ctx.params.code);
  const item = catalogItems().find((entry) => entry.code === code);
  if (!item) throw notFound('事项不存在或已停用');
  return { ...item, ...applicationMetadata(item.code) };
});

/** 办理进度：状态时间线 + 分派记录 + 证据 + 能否办结 */
R('GET', '/api/v1/orders/:no/progress', ['elder', 'family', 'village', 'agent', 'doctor', 'nurse', 'town'], (ctx) => {
  const o = getOrder(ctx.params.no);
  if (!o) throw notFound('工单不存在');
  assertOrderAccess(ctx.actor, o);
  const details = canReadOrderDetails(ctx.actor, o);
  const flow = orderFlow(o, details);

  const item = get('SELECT * FROM service_item WHERE code = ?', canonicalItemCode(o.item_code));
  const logs = all('SELECT * FROM status_log WHERE order_no = ? ORDER BY at', o.no);
  const assigns = details ? all('SELECT * FROM assignment_log WHERE order_no = ? ORDER BY at', o.no) : [];
  const ev = details ? all('SELECT * FROM evidence WHERE order_no = ? ORDER BY uploaded_at', o.no) : [];

  const verified = ev.filter((e) => e.verified).length;
  const canClose = verified > 0 && o.result_source !== 'mock';
  const assigned = !!(o.assignee_id && (o.assignment_state || '') === 'assigned');
  const recHolders = item && details
    ? postHolders((get('SELECT post_code FROM service_post_mapping WHERE item_code = ? ORDER BY priority LIMIT 1', item.code) || {}).post_code || '')
    : [];

  return {
    order: mapOrderDetail(o, ctx.actor, flow),
    ...flow,
    assignment: {
      state: assigned ? 'assigned' : 'pending_assignment',
      assignee: assigned && details ? { id: o.assignee_id, name: o.assignee_name } : null,
      recommended: {
        postTitle: item ? (CATEGORY_TEXT[item.category] || item.category) : null,
        holders: recHolders.map((h) => ({ name: h.name, title: h.title, onDuty: h.onDuty })),
      },
      note: assigned ? '已实际分派' : '尚未分派；上方为推荐岗位与在册人员，不代表已派人',
    },
    item: item ? {
      code: item.code, name: item.name, category: item.category,
      channel: item.channel, ...itemMaterials(item),
      source: item.source, slaHours: item.sla_hours,
    } : null,
    timeline: logs.map((l) => ({ from: l.from_state, to: l.to_state, at: l.at,
      ...(details ? { by: l.actor_role, note: l.reason } : {}) })),
    assignments: assigns.map((a) => ({ action: a.action, to: a.to_user, reason: a.reason, at: a.at })),
    evidence: ev.map((e) => ({ id: e.id, type: e.type, name: e.material, file: !!e.file_path, verified: !!e.verified, at: e.uploaded_at })),
    completion: {
      evidenceCount: ev.length, verifiedCount: verified,
      canClose,
      rule: '需至少一份已核验证据；模拟结果不计入办结',
      blockedReason: canClose ? null : (o.result_source === 'mock' ? '当前结果为模拟，不能作为办结依据' : '缺少已核验证据'),
    },
  };
});

// ================= V2.2 第七批：岗位 / 待分派 / 匹配一致 =================

const CATEGORY_TEXT = { social: '社保', medical: '医保', civil: '民政', health: '卫健', life: '生活代办', general: '综合受理' };

R('GET', '/api/v1/staff/posts', ['village', 'town', 'agent', 'doctor', 'nurse'], () => {
  const rows = all(`SELECT sp.user_id, sp.post_code, sp.title, sp.active, u.name
                      FROM staff_post sp JOIN app_user u ON u.id = sp.user_id
                     ORDER BY sp.post_code, u.id`);
  return {
    items: rows.map((r) => ({ userId: r.user_id, name: r.name, postCode: r.post_code, title: r.title, category: CATEGORY_TEXT[r.post_code] || r.post_code, active: !!r.active })),
  };
});

/** 村委负责人：手动分派（必须校验岗位授权） */
R('POST', '/api/v1/orders/:no/assign', ['village', 'town'], (ctx) => {
  const o = getOrder(ctx.params.no);
  if (!o) throw notFound('工单不存在');
  assertOrderWorker(ctx.actor, o);
  assertNoPendingHandoff(o);
  if (latestHandoff(o.no)?.status === 'accepted') throw conflict('镇级签收后不能使用村级重派操作');
  if (['done', 'terminated'].includes(o.platform_state)) throw conflict('工单已结束');
  const { userId, reason } = ctx.body;
  if (!userId) throw bad('缺少被分派人');

  const target = get('SELECT * FROM app_user WHERE id = ? AND status = ?', userId, 'active');
  if (!target) throw notFound('人员不存在或已停用');

  // 跨村分派：只有镇级可跨村；本村工作人员只能派给同村
  const actorVillage = ctx.actor.village || '三台庄村';
  const targetVillage = target.village || '三台庄村';
  if (ctx.actor.role !== 'town' && targetVillage !== actorVillage) {
    throw forbidden('不能把本村工单分派给其他村的工作人员');
  }

  const category = categoryOf(o);
  const post = get('SELECT * FROM staff_post WHERE user_id = ? AND post_code = ? AND active = 1', userId, category);
  if (!post) throw forbidden(`该人员没有「${CATEGORY_TEXT[category] || category}」岗位授权，不能分派此事项`);

  const prev = o.assignee_id;
  tx(() => {
    touchOrder(o.no, { assignee_id: target.id, assignee_name: target.name, assignment_state: 'assigned' });
    run(`INSERT INTO assignment_log(id,order_no,action,from_user,to_user,reason,actor,at)
         VALUES(?,?,?,?,?,?,?,?)`,
      nextNo('AL'), o.no, prev ? 'reassign' : 'manual', prev || null, target.id, reason || null, ctx.actor.id, now());
    // 审计已写入 assignment_log，order_event 的表级 CHECK 不含 assigned 类型
  });
  return { orderNo: o.no, assigneeId: target.id, assignee: target.name, category, assignmentState: 'assigned' };
});

/** 代办员拒接/退回：回到待分派 */
R('POST', '/api/v1/orders/:no/categorize', ['village', 'town'], (ctx) => {
  const o = getOrder(ctx.params.no);
  if (!o) throw notFound('工单不存在');
  assertOrderWorker(ctx.actor, o);
  assertNoPendingHandoff(o);
  if (['done', 'terminated'].includes(o.platform_state)) throw conflict('工单已结束，不能重新归类');
  const { category, reason } = ctx.body;
  const ALLOW = ['social', 'medical', 'civil', 'health', 'life', 'general'];
  if (!ALLOW.includes(category)) throw bad('类别不合法');
  if (!reason || !String(reason).trim()) throw bad('重新归类必须填写原因');
  run('UPDATE service_order SET category = ?, updated_at = ? WHERE no = ?', category, now(), o.no);
  run(`INSERT INTO assignment_log(id,order_no,action,from_user,to_user,reason,actor,at)
       VALUES(?,?,?,?,?,?,?,?)`, nextNo('AL'), o.no, 'manual', null, null,
    `人工归类为 ${CATEGORY_TEXT[category] || category}：${String(reason).trim()}`, ctx.actor.id, now());
  return { orderNo: o.no, category, assignmentState: o.assignment_state || 'pending_assignment' };
});

R('POST', '/api/v1/orders/:no/refuse', ['agent', 'village', 'doctor', 'nurse'], (ctx) => {
  const o = getOrder(ctx.params.no);
  if (!o) throw notFound('工单不存在');
  assertOrderAccess(ctx.actor, o);
  assertNoPendingHandoff(o);
  if (latestHandoff(o.no)?.status === 'accepted') throw conflict('镇级签收后不能使用村级退派操作');
  if (['done', 'terminated'].includes(o.platform_state)) throw conflict('工单已结束');
  if (o.assignee_id !== ctx.actor.id && !['village', 'town'].includes(ctx.actor.role)) {
    throw forbidden('只能退回派给自己的工单');
  }
  if (!ctx.body.reason) throw bad('必须填写退回原因');

  tx(() => {
    touchOrder(o.no, { assignee_id: null, assignee_name: null, assignment_state: 'pending_assignment' });
    run(`INSERT INTO assignment_log(id,order_no,action,from_user,to_user,reason,actor,at)
         VALUES(?,?,?,?,?,?,?,?)`,
      nextNo('AL'), o.no, 'refuse', o.assignee_id || null, null, ctx.body.reason, ctx.actor.id, now());
  });
  return { orderNo: o.no, assignmentState: 'pending_assignment' };
});

/** 可接单人员（按事项类别查岗位与值班） */
R('GET', '/api/v1/orders/:no/candidates', ['village', 'town'], (ctx) => {
  const o = getOrder(ctx.params.no);
  if (!o) throw notFound('工单不存在');
  assertOrderAccess(ctx.actor, o);
  const category = categoryOf(o);
  const items = postHolders(category).filter((h) => h.onDuty && staffCanServeVillage(getUser(h.userId), o.elder_id));
  return { orderNo: o.no, category, items, note: items.length ? null : '当前无对应岗位在岗人员' };
});

// ================= R17.2 家庭圈 / 责任团队 / 授权申请 / 演示控制台 =================

const CARE_ROLE_LABEL = {
  doctor: '责任村医', nurse: '责任护理员', village_agent: '村委代办员', emergency: '紧急联络值班',
};

function assertElderOrAuthorizedFamily(actor, elderId, scopeCode = 'ELDER_PROFILE') {
  if (actor.role === 'elder') {
    if (actor.elder_id !== elderId) throw forbidden('只能查看本人家庭关系');
    return;
  }
  if (actor.role === 'family') {
    assertElderScope(actor, elderId, scopeCode);
    return;
  }
  if (['village', 'agent', 'doctor', 'nurse', 'town'].includes(actor.role)) {
    assertElderAccess(actor, elderId, 'view_basic');
    return;
  }
  throw forbidden('无权查看');
}

R('GET', '/api/v1/family/circle', ['elder', 'family', 'village', 'agent'], (ctx) => {
  const elderId = ctx.query.elderId || ctx.actor.elder_id;
  if (!elderId) throw bad('缺少老人档案');
  assertElderOrAuthorizedFamily(ctx.actor, elderId);
  const elder = get('SELECT id, name, birth_year AS birthYear, village, group_name AS groupName, living FROM elder WHERE id=?', elderId);
  if (!elder) throw notFound('老人不存在');
  const contacts = all(`SELECT c.id, c.name, c.relation, c.phone_mask AS phoneMask, c.user_id AS userId,
      c.is_primary AS isPrimary, c.verified,
      a.status AS authStatus, a.valid_to AS validTo, a.id AS authId, a.scope
    FROM contact_relation c
    LEFT JOIN family_authorization a ON a.elder_id=c.elder_id AND a.user_id=c.user_id
    WHERE c.elder_id=? ORDER BY c.is_primary DESC, c.name`, elderId).map((row) => ({
    id: row.id,
    name: row.name,
    relation: row.relation,
      phoneMask: ctx.actor.role !== 'family' || row.userId === ctx.actor.id ? row.phoneMask : null,
      userId: ctx.actor.role !== 'family' || row.userId === ctx.actor.id ? row.userId : null,
    primary: !!row.isPrimary,
    verified: !!row.verified,
    authStatus: row.authStatus || (row.userId ? 'none' : 'unbound'),
    validTo: row.validTo || null,
      scopes: row.authId && (ctx.actor.role !== 'family' || row.userId === ctx.actor.id) ? scopesOfAuth(row.authId, row.scope) : [],
  }));
  const team = all(`SELECT t.id, t.service_role AS serviceRole, t.title, u.id AS staffId, u.name AS staffName, u.role, u.org
    FROM care_team t JOIN app_user u ON u.id=t.staff_id
    WHERE t.elder_id=? AND t.status='active' ORDER BY t.service_role, u.name`, elderId)
    .map((row) => ({
      id: row.id,
      serviceRole: row.serviceRole,
      title: row.title || CARE_ROLE_LABEL[row.serviceRole] || row.serviceRole,
      staffId: row.staffId,
      staffName: row.staffName,
      role: row.role,
      org: row.org,
    }));
  return { elder, members: contacts, careTeam: team };
});

R('GET', '/api/v1/care-team', ['elder', 'family', 'village', 'agent', 'doctor', 'nurse'], (ctx) => {
  const elderId = ctx.query.elderId || ctx.actor.elder_id;
  if (!elderId) throw bad('缺少老人档案');
  const assigned = ['doctor','nurse'].includes(ctx.actor.role) && staffCanServeVillage(ctx.actor, elderId) &&
    get("SELECT 1 FROM care_team WHERE elder_id=? AND staff_id=? AND status='active'", elderId, ctx.actor.id);
  if (!assigned) assertElderOrAuthorizedFamily(ctx.actor, elderId);
  return {
    elderId,
    items: all(`SELECT t.id, t.service_role AS serviceRole, t.title, u.id AS staffId, u.name AS staffName, u.role, u.org
      FROM care_team t JOIN app_user u ON u.id=t.staff_id
      WHERE t.elder_id=? AND t.status='active' ORDER BY t.service_role`, elderId),
  };
});

const SUPPORTED_RESPONSIBILITY = { doctor: ['doctor'], nurse: ['nurse'], village_agent: ['village','agent'] };

R('GET', '/api/v1/care-team/:elderId/candidates', ['village'], ({ actor, params }) => {
  if (!staffCanServeVillage(actor, params.elderId)) throw forbidden('不在本村服务范围内');
  const items = all(`SELECT id,name,role FROM app_user WHERE village=? AND status='active'
      AND role IN ('doctor','nurse','village','agent') ORDER BY role,name`, actor.village);
  return { items };
});

const familyInviteHash = token => createHash('sha256').update(token).digest('hex');
R('GET', '/api/v1/family/links', ['elder','family'], ({ actor }) => {
  const owner = actor.role === 'elder';
  const subject = owner ? actor.elder_id : actor.id;
  const where = owner ? 'i.elder_id=?' : 'i.family_id=?';
  const items = all(`SELECT i.id,i.elder_id AS elderId,i.relation,i.state,i.expires_at AS expiresAt,
      e.name AS elderName,u.name AS familyName
      FROM family_link_invite i JOIN elder e ON e.id=i.elder_id LEFT JOIN app_user u ON u.id=i.family_id
      WHERE ${where} ORDER BY i.created_at DESC LIMIT 50`, subject || '');
  const linked = owner ? [] : all(`SELECT DISTINCT e.id AS elderId,e.name AS elderName,c.relation
    FROM contact_relation c JOIN elder e ON e.id=c.elder_id WHERE c.user_id=? AND c.verified=1 ORDER BY e.name`, actor.id);
  return { items, linked };
});

R('POST', '/api/v1/family/links', ['elder'], ({ actor, body }) => {
  if (!actor.elder_id) throw forbidden('账号未绑定老人档案');
  const relation = String(body.relation || '').trim();
  if (!['子女','配偶','孙辈','亲属','其他照护联系人'].includes(relation)) throw bad('请选择关系');
  const id = nextNo('FL');
  const code = randomBytes(9).toString('base64url');
  const at = now();
  run(`INSERT INTO family_link_invite(id,elder_id,token_hash,relation,owner_id,state,created_at,expires_at)
    VALUES(?,?,?,?,?,'issued',?,?)`, id, actor.elder_id, familyInviteHash(code), relation, actor.id, at, at + 86400_000);
  return { id, code, expiresAt: at + 86400_000 };
});

R('POST', '/api/v1/family/links/claim', ['family'], ({ actor, body }) => {
  const code = String(body.code || '').trim();
  if (!/^[A-Za-z0-9_-]{12}$/.test(code)) throw bad('请核对邀请码');
  const invite = get('SELECT * FROM family_link_invite WHERE token_hash=?', familyInviteHash(code));
  if (!invite || invite.expires_at <= now()) throw bad('邀请码无效或已过期');
  if (invite.state === 'claimed' && invite.family_id === actor.id) return { id: invite.id, state: 'claimed' };
  if (invite.state !== 'issued') throw conflict('邀请码已使用');
  if (get('SELECT 1 FROM contact_relation WHERE elder_id=? AND user_id=? AND verified=1', invite.elder_id, actor.id)) {
    throw conflict('您已与这位老人建立家属关系');
  }
  tx(() => {
    const changed = run("UPDATE family_link_invite SET state='claimed',family_id=?,claimed_at=? WHERE id=? AND state='issued' AND expires_at>?",
      actor.id, now(), invite.id, now());
    if (!changed.changes) throw conflict('邀请码已使用或过期');
    notifyInApp(invite.owner_id, 'family_link_request', invite.id);
  });
  return { id: invite.id, state: 'claimed' };
});

R('POST', '/api/v1/family/links/:id/decide', ['elder'], ({ actor, params, body }) => {
  if (!['confirm','reject'].includes(body.decision)) throw bad('请选择确认或拒绝');
  const row = get('SELECT * FROM family_link_invite WHERE id=? AND elder_id=? AND owner_id=?', params.id, actor.elder_id || '', actor.id);
  if (!row) throw notFound('没有这条关系申请');
  if (row.state !== 'claimed') throw conflict('该关系申请已处理');
  const family = getUser(row.family_id);
  if (!family || family.status !== 'active' || family.role !== 'family') throw conflict('家属账号目前不可用');
  const state = body.decision === 'confirm' ? 'confirmed' : 'rejected';
  tx(() => {
    if (!run("UPDATE family_link_invite SET state=?,decided_at=? WHERE id=? AND state='claimed'", state, now(), row.id).changes) {
      throw conflict('申请已处理');
    }
    if (state === 'confirmed') {
      const existing = get('SELECT id FROM contact_relation WHERE elder_id=? AND user_id=? ORDER BY verified DESC LIMIT 1', row.elder_id, family.id);
      if (existing) run('UPDATE contact_relation SET verified=1 WHERE id=?', existing.id);
      else run(`INSERT INTO contact_relation(id,elder_id,name,phone_mask,relation,user_id,is_primary,verified,created_at)
        VALUES(?,?,?,?,?,?,0,1,?)`, nextNo('CR'), row.elder_id, family.name, family.phone.replace(/^(\d{3})\d{4}(\d{4})$/, '$1****$2'), row.relation, family.id, now());
    }
    notifyInApp(family.id, 'family_link_decided', row.id);
  });
  return { id: row.id, state };
});

R('GET', '/api/v1/care/today', ['elder','family'], ({ actor, query }) => {
  const elderId = actor.role === 'elder' ? actor.elder_id : query.elderId;
  if (!elderId) throw bad('请选择服务对象');
  if (actor.role === 'family') assertElderScope(actor, elderId, 'HEALTH_VIEW');
  const elder = get('SELECT id,name FROM elder WHERE id=?', elderId);
  if (!elder) throw notFound('未找到服务对象');
  const canReadConsult = actor.role === 'elder' || authorizedItem(grantedScopes(actor.id, elderId), 'TEL_CONSULT');
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format();
  const appointments = canReadConsult ? all(`SELECT a.appointment_no AS no,a.status,s.slot_date AS date,s.start_time AS startTime,
    d.name AS doctorName FROM consult_appointment a JOIN consult_slot s ON s.id=a.slot_id JOIN app_user d ON d.id=a.doctor_id
    WHERE a.elder_id=? AND a.status IN ('pending','confirmed') AND s.slot_date>=? ORDER BY s.slot_date,s.start_time LIMIT 30`, elderId, today) : [];
  const reminderCount = canReadConsult ? get(`SELECT COUNT(*) AS n FROM consult_followup f JOIN consult_appointment a ON a.appointment_no=f.appointment_no
    WHERE a.elder_id=? AND f.reminder_time IS NOT NULL AND f.prescription_until>=?`, elderId,today).n : 0;
  const checkin = get('SELECT id,service_day AS day,note,recorded_at AS recordedAt FROM care_checkin WHERE elder_id=? AND service_day=?',elderId,today);
  return { elder, appointments, reminderCount, today, checkin };
});

R('POST','/api/v1/care/checkin',['elder'],({actor,body})=>{
  if (!actor.elder_id) throw forbidden('账号未绑定老人档案');
  const note = String(body.note||'').trim();
  if (note.length>140) throw bad('留言限 140 字');
  const day = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format();
  return tx(()=>{
    const existing = get('SELECT id FROM care_checkin WHERE elder_id=? AND service_day=?',actor.elder_id,day);
    if (existing) return existing;
    const id = nextNo('CHK');
    run('INSERT INTO care_checkin(id,elder_id,actor_id,service_day,note,recorded_at) VALUES(?,?,?,?,?,?)',
      id,actor.elder_id,actor.id,day,note||null,now());
    for (const family of householdUsers(actor.elder_id,s=>s.includes('HEALTH_VIEW'))) notifyInApp(family.id,'care_checkin',id);
    return {id};
  });
});

R('GET','/api/v1/care/checkin/:id',['elder','family'],({actor,params})=>{
  const row = get(`SELECT c.id,c.elder_id AS elderId,c.service_day AS day,c.note,c.recorded_at AS recordedAt,e.name AS elderName
    FROM care_checkin c JOIN elder e ON e.id=c.elder_id WHERE c.id=?`,params.id);
  if (!row) throw notFound('没有这条报平安记录');
  if (actor.role==='family') assertElderScope(actor,row.elderId,'HEALTH_VIEW');
  else if (row.elderId!==actor.elder_id) throw forbidden('只能查看自己的记录');
  return row;
});

R('POST', '/api/v1/care-team/:elderId/assign', ['village'], ({ actor, params, body }) => {
  const elderId = params.elderId;
  if (!staffCanServeVillage(actor, elderId)) throw forbidden('不在本村服务范围内');
  const { serviceRole, staffId } = body;
  if (!Object.hasOwn(SUPPORTED_RESPONSIBILITY, serviceRole)) throw bad('请选择责任岗位');
  const worker = getUser(staffId || '');
  if (!worker || worker.status !== 'active' || worker.village !== actor.village ||
      !SUPPORTED_RESPONSIBILITY[serviceRole].includes(worker.role)) throw forbidden('请选择本村具备对应岗位的在册人员');
  const reason = String(body.reason || '').trim();
  if (!reason || reason.length > 300) throw bad('请填写 300 字以内的变更理由');
  return tx(() => {
    const at = now();
    const previous = all("SELECT staff_id FROM care_team WHERE elder_id=? AND service_role=? AND status='active'", elderId, serviceRole);
    if (previous.length === 1 && previous[0].staff_id === staffId) return { elderId, staffId, serviceRole, unchanged: true };
    run("UPDATE care_team SET status='ended' WHERE elder_id=? AND service_role=? AND status='active'", elderId, serviceRole);
    run(`INSERT INTO care_team(id,elder_id,staff_id,service_role,title,status,created_at) VALUES(?,?,?,?,?,'active',?)
      ON CONFLICT(elder_id,staff_id,service_role) DO UPDATE SET status='active',title=excluded.title,created_at=excluded.created_at`,
      nextNo('CT'), elderId, staffId, serviceRole, CARE_ROLE_LABEL[serviceRole], at);
    run(`INSERT INTO care_team_assignment_log(id,elder_id,service_role,previous_staff_id,staff_id,actor_id,reason,at)
      VALUES(?,?,?,?,?,?,?,?)`, nextNo('CTA'), elderId, serviceRole, previous[0]?.staff_id || null, staffId, actor.id, reason, at);
    return { elderId, staffId, serviceRole };
  });
});

R('POST', '/api/v1/authorizations/request', ['family'], (ctx) => {
  const elderId = ctx.body.elderId;
  const scopes = normalizeGrantScopes(ctx.body.scopes || ['CONSULT_ASSIST']);
  const note = String(ctx.body.note || '').trim().slice(0, 200);
  if (!elderId) throw bad('请选择服务对象');
  const contact = get(`SELECT 1 AS x FROM contact_relation WHERE elder_id=? AND user_id=? AND verified=1`, elderId, ctx.actor.id);
  if (!contact) throw forbidden('需先完成家属关系核验，才能申请授权');
  const pending = get(`SELECT id FROM family_auth_request WHERE elder_id=? AND family_id=? AND status='pending'`, elderId, ctx.actor.id);
  if (pending) return { id: pending.id, status: 'pending', reused: true };
  const id = nextNo('FAR');
  const elderUser = get(`SELECT id FROM app_user WHERE elder_id=? AND role='elder' AND status='active'`, elderId);
  tx(() => {
    run(`INSERT INTO family_auth_request(id,elder_id,family_id,scopes,note,status,created_at)
         VALUES(?,?,?,?,?,'pending',?)`, id, elderId, ctx.actor.id, scopes.join(','), note || null, now());
    if (elderUser) {
      run(`INSERT INTO notification_delivery(id,channel,target,template,ref_no,status,result,created_at)
           VALUES(?,?,?,?,?,'queued',NULL,?)`, nextNo('NTF'), 'inapp', elderUser.id, 'auth_request', id, now());
    }
  });
  return { id, status: 'pending', scopes };
});

R('GET', '/api/v1/authorizations/requests', ['elder', 'family'], (ctx) => {
  const actor = ctx.actor;
  const rows = actor.role === 'elder'
    ? all(`SELECT r.*, u.name AS familyName, e.name AS elderName
        FROM family_auth_request r
        JOIN app_user u ON u.id=r.family_id
        JOIN elder e ON e.id=r.elder_id
        WHERE r.elder_id=? ORDER BY r.created_at DESC LIMIT 50`, actor.elder_id || '')
    : all(`SELECT r.*, u.name AS familyName, e.name AS elderName
        FROM family_auth_request r
        JOIN app_user u ON u.id=r.family_id
        JOIN elder e ON e.id=r.elder_id
        WHERE r.family_id=? ORDER BY r.created_at DESC LIMIT 50`, actor.id);
  return {
    items: rows.map((r) => ({
      id: r.id,
      elderId: r.elder_id,
      elderName: r.elderName,
      familyId: r.family_id,
      familyName: r.familyName,
      scopes: String(r.scopes || '').split(',').filter(Boolean),
      note: r.note,
      status: r.status,
      createdAt: r.created_at,
      decidedAt: r.decided_at,
    })),
  };
});

R('POST', '/api/v1/authorizations/requests/:id/decide', ['elder'], (ctx) => {
  if (!['approve','reject'].includes(ctx.body.decision)) throw bad('请选择同意或拒绝授权');
  const decision = ctx.body.decision === 'reject' ? 'rejected' : 'approved';
  const req = get('SELECT * FROM family_auth_request WHERE id=?', ctx.params.id);
  if (!req) throw notFound('授权申请不存在');
  if (req.elder_id !== ctx.actor.elder_id) throw forbidden('只能处理本人相关的授权申请');
  if (req.status !== 'pending') throw conflict('该申请已处理');
  const requested = normalizeGrantScopes(String(req.scopes || '').split(','));
  const scopes = [...new Set([...grantedScopes(req.family_id, req.elder_id), ...requested])];
  const at = now();
  tx(() => {
    if (!run(`UPDATE family_auth_request SET status=?, decided_at=?, decided_by=? WHERE id=? AND status='pending'`,
      decision, at, ctx.actor.id, req.id).changes) throw conflict('该申请已处理');
    if (decision === 'approved') {
      const contact = get(`SELECT relation FROM contact_relation WHERE elder_id=? AND user_id=? AND verified=1`,
        req.elder_id, req.family_id);
      if (!contact) throw forbidden('家属关系未核验，无法授权');
      const exist = get('SELECT * FROM family_authorization WHERE elder_id=? AND user_id=?', req.elder_id, req.family_id);
      const authId = exist?.id || nextNo('AUTH');
      const validTo = at + 365 * 86400000;
      run(`INSERT INTO family_authorization(id,elder_id,user_id,relation,scope,grant_type,valid_from,valid_to,status,created_at)
           VALUES(?,?,?,?,?,?,?,?,'active',?)
           ON CONFLICT(elder_id,user_id) DO UPDATE SET relation=excluded.relation, scope=excluded.scope,
           grant_type=excluded.grant_type, valid_from=excluded.valid_from, valid_to=excluded.valid_to,
           status='active', revoked_by=NULL, revoked_at=NULL, revoke_reason=NULL`,
        authId, req.elder_id, req.family_id, contact.relation || '亲属', scopes.join(','), 'elder_grant', at, validTo, at);
      run('DELETE FROM family_authorization_scope WHERE auth_id=?', authId);
      for (const code of scopes) run('INSERT INTO family_authorization_scope(auth_id,scope_code) VALUES(?,?)', authId, code);
      logFamilyGrant(authId, 'granted', ctx.actor.id, 'via_request:' + req.id);
    }
    run(`INSERT INTO notification_delivery(id,channel,target,template,ref_no,status,result,created_at)
         VALUES(?,?,?,?,?,'queued',NULL,?)`,
      nextNo('NTF'), 'inapp', req.family_id, decision === 'approved' ? 'auth_granted' : 'auth_rejected', req.id, at);
  });
  return { id: req.id, status: decision };
});

function requireDemo() {
  if (!demoEnabled()) throw forbidden('演示控制台仅在启用的演示环境可用');
}

R('GET', '/api/v1/demo/status', null, () => ({ enabled: demoEnabled() }));

R('POST', '/api/v1/demo/switch', ['elder','family','village','agent','doctor','nurse','town'], ({ body }) => {
  requireDemo();
  const u = getUser(body.userId || '');
  if (!u || u.status !== 'active') throw notFound('演示账号不存在或已停用');
  return { token: TOKENS.issue(u), user: { id: u.id, name: u.name, role: u.role, org: u.org, elderId: u.elder_id } };
});

R('GET', '/api/v1/demo/users', ['elder', 'family', 'village', 'agent', 'doctor', 'nurse', 'town'], (ctx) => {
  requireDemo();
  const role = ctx.query.role || '';
  const q = String(ctx.query.q || '').trim().slice(0, 80);
  const page = Math.max(1, Math.floor(Number(ctx.query.page)) || 1);
  const pageSize = Math.min(50, Math.max(10, Math.floor(Number(ctx.query.pageSize)) || 20));
  const where = [];
  const args = [];
  if (role) { where.push('u.role=?'); args.push(role); }
  if (q) {
    where.push('(u.name LIKE ? OR u.phone LIKE ? OR IFNULL(e.name,\'\') LIKE ?)');
    args.push('%' + q + '%', '%' + q + '%', '%' + q + '%');
  }
  const sqlWhere = where.length ? ' WHERE ' + where.join(' AND ') : '';
  const total = get(`SELECT COUNT(*) AS c FROM app_user u LEFT JOIN elder e ON e.id=u.elder_id` + sqlWhere, ...args).c;
  const items = all(`SELECT u.id, u.name, u.role, u.org, u.village, u.status, u.elder_id AS elderId, e.name AS elderName
      FROM app_user u LEFT JOIN elder e ON e.id=u.elder_id
      ${sqlWhere}
      ORDER BY CASE u.role
        WHEN 'elder' THEN 1 WHEN 'family' THEN 2 WHEN 'doctor' THEN 3 WHEN 'nurse' THEN 4
        WHEN 'village' THEN 5 WHEN 'agent' THEN 6 WHEN 'town' THEN 7 ELSE 9 END, u.name
      LIMIT ? OFFSET ?`, ...args, pageSize, (page - 1) * pageSize);
  return { total, page, pageSize, items };
});

R('GET', '/api/v1/demo/elder-graph', ['elder', 'family', 'village', 'agent', 'doctor', 'nurse', 'town'], (ctx) => {
  requireDemo();
  const elders = all('SELECT id,name,village,group_name AS groupName FROM elder ORDER BY village,name');
  const families = all(`SELECT c.id,c.elder_id AS elderId,c.user_id AS userId,c.name,c.relation,c.verified,
      a.id AS authId,a.status,a.valid_from AS validFrom,a.valid_to AS validTo,a.scope
      FROM contact_relation c LEFT JOIN family_authorization a ON a.elder_id=c.elder_id AND a.user_id=c.user_id
      ORDER BY c.elder_id,c.is_primary DESC,c.name`).map(row => ({
    id: row.id, elderId: row.elderId, userId: row.userId, name: row.name, relation: row.relation, verified: !!row.verified,
    status: !row.authId ? (row.userId ? 'none' : 'unbound') : row.status === 'active' && row.validTo <= now() ? 'expired' : row.status,
    validFrom: row.validFrom, validTo: row.validTo, scopes: row.authId ? scopesOfAuth(row.authId, row.scope) : [],
  }));
  const careTeam = all(`SELECT t.elder_id AS elderId,t.service_role AS serviceRole,t.title,t.status,u.id,u.name,u.role
    FROM care_team t JOIN app_user u ON u.id=t.staff_id ORDER BY t.elder_id,t.service_role,t.created_at`);
  const selected = elders.find(e => e.id === ctx.query.elderId);
  const linked = selected ? {
    orders: all('SELECT no,item_name AS title,platform_state AS state FROM service_order WHERE elder_id=? ORDER BY created_at DESC LIMIT 8', selected.id),
    appointments: all('SELECT appointment_no AS no,status FROM consult_appointment WHERE elder_id=? ORDER BY created_at DESC LIMIT 8', selected.id),
    emergencies: all('SELECT id,status FROM emergency_event WHERE elder_id=? ORDER BY created_at DESC LIMIT 8', selected.id),
  } : null;
  return { elders, selected, families, careTeam, linked };
});

module.exports = { routes, assertElderAccess, audit };
