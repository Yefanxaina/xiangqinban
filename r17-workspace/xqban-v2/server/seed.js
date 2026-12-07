'use strict';
/**
 * 种子数据：用户、老人、政策、医保户与个人记录、示例工单
 * 全部为演示数据，不含任何真实个人信息。
 */
const { tx, run, get, all } = require('./db');
const PW = require('./password');
const { demoEnabled } = require('./demo-mode');

const now = Date.now();
const TOWN_ORG = '南泥湾镇便民服务中心';
const DEMO_HAIYAN_SCOPES = ['ELDER_PROFILE','ORDER_VIEW','ORDER_CREATE','ORDER_MATERIAL','ORDER_CONFIRM','SOCIAL_ASSIST',
  'MEDICAL_ASSIST','CIVIL_ASSIST','AGRI_ASSIST','CONSULT_ASSIST','HEALTH_VIEW','EMERGENCY_NOTICE'];

function seedServiceRoles() {
  for (const [id, phone, name, role, org] of [
    ['U1011', '13800000011', '陈秋兰', 'nurse', '三台庄村照护服务点'],
    ['U1012', '13800000012', '马欣', 'town', TOWN_ORG],
  ]) {
    const inserted = run(`INSERT OR IGNORE INTO app_user(id,phone,name,role,org,village,status,created_at)
                          VALUES(?,?,?,?,?,'三台庄村','active',?)`, id, phone, name, role, org, now);
    if (inserted.changes) {
      run('INSERT INTO auth_account(user_id,password_hash,password_updated_at,failed_count) VALUES(?,?,?,0)',
        id, PW.hashPassword('xqban@2026'), now);
    }
  }
  if (get("SELECT id FROM app_user WHERE id='U1012' AND role='town' AND org=?", TOWN_ORG)) {
    run("INSERT OR IGNORE INTO town_village_scope(org,village) VALUES (?,'三台庄村')", TOWN_ORG);
  }
}

function seed() {
  const has = get('SELECT COUNT(*) AS n FROM app_user');
  if (has && has.n > 0) return { seeded: false };

  tx(() => {
    const users = [
      ['U1001', '13800000001', '张桂英', 'elder', '三台庄村二组'],
      ['U1002', '13800000002', '刘小军', 'agent', '三台庄村委'],
      ['U1003', '13800000003', '王会计', 'village', '三台庄村委'],
      ['U1004', '13800000004', '张海燕', 'family', '延安市宝塔区'],
      ['U1005', '13800000005', '李建国', 'doctor', '三台庄村卫生室'],
      ['U1006', '13800000006', '邓小军', 'doctor', '南泥湾镇卫生院'],
      ['U1009', '13800000009', '赵春梅', 'village', '三台庄村卫生室'],
      ['U2001', '13800000010', '刘桂兰', 'village', '柳林村便民服务点'],
      ['U1007', '13800000007', '李长顺', 'village', '三台庄村村委会'],
      ['U1008', '13800000008', '赵德海', 'village', '三台庄村党支部'],
    ];
    users.forEach((u) => run(
      'INSERT INTO app_user(id,phone,name,role,org,elder_id,status,created_at) VALUES(?,?,?,?,?,?,?,?)',
      u[0], u[1], u[2], u[3], u[4], u[3] === 'elder' ? 'SQ1001' : null, 'active', now,
    ));

    const elders = [
      ['SQ1001', '张桂英', '610629********2972', '女', 1948, '三台庄村', '二组', '独居', '高血压', 0, '138****0001'],
      ['SQ1002', '马改过', '610629********3272', '女', 1958, '三台庄村', '四组', '与老伴同住', '冠心病', 0, '150****2805'],
      ['SQ1003', '王润生', '610629********3811', '男', 1937, '三台庄村', '二组', '与老伴同住', '高血压', 1, '180****6196'],
    ];
    elders.forEach((e) => run(
      `INSERT INTO elder(id,name,id_card_hash,id_card_mask,gender,birth_year,village,group_name,living,chronic,bedridden,phone_mask,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      e[0], e[1], 'hash_' + e[0], e[2], e[3], e[4], e[5], e[6], e[7], e[8], e[9], e[10], now,
    ));

    // 家属授权：张海燕 可查看基础+代办
    run(`INSERT INTO family_authorization(id,elder_id,user_id,relation,scope,grant_type,valid_from,valid_to,status,created_at)
         VALUES(?,?,?,?,?,?,?,?,?,?)`,
      'AUTH1', 'SQ1001', 'U1004', '女儿', DEMO_HAIYAN_SCOPES.join(','), 'elder_grant',
      now - 86400000, now + 365 * 86400000, 'active', now);

    // 密码（演示口令统一为 xqban@2026；老人可用验证码登录，也给了演示口令）
    const pwd = PW.hashPassword('xqban@2026');
    users.forEach((u) => run(
      'INSERT INTO auth_account(user_id,password_hash,password_updated_at,failed_count) VALUES(?,?,?,0)',
      u[0], pwd, now,
    ));
    seedServiceRoles();
    run("UPDATE app_user SET village = '柳林村' WHERE id = 'U2001'");

    // 联系人关系（家属/紧急联系人）
    run(`INSERT INTO contact_relation(id,elder_id,name,phone_mask,relation,user_id,is_primary,verified,created_at)
         VALUES(?,?,?,?,?,?,?,?,?)`, 'CR1', 'SQ1001', '张海燕', '136****2210', '女儿', 'U1004', 1, 1, now);
    run(`INSERT INTO contact_relation(id,elder_id,name,phone_mask,relation,user_id,is_primary,verified,created_at)
         VALUES(?,?,?,?,?,?,?,?,?)`, 'CR2', 'SQ1001', '张建国', '139****8832', '儿子', null, 0, 1, now);
    run(`INSERT INTO contact_relation(id,elder_id,name,phone_mask,relation,user_id,is_primary,verified,created_at)
         VALUES(?,?,?,?,?,?,?,?,?)`, 'CR3', 'SQ1002', '马小军', '137****4412', '儿子', null, 1, 1, now);

    // 值班与在岗状态
    const today = new Date().toISOString().slice(0, 10);
    run(`INSERT INTO staff_duty_schedule(id,user_id,role,date,shift,start_at,end_at) VALUES(?,?,?,?,?,?,?)`,
      'DS1', 'U1005', 'doctor', today, 'day', now - 3600000, now + 8 * 3600000);
    run(`INSERT INTO staff_duty_schedule(id,user_id,role,date,shift,start_at,end_at) VALUES(?,?,?,?,?,?,?)`,
      'DS2', 'U1003', 'village', today, 'day', now - 3600000, now + 8 * 3600000);
    run(`INSERT INTO staff_availability(user_id,status,updated_at) VALUES(?,?,?)`, 'U1005', 'available', now);
    run(`INSERT INTO staff_availability(user_id,status,updated_at) VALUES(?,?,?)`, 'U1002', 'busy', now);

    // 第二位村医：今日值班但忙线（用于验证匹配排除忙线）
    run(`INSERT INTO staff_duty_schedule(id,user_id,role,date,shift,start_at,end_at) VALUES(?,?,?,?,?,?,?)`,
      'DS3', 'U1006', 'doctor', today, 'day', now - 3600000, now + 8 * 3600000);
    run(`INSERT INTO staff_availability(user_id,status,updated_at) VALUES(?,?,?)`, 'U1006', 'busy', now);

    // 服务事项 → 联系人匹配规则
    [
      ['SCR1', 'DEMO_CLINIC', 'doctor', 'on_duty', 10],
      ['SCR2', 'DEMO_FAMILY', 'family', 'relation', 20],
      ['SCR3', 'DEMO_CERT', 'village', 'item_owner', 30],
      ['SCR4', 'DEMO_RESCUE', 'emergency', 'multi', 5],
    ].forEach(([id, item, target, required, pri]) => run(
      'INSERT INTO service_contact_rule(id,item_code,target,required,priority) VALUES(?,?,?,?,?)',
      id, item, target, required, pri,
    ));

    // 岗位授权：王会计=社保+综合受理；赵春梅=医保；民政暂无人（用于待分派演示）
    run("INSERT INTO staff_post(id,user_id,post_code,title,active) VALUES('SP1','U1003','social','社保联络员',1)");
    run("INSERT INTO staff_post(id,user_id,post_code,title,active) VALUES('SP2','U1003','general','综合受理员',1)");
    run("INSERT INTO staff_post(id,user_id,post_code,title,active) VALUES('SP3','U1009','medical','医保联络员',1)");
    run("INSERT INTO staff_post(id,user_id,post_code,title,active) VALUES('SP4','U1005','health','卫生室接诊',1)");

    // 事项目录（六入口）
    const ITEMS = [
      ['TEL_CONSULT', '远程问诊预约', 'health', '预约', '身份证', '村卫生室签约服务（以当地现行规定为准）', 2],
      ['SOCIAL_CERT', '养老待遇资格认证协助', 'social', '材料预审', '身份证,社保卡', '以宝塔区人社局现行规定为准', 24],
      ['MED_ENROLL', '医保参保咨询', 'medical', '线上咨询', '身份证', '以宝塔区医保局现行规定为准', 24],
      ['MED_REIMB', '医保报销协助', 'medical', '材料预审', '身份证,医保卡,发票', '以宝塔区医保局现行规定为准', 48],
      ['OLD_SUBSIDY', '高龄补贴申请协助', 'civil', '材料预审', '身份证,户口本,银行卡', '以民政/老龄部门现行规定为准', 48],
      ['AGRI_SUBSIDY', '惠农补贴咨询', 'life', '线上咨询', '身份证,一卡通', '以农业农村部门现行规定为准', 48],
      ['IND_TECH', '产业技术需求登记', 'general', '转交部门', '身份证,经营主体证明', '以镇农业服务中心口径为准', 72],
    ];
    ITEMS.forEach(([code, name, cat, ch, mat, src, sla]) => run(
      'INSERT OR IGNORE INTO service_item(code,name,category,channel,materials,source,sla_hours,active) VALUES(?,?,?,?,?,?,?,1)',
      code, name, cat, ch, mat, src, sla,
    ));
    [['TEL_CONSULT', 'health'], ['SOCIAL_CERT', 'social'], ['MED_ENROLL', 'medical'],
      ['MED_REIMB', 'medical'], ['OLD_SUBSIDY', 'civil'], ['AGRI_SUBSIDY', 'life'],
      ['IND_TECH', 'general']].forEach(([item, post]) => run(
      'INSERT OR IGNORE INTO service_post_mapping(item_code,post_code,priority) VALUES(?,?,100)', item, post,
    ));

    // 紧急管理责任人
    run("INSERT INTO emergency_manager(user_id,title,channel) VALUES('U1007','村长','sms')");
    run("INSERT INTO emergency_manager(user_id,title,channel) VALUES('U1008','村支书','sms')");

    // 政策
    run(`INSERT INTO policy(id,code,title,source_org,region_code,target_group,status,effective_from,effective_to,version,owner_user,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
      'P1', 'MED-2027-01', '2027 年度城乡居民基本医疗保险参保缴费公告', '宝塔区医疗保障局（演示）',
      '610602-南泥湾镇-三台庄村', '全体村民', 'published', now - 86400000 * 10, now + 86400000 * 300, 'v1', 'U1003', now);

    // 医保台账：一户三人
    run(`INSERT INTO insurance_household(id,household_no,village,group_name,year,head_elder_id,member_total,status,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?)`,
      'H1', 'H-0207', '三台庄村', '二组', 2027, 'SQ1001', 3, 'open', now);
    run(`INSERT INTO insurance_person_record(id,household_id,elder_id,person_name,year,insure_type,conclusion_code,updated_at)
         VALUES(?,?,?,?,?,?,?,?)`, 'R1', 'H1', 'SQ1001', '张桂英', 2027, 'unknown', null, now);
    run(`INSERT INTO insurance_person_record(id,household_id,elder_id,person_name,year,insure_type,conclusion_code,updated_at)
         VALUES(?,?,?,?,?,?,?,?)`, 'R2', 'H1', 'SQ1002', '马改过', 2027, 'unknown', null, now);
    run(`INSERT INTO insurance_person_record(id,household_id,elder_id,person_name,year,insure_type,conclusion_code,updated_at)
         VALUES(?,?,?,?,?,?,?,?)`, 'R3', 'H1', 'SQ1003', '王润生', 2027, 'unknown', null, now);
  });

  return { seeded: true };
}

/**
 * 每次启动刷新"今日值班"，避免演示数据因时间推移而过期
 * （seed 只在空库时执行，值班表需要按当天重算）
 */
function refreshDuty() {
  const today = new Date().toISOString().slice(0, 10);
  // 值班覆盖整天：避免晚上 22 点后"今日值班"因 8 小时班次过期而消失
  const dayStart = new Date(today + 'T00:00:00').getTime();
  const dayEnd = new Date(today + 'T23:59:59').getTime();
  tx(() => {
    // 按日期与固定 id 双条件清理，避免跨天时 id 主键冲突
    run("DELETE FROM staff_duty_schedule WHERE date = ? OR id IN ('DS1','DS2','DS3','DS4')", today);
    const rows = [
      ['DS1', 'U1005', 'doctor', 'day', dayStart, dayEnd],
      ['DS2', 'U1003', 'village', 'day', dayStart, dayEnd],
      ['DS3', 'U1006', 'doctor', 'day', dayStart, dayEnd],
      ['DS4', 'U1009', 'village', 'day', dayStart, dayEnd],
    ];
    rows.forEach(([id, uid, role, shift, start, end]) => run(
      'INSERT INTO staff_duty_schedule(id,user_id,role,date,shift,start_at,end_at) VALUES(?,?,?,?,?,?,?)',
      id, uid, role, today, shift, start, end,
    ));
    run("INSERT OR REPLACE INTO staff_availability(user_id,status,updated_at) VALUES('U1005','available',?)", now);
    run("INSERT OR REPLACE INTO staff_availability(user_id,status,updated_at) VALUES('U1006','busy',?)", now);
    run("INSERT OR REPLACE INTO staff_availability(user_id,status,updated_at) VALUES('U1002','busy',?)", now);
    run("INSERT OR REPLACE INTO staff_availability(user_id,status,updated_at) VALUES('U1003','available',?)", now);
    run("INSERT OR REPLACE INTO staff_availability(user_id,status,updated_at) VALUES('U1009','available',?)", now);
  });
}

/**
 * 老库补数据：联系人、服务规则（只在缺失时补，不动已有数据）
 */
function ensureDemoData() {
  if (!demoEnabled()) return;
  // 时段在末尾统一生成
  tx(() => {
    seedServiceRoles();
    // 老库补齐第二位村医（忙线场景需要）
    if (!get("SELECT 1 AS x FROM app_user WHERE id = 'U1006'")) {
      run("INSERT INTO app_user(id,phone,name,role,org,elder_id,status,created_at) VALUES('U1006','13800000006','邓小军','doctor','南泥湾镇卫生院',NULL,'active',?)", now);
    }
    // 事项目录（六入口）
    const ITEMS = [
      ['TEL_CONSULT', '远程问诊预约', 'health', '预约', '身份证', '村卫生室签约服务（以当地现行规定为准）', 2],
      ['SOCIAL_CERT', '养老待遇资格认证协助', 'social', '材料预审', '身份证,社保卡', '以宝塔区人社局现行规定为准', 24],
      ['MED_ENROLL', '医保参保咨询', 'medical', '线上咨询', '身份证', '以宝塔区医保局现行规定为准', 24],
      ['MED_REIMB', '医保报销协助', 'medical', '材料预审', '身份证,医保卡,发票', '以宝塔区医保局现行规定为准', 48],
      ['OLD_SUBSIDY', '高龄补贴申请协助', 'civil', '材料预审', '身份证,户口本,银行卡', '以民政/老龄部门现行规定为准', 48],
      ['AGRI_SUBSIDY', '惠农补贴咨询', 'life', '线上咨询', '身份证,一卡通', '以农业农村部门现行规定为准', 48],
      ['IND_TECH', '产业技术需求登记', 'general', '转交部门', '身份证,经营主体证明', '以镇农业服务中心口径为准', 72],
    ];
    ITEMS.forEach(([code, name, cat, ch, mat, src, sla]) => run(
      'INSERT OR IGNORE INTO service_item(code,name,category,channel,materials,source,sla_hours,active) VALUES(?,?,?,?,?,?,?,1)',
      code, name, cat, ch, mat, src, sla,
    ));
    [['TEL_CONSULT', 'health'], ['SOCIAL_CERT', 'social'], ['MED_ENROLL', 'medical'],
      ['MED_REIMB', 'medical'], ['OLD_SUBSIDY', 'civil'], ['AGRI_SUBSIDY', 'life'],
      ['IND_TECH', 'general']].forEach(([item, post]) => run(
      'INSERT OR IGNORE INTO service_post_mapping(item_code,post_code,priority) VALUES(?,?,100)', item, post,
    ));

    // 邻村人员（用于跨村分派 403 校验）
    if (!get("SELECT 1 AS x FROM app_user WHERE id = 'U2001'")) {
      run("INSERT INTO app_user(id,phone,name,role,org,elder_id,village,status,created_at) VALUES('U2001','13800000010','刘桂兰','village','柳林村便民服务点',NULL,'柳林村','active',?)", now);
      run('INSERT INTO auth_account(user_id,password_hash,password_updated_at,failed_count) VALUES(?,?,?,0)', 'U2001', PW.hashPassword('xqban@2026'), now);
    }
    run("UPDATE app_user SET village='柳林村' WHERE id='U2001'");

    // 医保联络员账号
    if (!get("SELECT 1 AS x FROM app_user WHERE id = 'U1009'")) {
      run("INSERT INTO app_user(id,phone,name,role,org,elder_id,status,created_at) VALUES('U1009','13800000009','赵春梅','village','三台庄村卫生室',NULL,'active',?)", now);
    }
    if (!get("SELECT 1 AS x FROM auth_account WHERE user_id = 'U1009'")) {
      run('INSERT INTO auth_account(user_id,password_hash,password_updated_at,failed_count) VALUES(?,?,?,0)', 'U1009', PW.hashPassword('xqban@2026'), now);
    }
    // 岗位授权（缺失才补）
    [['SP1', 'U1003', 'social', '社保联络员'],
     ['SP2', 'U1003', 'general', '综合受理员'],
     ['SP3', 'U1009', 'medical', '医保联络员'],
     ['SP4', 'U1005', 'health', '卫生室接诊']].forEach(([id, uid, code, title]) => {
      if (!get('SELECT 1 AS x FROM staff_post WHERE user_id = ? AND post_code = ?', uid, code)) {
        run('INSERT INTO staff_post(id,user_id,post_code,title,active) VALUES(?,?,?,?,1)', id, uid, code, title);
      }
    });
    // 值班：赵春梅今日值班
    if (!get("SELECT 1 AS x FROM staff_duty_schedule WHERE user_id = 'U1009' AND date = ?", new Date().toISOString().slice(0, 10))) {
      run("INSERT INTO staff_duty_schedule(id,user_id,role,date,shift,start_at,end_at) VALUES('DS4','U1009','village',?, 'day', ?, ?)",
        new Date().toISOString().slice(0, 10), now - 3600000, now + 8 * 3600000);
    }

    // 紧急管理责任人账号
    [['U1007', '13800000007', '李长顺', '三台庄村村委会', '村长'],
     ['U1008', '13800000008', '赵德海', '三台庄村党支部', '村支书']].forEach(([id, phone, name, org, title]) => {
      if (!get('SELECT 1 AS x FROM app_user WHERE id = ?', id)) {
        run("INSERT INTO app_user(id,phone,name,role,org,elder_id,status,created_at) VALUES(?,?,?,'village',?,NULL,'active',?)", id, phone, name, org, now);
      }
      if (!get('SELECT 1 AS x FROM auth_account WHERE user_id = ?', id)) {
        run('INSERT INTO auth_account(user_id,password_hash,password_updated_at,failed_count) VALUES(?,?,?,0)', id, PW.hashPassword('xqban@2026'), now);
      }
      if (!get('SELECT 1 AS x FROM emergency_manager WHERE user_id = ?', id)) {
        run('INSERT INTO emergency_manager(user_id,title,channel) VALUES(?,?,?)', id, title, 'sms');
      }
    });

    if (!get("SELECT 1 AS x FROM auth_account WHERE user_id = 'U1006'")) {
      run('INSERT INTO auth_account(user_id,password_hash,password_updated_at,failed_count) VALUES(?,?,?,0)',
        'U1006', PW.hashPassword('xqban@2026'), now);
    }
    if (!get('SELECT 1 AS x FROM contact_relation LIMIT 1')) {
      run(`INSERT INTO contact_relation(id,elder_id,name,phone_mask,relation,user_id,is_primary,verified,created_at)
           VALUES('CR1','SQ1001','张海燕','136****2210','女儿','U1004',1,1,?)`, now);
      run(`INSERT INTO contact_relation(id,elder_id,name,phone_mask,relation,user_id,is_primary,verified,created_at)
           VALUES('CR2','SQ1001','张建国','139****8832','儿子',NULL,0,1,?)`, now);
      run(`INSERT INTO contact_relation(id,elder_id,name,phone_mask,relation,user_id,is_primary,verified,created_at)
           VALUES('CR3','SQ1002','马小军','137****4412','儿子',NULL,1,1,?)`, now);
    }
    if (!get('SELECT 1 AS x FROM service_contact_rule LIMIT 1')) {
      [['SCR1','DEMO_CLINIC','doctor','on_duty',10],
       ['SCR2','DEMO_FAMILY','family','relation',20],
       ['SCR3','DEMO_CERT','village','item_owner',30],
       ['SCR4','DEMO_RESCUE','emergency','multi',5]].forEach(([id, item, target, required, pri]) => run(
        'INSERT INTO service_contact_rule(id,item_code,target,required,priority) VALUES(?,?,?,?,?)',
        id, item, target, required, pri));
    }
    if (!get('SELECT 1 AS x FROM auth_account LIMIT 1')) {
      const pwd = PW.hashPassword('xqban@2026');
      all('SELECT id FROM app_user').forEach((u) => run(
        'INSERT INTO auth_account(user_id,password_hash,password_updated_at,failed_count) VALUES(?,?,?,0)',
        u.id, pwd, now));
    }

    // R17.2：第二家属账号张建国（儿子）+ 部分授权，形成多家属圈
    if (!get("SELECT 1 AS x FROM app_user WHERE id='U1013'")) {
      run("INSERT INTO app_user(id,phone,name,role,org,elder_id,village,status,created_at) VALUES('U1013','13800000013','张建国','family','延安市宝塔区',NULL,'三台庄村','active',?)", now);
      run('INSERT INTO auth_account(user_id,password_hash,password_updated_at,failed_count) VALUES(?,?,?,0)',
        'U1013', PW.hashPassword('xqban@2026'), now);
    }
    run("UPDATE contact_relation SET user_id='U1013' WHERE id='CR2' AND user_id IS NULL AND verified=1");
    if (!get("SELECT 1 AS x FROM family_authorization WHERE elder_id='SQ1001' AND user_id='U1013'")) {
      run(`INSERT INTO family_authorization(id,elder_id,user_id,relation,scope,grant_type,valid_from,valid_to,status,created_at)
           VALUES(?,?,?,?,?,?,?,?,?,?)`,
        'AUTH2', 'SQ1001', 'U1013', '儿子', 'ELDER_PROFILE,ORDER_VIEW,EMERGENCY_NOTICE', 'elder_grant',
        now - 86400000, now + 180 * 86400000, 'active', now);
    }

    for (const [id, phone, name, role, elderId] of [
      ['U1014', '13800000014', '马改过', 'elder', 'SQ1002'],
      ['U1015', '13800000015', '王晓兰', 'family', null],
    ]) {
      if (elderId && !get('SELECT 1 FROM elder WHERE id=?', elderId)) continue;
      const inserted = run(`INSERT OR IGNORE INTO app_user(id,phone,name,role,org,elder_id,village,status,created_at)
        VALUES(?,?,?,?,'三台庄村',?,'三台庄村','active',?)`, id, phone, name, role, elderId, now);
      if (inserted.changes) run('INSERT INTO auth_account(user_id,password_hash,password_updated_at,failed_count) VALUES(?,?,?,0)',
        id, PW.hashPassword('xqban@2026'), now);
    }
    if (get("SELECT 1 FROM elder WHERE id='SQ1002'") && get("SELECT 1 FROM app_user WHERE id='U1013' AND role='family'")) {
      const relation = run(`INSERT OR IGNORE INTO contact_relation(id,elder_id,name,phone_mask,relation,user_id,is_primary,verified,created_at)
        VALUES('CR-R17-SECOND','SQ1002','张建国','138****0013','亲属','U1013',0,1,?)`, now);
      if (relation.changes) run(`INSERT OR IGNORE INTO family_authorization(id,elder_id,user_id,relation,scope,grant_type,valid_from,valid_to,status,created_at)
        VALUES('AUTH-R17-SECOND','SQ1002','U1013','亲属','ELDER_PROFILE','elder_grant',?,?,'active',?)`, now - 86400000, now + 180 * 86400000, now);
    }

    // 责任服务人员：村医 / 护理员 / 村委代办
    [
      ['CT1', 'SQ1001', 'U1005', 'doctor', '责任村医'],
      ['CT2', 'SQ1001', 'U1011', 'nurse', '责任护理员'],
      ['CT3', 'SQ1001', 'U1003', 'village_agent', '村委代办员'],
      ['CT4', 'SQ1002', 'U1005', 'doctor', '责任村医'],
    ].forEach(([id, elderId, staffId, role, title]) => {
      if (!get('SELECT 1 AS x FROM care_team WHERE id=?', id) && get('SELECT 1 AS x FROM app_user WHERE id=?', staffId)) {
        run(`INSERT INTO care_team(id,elder_id,staff_id,service_role,title,status,created_at)
             VALUES(?,?,?,?,?,'active',?)`, id, elderId, staffId, role, title, now);
      }
    });

    // 干净演示工单（仅在无任何工单时写入，避免叠加历史 DEMO 污染）
    if (!get('SELECT 1 AS x FROM service_order LIMIT 1')) {
      const o1 = 'XQB-R172-001';
      const o2 = 'XQB-R172-002';
      run(`INSERT INTO service_order(no,elder_id,item_code,item_name,line,source,platform_state,business_conclusion,result_source,
           evidence_verified,ledger_conclusion,assignee_id,assignee_name,assigned_at,created_at,updated_at,category,assignment_state,application_data)
           VALUES(?,?,?,?,?,?,?,?,?,0,'follow_up',?,?,?,?,?,?,?,?)`,
        o1, 'SQ1001', 'OLD_SUBSIDY', '高龄补贴申请协助', 'civil', 'family', 'need_materials', 'pending', 'manual',
        'U1003', '王会计', now - 3600000, now - 7200000, now - 3600000, 'civil', 'assigned',
        JSON.stringify({ fields: { applicantName: '张海燕', helpType: 'village' }, applicantId: 'U1004' }));
      run(`INSERT INTO status_log(id,order_no,from_state,to_state,actor_id,actor_role,reason,at) VALUES(?,?,?,?,?,?,?,?)`,
        'SL-R172-1', o1, '-', 'pending_accept', 'U1004', 'family', '家属提交协助申请', now - 7200000);
      run(`INSERT INTO status_log(id,order_no,from_state,to_state,actor_id,actor_role,reason,at) VALUES(?,?,?,?,?,?,?,?)`,
        'SL-R172-2', o1, 'pending_accept', 'need_materials', 'U1003', 'village', '请补充办事材料', now - 3600000);
      run(`INSERT INTO order_material_request(id,order_no,name,requested_by,reason,created_at)
           VALUES(?,?,?,?,?,?)`,
        'OMR-R172-1', o1, '身份核验材料', 'U1003', '工作人员已核对申请，请按清单补充', now - 3600000);
      run(`INSERT INTO service_order(no,elder_id,item_code,item_name,line,source,platform_state,business_conclusion,result_source,
           evidence_verified,ledger_conclusion,assignee_id,assignee_name,assigned_at,created_at,updated_at,category,assignment_state,application_data)
           VALUES(?,?,?,?,?,?,?,?,?,0,'follow_up',?,?,?,?,?,?,?,?)`,
        o2, 'SQ1001', 'SOCIAL_CERT', '养老待遇资格认证协助', 'social', 'family', 'processing', 'pending', 'manual',
        'U1003', '王会计', now - 86400000, now - 90000000, now - 86400000, 'social', 'assigned',
        JSON.stringify({ fields: { applicantName: '张海燕', helpType: 'guide' }, applicantId: 'U1004' }));
      run(`INSERT INTO status_log(id,order_no,from_state,to_state,actor_id,actor_role,reason,at) VALUES(?,?,?,?,?,?,?,?)`,
        'SL-R172-3', o2, '-', 'pending_accept', 'U1004', 'family', '家属提交认证协助', now - 90000000);
      run(`INSERT INTO status_log(id,order_no,from_state,to_state,actor_id,actor_role,reason,at) VALUES(?,?,?,?,?,?,?,?)`,
        'SL-R172-4', o2, 'pending_accept', 'processing', 'U1003', 'village', '村委已受理', now - 86400000);

      run(`INSERT INTO notification_delivery(id,channel,target,template,ref_no,status,result,created_at)
           VALUES(?,?,?,?,?,'queued',NULL,?)`,
        'NTF-R172-1', 'inapp', 'U1004', 'order_need_materials', o1, now - 3500000);
    }
  });
}


/** 预约时段：为在册医生生成未来 3 天上午/下午时段 */
function ensureConsultSlots() {
  const doctors = all("SELECT id FROM app_user WHERE role='doctor' AND status='active'");
  const day = 86400000;
  const base = new Date();
  for (let d0 = 0; d0 < 3; d0++) {
    const date = new Date(base.getTime() + d0 * day).toISOString().slice(0, 10);
    for (const doc of doctors) {
      for (const [period, st, et, cap] of [['am', '08:00', '12:00', 4], ['pm', '14:00', '17:00', 3]]) {
        const id = `CS-${doc.id}-${date}-${period}`;
        if (get('SELECT 1 AS x FROM consult_slot WHERE id = ?', id)) continue;
        const booked = (d0 === 1 && period === 'pm') ? cap : 0;   // 第二天下午置为约满，便于演示
        run(`INSERT INTO consult_slot(id,doctor_id,slot_date,period,start_time,end_time,capacity,booked_count,status,created_at)
             VALUES(?,?,?,?,?,?,?,?,'open',?)`, id, doc.id, date, period, st, et, cap, booked, now());
      }
    }
  }
}

module.exports = { seed, refreshDuty, ensureDemoData, ensureConsultSlots };
