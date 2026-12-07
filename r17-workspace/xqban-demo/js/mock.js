/* 乡亲办 · 模拟后端（浏览器与 Node 共用；所有数据均为虚构演示数据） */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./data.js'));
  else root.XQB_MOCK = factory(root.XQB_DATA);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (D) {
  'use strict';

  const pad = (n) => String(n).padStart(2, '0');
  const now = () => Date.now();
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const delay = (min, max) => wait(min + Math.random() * (max - min));

  const db = {
    users: [
      { phone: D.demoUser.phone, password: D.demoUser.password, name: D.demoUser.name, role: D.demoUser.role, elderId: D.demoUser.elderId },
      { phone: '13800138001', password: '123456', name: '王秀兰', role: '家属', elderId: D.elders[1].id },
      { phone: '13800138002', password: '123456', name: '王会计', role: '村委代办员', elderId: null },
    ],
    codes: {},
    sessions: {},
    orders: D.seedOrders.map((o) => ({ ...o })),
    cert: {},
    seq: 100,
    config: { ...D.defaultConfig },
  };

  const ok = (data) => ({ code: 0, message: 'ok', data });
  const err = (code, message) => ({ code, message, data: null });

  function token(phone) {
    const raw = phone + ':' + now();
    try {
      return 'xqb_' + btoa(unescape(encodeURIComponent(raw))).replace(/=+$/, '');
    } catch (e) {
      return 'xqb_' + now().toString(36) + Math.random().toString(36).slice(2, 8);
    }
  }

  function userOf(phone) {
    return db.users.find((u) => u.phone === phone) || null;
  }

  function pickSample(prefer) {
    if (prefer) {
      const hit = D.voiceSamples.find((s) => s.svc === prefer);
      if (hit) return hit;
    }
    return D.voiceSamples[Math.floor(Math.random() * D.voiceSamples.length)];
  }

  // 文字输入 → 意图（老人说不清时也能打字办事）
  const INTENT_RULES = [
    { re: /(认证|养老|社保|退休|老年钱|资格)/, svc: 'cert', intent: '社保认证 · 养老金待遇资格认证' },
    { re: /(救命|摔倒|摔了|快来人|不行了|急救|难受|难活|胸闷|喘不上)/, svc: 'rescue', intent: '紧急救助 · 直连村医与 120' },
    { re: /(疼|病|咳|血压|血糖|头晕|发烧|恶心|不舒服|医院|看病)/, svc: 'clinic', intent: '远程问诊 · 视频接诊' },
    { re: /(电话|女子|儿子|娃|孙女|孙子|视频|想见|看看娃)/, svc: 'family', intent: '亲情连线 · 视频通话' },
    { re: /(补贴|政策|到账|发放|通知|缴费|医保|报销|电费|话费|买|代办|困难|反映)/, svc: 'policy', intent: '政策播报 · 惠民政策与补贴' },
  ];

  function matchIntent(text) {
    for (const r of INTENT_RULES) {
      if (r.re.test(text)) return { svc: r.svc, intent: r.intent };
    }
    return null;
  }

  const api = {
    // ---------------- 账号 ----------------
    async sendCode(body) {
      const phone = (body && body.phone) || '';
      if (!/^1[3-9]\d{9}$/.test(phone)) return err(4001, '手机号格式不正确');
      db.codes[phone] = { code: '123456', at: now() };
      await delay(220, 480);
      return ok({ ttl: 300, tip: '演示环境固定六位验证码：123456', demoCode: '123456' });
    },

    async login(body) {
      const phone = (body && body.phone) || '';
      const code = (body && body.code) || '';
      const rec = db.codes[phone];
      if (!/^1[3-9]\d{9}$/.test(phone)) return err(4001, '手机号格式不正确');
      if (!(code === '123456' || (rec && rec.code === code))) return err(4003, '验证码不正确（演示验证码 123456）');
      let u = userOf(phone);
      if (!u) {
        u = { phone, password: '', name: '新用户', role: '家属', elderId: null };
        db.users.push(u);
      }
      const t = token(phone);
      db.sessions[t] = { phone, at: now() };
      await delay(320, 620);
      return ok({ token: t, user: { phone: u.phone, name: u.name, role: u.role, elderId: u.elderId } });
    },

    async loginByPwd(body) {
      const phone = (body && body.phone) || '';
      const password = (body && body.password) || '';
      const u = userOf(phone);
      if (!u) return err(4004, '该手机号未注册，请先注册或使用验证码登录');
      if (u.password !== password) return err(4005, '密码不正确');
      const t = token(phone);
      db.sessions[t] = { phone, at: now() };
      await delay(320, 620);
      return ok({ token: t, user: { phone: u.phone, name: u.name, role: u.role, elderId: u.elderId } });
    },

    async register(body) {
      const phone = (body && body.phone) || '';
      const code = (body && body.code) || '';
      const name = (body && body.name) || '';
      const password = (body && body.password) || '';
      if (!/^1[3-9]\d{9}$/.test(phone)) return err(4001, '手机号格式不正确');
      if (userOf(phone)) return err(4006, '该手机号已注册，可直接登录');
      if (code !== '123456') return err(4003, '验证码不正确（演示验证码 123456）');
      if (!name) return err(4007, '请填写姓名');
      if (!/^\d{6}$/.test(password)) return err(4008, '密码需为 6 位数字');
      db.users.push({ phone, password, name, role: '家属', elderId: null });
      const t = token(phone);
      db.sessions[t] = { phone, at: now() };
      await delay(360, 700);
      return ok({ token: t, user: { phone, name, role: '家属', elderId: null } });
    },

    async resetPassword(body) {
      const phone = (body && body.phone) || '';
      const code = (body && body.code) || '';
      const password = (body && body.password) || '';
      const u = userOf(phone);
      if (!u) return err(4004, '该手机号未注册');
      if (code !== '123456') return err(4003, '验证码不正确（演示验证码 123456）');
      if (!/^\d{6}$/.test(password)) return err(4008, '新密码需为 6 位数字');
      u.password = password;
      await delay(320, 600);
      return ok({ phone, reset: true });
    },

    // ---------------- 语音 / 方言 ----------------
    async asr(body) {
      const typed = String((body && body.text) || '').trim();
      if (typed) {
        await delay(260, 520);
        const hit = matchIntent(typed);
        return ok({
          text: typed,
          standard: typed,
          words: [],
          intent: hit ? hit.intent : '没听明白要办的是哪件事',
          svc: hit ? hit.svc : null,
          confidence: hit ? 0.9 : 0,
          engine: '延安方言识别引擎 v1.2（演示 · 文字输入）',
          latency: 120 + Math.floor(Math.random() * 180),
          lang: 'zh-YAN',
          from: 'text',
        });
      }
      const sample = pickSample(body && body.prefer);
      await delay(500, 1000);
      return ok({
        text: sample.said,
        standard: sample.standard,
        words: sample.words.map(([d, m]) => ({ dialect: d, meaning: m })),
        intent: sample.intent,
        svc: sample.svc,
        confidence: sample.confidence,
        engine: '延安方言识别引擎 v1.2（演示）',
        latency: 380 + Math.floor(Math.random() * 260),
        lang: 'zh-YAN',
        from: 'voice',
      });
    },

    // ---------------- 身份 / 人脸 ----------------
    async identityVerify(body) {
      const name = ((body && body.name) || '').trim();
      const idCard = ((body && body.idCard) || '').replace(/\s/g, '');
      await delay(320, 560);
      if (!name) return err(4101, '请填写姓名');
      const e = D.elders.find((x) => x.name === name) || D.hero;
      if (!/^\d{17}[\dXx]$/.test(idCard)) return err(4102, '身份证号格式不正确（18 位）');
      const tailOk = idCard.slice(-6) === e.idCard.slice(-6) || idCard.slice(-4) === e.idCard.slice(-4);
      if (!tailOk) return err(4103, '与公安人口库比对不一致，请核对身份证号');
      return ok({
        matched: true,
        source: '公安人口库（演示）',
        elder: { id: e.id, name: e.name, gender: e.gender, age: e.age, maskedId: e.maskedId, group: e.group, address: e.address },
      });
    },

    async faceLiveness() {
      const score = 0.95 + Math.random() * 0.045;
      await delay(600, 900);
      return ok({ passed: true, score: +score.toFixed(3), actions: ['眨眼', '张嘴', '向右转头'], fps: 24, engine: '活体检测 SDK（演示）' });
    },

    async faceCompare() {
      const similarity = 0.955 + Math.random() * 0.03;
      await delay(500, 800);
      return ok({ similarity: +similarity.toFixed(3), threshold: 0.8, passed: similarity > 0.8, source: '公安人像库（演示）' });
    },

    async certSubmit(body) {
      const elderId = (body && body.elderId) || D.hero.id;
      const e = D.elders.find((x) => x.id === elderId) || D.hero;
      db.seq += 1;
      const receiptNo = 'YAZR' + new Date().getFullYear() + pad(new Date().getMonth() + 1) + String(db.seq).padStart(6, '0');
      db.cert[elderId] = { status: 'done', at: now(), receiptNo };
      await delay(700, 1100);
      return ok({
        receiptNo,
        result: '认证通过',
        validUntil: '2027-09-30',
        agency: '延安市宝塔区人力资源和社会保障局',
        channel: '乡亲办 · 养老金资格认证',
        elder: { id: e.id, name: e.name, maskedId: e.maskedId },
        notice: '本次认证结果已同步至村委台账，养老金按原标准发放。',
      });
    },

    // ---------------- 工单 ----------------
    async orderList() {
      await delay(120, 260);
      return ok({ items: db.orders, total: db.orders.length });
    },

    async orderCreate(body) {
      db.seq += 1;
      const e = D.elders.find((x) => x.id === (body && body.elderId)) || D.hero;
      const svc = (body && body.svc) || 'cert';
      const svcName = (body && body.type) || (D.services.find((s) => s.key === svc) || {}).name || '服务';
      const o = {
        no: 'XQB' + String(20261000000 + db.seq * 7),
        elderId: e.id,
        elderName: e.name,
        type: svcName,
        svc,
        channel: (body && body.channel) || '小程序 · 语音',
        status: 'processing',
        step: 0,
        createdAt: now(),
        finishedAt: null,
        duration: null,
        operator: '村委 · 王会计',
        result: '',
        events: [{ t: now(), text: '语音受理：已识别老人意图，自动建档' }],
      };
      db.orders.unshift(o);
      return ok(o);
    },

    async orderStep(body) {
      const o = db.orders.find((x) => x.no === (body && body.no));
      if (!o) return err(4201, '工单不存在');
      o.step = body.step != null ? body.step : o.step;
      if (body.event) o.events.push({ t: now(), text: body.event });
      if (body.done) {
        o.status = 'done';
        o.step = 4;
        o.finishedAt = now();
        o.duration = Math.round((o.finishedAt - o.createdAt) / 1000) + 12;
        o.result = body.result || '已办结';
        o.events.push({ t: now(), text: '回执已生成，结果已语音播报给老人' });
      }
      return ok(o);
    },

    // ---------------- 政策 ----------------
    async policyList(body) {
      await delay(150, 300);
      const tag = body && body.tag;
      const items = D.policies.filter((p) => !tag || tag === '全部' || p.tag === tag);
      return ok({ items, total: items.length });
    },

    async policyDetail(body) {
      const p = D.policies.find((x) => x.id === (body && body.id));
      await delay(120, 240);
      return p ? ok(p) : err(4401, '政策不存在');
    },

    // ---------------- 视频 / 通话 ----------------
    async callStart(body) {
      const type = (body && body.type) || 'family';
      const map = {
        family: { name: D.hero.child.name, role: '女儿', scene: '亲情连线' },
        clinic: { name: '李建国', role: '南泥湾镇卫生院 医生', scene: '远程问诊' },
        rescue: { name: '李建国', role: '村医 · 120 同步', scene: '紧急救助' },
      };
      const peer = map[type] || map.family;
      await delay(400, 900);
      return ok({
        roomId: 'room_' + Math.random().toString(36).slice(2, 10),
        peer,
        iceServers: [],
        webrtc: false,
        note: '演示环境未接入真实音视频服务，接通状态由前端模拟',
      });
    },

    // ---------------- 档案 ----------------
    async elderList(body) {
      const kw = ((body && body.kw) || '').trim();
      const items = D.elders.filter((e) => !kw || e.name.includes(kw) || e.id.includes(kw) || e.group.includes(kw));
      return ok({ items, total: D.elders.length });
    },

    async elderGet(body) {
      const e = D.elders.find((x) => x.id === (body && body.id));
      return e ? ok(e) : err(4501, '档案不存在');
    },

    // ---------------- 管理配置 ----------------
    async adminGetConfig() {
      await delay(80, 160);
      return ok(db.config);
    },

    async adminSaveConfig(body) {
      db.config = { ...db.config, ...(body || {}) };
      await delay(150, 300);
      return ok(db.config);
    },

    // ---------------- 村医端 ----------------
    async doctorTasks() {
      await delay(120, 240);
      const pending = db.orders.filter((o) => o.status !== 'done' && (o.svc === 'rescue' || o.svc === 'clinic' || o.svc === 'cert'));
      const followUps = D.elders.filter((e) => e.chronic && e.chronic !== '无明显慢病').slice(0, 12);
      const bedridden = D.elders.filter((e) => e.bedridden);
      return ok({
        pending: pending.slice(0, 8),
        followUps,
        bedridden,
        stats: {
          pending: pending.length,
          followUps: followUps.length,
          bedridden: bedridden.length,
          todayCalls: 6 + Math.floor(Math.random() * 4),
        },
      });
    },

    // ---------------- 家属端 ----------------
    async familyHome(body) {
      await delay(120, 220);
      const e = D.elders.find((x) => x.id === (body && body.elderId)) || D.hero;
      const mine = db.orders.filter((o) => o.elderId === e.id);
      return ok({
        elder: e,
        bindings: [
          { name: '张海燕', relation: '女儿', phone: '136****2210', main: true },
          { name: '张建国', relation: '儿子', phone: '139****8832', main: false },
        ],
        alerts: [
          { level: 'warn', title: '认证到期提醒', desc: e.nextCertAt + ' 到期，逾期会暂停发放', action: 'cert' },
          { level: 'info', title: '寒潮预警', desc: '未来三天降温 8—10℃，记得提醒加衣', action: 'policy' },
          { level: 'info', title: '用药提醒', desc: '降压药每天早饭后 1 片', action: '' },
        ],
        recent: mine.slice(0, 5),
      });
    },

    async bindElder(body) {
      await delay(200, 400);
      if (!body || !body.phone) return err(4001, '请填写手机号');
      return ok({ ok: true, elderId: D.hero.id, relation: (body && body.relation) || '亲属' });
    },

    // ---------------- 医护端（村医 / 护理员） ----------------
    async staffTasks(body) {
      await delay(120, 220);
      const role = (body && body.role) || 'doctor';
      const calls = db.orders.filter((o) => o.status !== 'done' && (o.svc === 'rescue' || o.svc === 'clinic'));
      const follows = D.elders.filter((e) => e.chronic && e.chronic !== '无明显慢病').slice(0, 12);
      return ok({
        role,
        calls: calls.slice(0, 6),
        follows,
        stats: {
          calls: calls.length,
          follows: follows.length,
          done: role === 'nurse' ? 8 : 6 + Math.floor(Math.random() * 3),
          abnormal: role === 'nurse' ? 1 : 0,
        },
      });
    },

    async meProfile(body) {
      await delay(80, 160);
      const role = (body && body.role) || 'elder';
      const table = {
        elder: { name: '张桂英', org: '南泥湾镇三台庄村 · 二组', title: '村民', phone: '138****8000' },
        family: { name: '张海燕', org: '延安市宝塔区', title: '家属（女儿）', phone: '136****2210' },
        doctor: { name: '李建国', org: '三台庄村卫生室', title: '乡村医生', phone: '139****0031' },
        nurse: { name: '刘小军', org: '三台庄村卫生室', title: '护理员', phone: '137****4412' },
        village: { name: '王会计', org: '三台庄村村委会', title: '村委委员 · 代办员', phone: '138****6620' },
      };
      const me = table[role] || table.elder;
      return ok({
        ...me,
        role,
        stats: role === 'doctor'
          ? [{ k: '本月接诊', v: 68 }, { k: '随访', v: 24 }, { k: '上门', v: 9 }]
          : role === 'nurse'
            ? [{ k: '本月随访', v: 96 }, { k: '测量', v: 214 }, { k: '入户', v: 31 }]
            : role === 'village'
              ? [{ k: '本月代办', v: 132 }, { k: '督办', v: 18 }, { k: '公告', v: 7 }]
              : [{ k: '办理', v: db.orders.filter((o) => o.elderId === (D.hero && D.hero.id)).length }, { k: '认证', v: 1 }, { k: '家人', v: 2 }],
      });
    },

    // ---------------- 村委待办 ----------------
    async villageTodos() {
      await delay(120, 220);
      const st = (e) => db.cert[e.id] || e.certStatus || 'pending';
      const overdue = D.elders.filter((e) => st(e) === 'overdue');
      const pending = D.elders.filter((e) => st(e) === 'pending');
      const live = db.orders.filter((o) => o.status !== 'done');
      return ok({
        counts: { live: live.length, pending: pending.length, overdue: overdue.length },
        overdue: overdue.slice(0, 6),
        dispatch: live.slice(0, 6),
      });
    },

    // ---------------- 微信能力 ----------------
    async wechatRtcToken(body) {
      await delay(180, 320);
      const room = (body && body.roomId) || ('room_' + Math.random().toString(36).slice(2, 8));
      return ok({
        roomId: room,
        // 真实实现：createRoom + 生成 RTMP/TRTC 推拉流地址
        pushUrl: 'rtmp://push.example.com/live/' + room + '?txSecret=mock',
        pullUrl: 'rtmp://play.example.com/live/' + room + '.flv',
        mode: 'video',
        expireAt: Date.now() + 3600 * 1000,
        note: '演示占位；线上由腾讯云 TRTC / 微信 live-pusher 生成',
      });
    },

    async wechatFaceVerify(body) {
      await delay(600, 1100);
      const name = (body && body.name) || '张桂英';
      const idNo = (body && body.idNo) || '';
      if (!idNo && !(body && body.bizToken)) return err(4101, '缺少实名信息，无法发起核验');
      return ok({
        bizToken: 'biz_' + Date.now(),
        result: 'PASS',
        similarity: 0.94 + Math.random() * 0.04,
        name,
        channel: 'wechat-faceid',
        h5Url: 'https://faceid.example.com/h5?token=mock',
        note: '小程序内不能直接调微信人脸，线上走腾讯云人脸核身 / 公安一所接口',
      });
    },

    // ---------------- 语音识别 / 方言语料 ----------------
    async asrRecognize(body) {
      await delay(220, 480);
      const text = (body && body.text) || '';
      const dialect = (body && body.dialect) || '延安话';
      const hit = matchIntent(text);
      const conf = hit ? 0.93 + Math.random() * 0.05 : 0.62 + Math.random() * 0.2;
      return ok({
        text,
        dialect,
        confidence: Number(conf.toFixed(2)),
        intent: hit ? hit.intent : null,
        svc: hit ? hit.svc : null,
        words: (text || '').slice(0, 10).split('').map((ch, i) => ({ w: ch, t: i })),
        engine: 'yanan-asr-v1.2 (演示)',
        latency: 600 + Math.floor(Math.random() * 300),
      });
    },

    async asrCorpusImport(body) {
      await delay(300, 600);
      const rows = (body && body.rows) || 0;
      return ok({
        jobId: 'job_' + Date.now(),
        dialect: (body && body.dialect) || '延安话',
        total: rows || 50,
        accepted: Math.max(0, (rows || 50) - 3),
        duplicate: 3,
        status: 'processing',
        note: '导入的是「音频 + 转写」成对数据，用于方言模型微调',
        owner: '延安市宝塔区南泥湾镇三台庄村',
      });
    },

    // ---------------- 政策同步 ----------------
    async policySync() {
      await delay(250, 450);
      return ok({
        updatedAt: Date.now(),
        source: '延安市宝塔区人民政府 · 南泥湾镇（演示数据）',
        added: 2,
        updated: 1,
        items: [
          { id: 'p-sync1', title: '2027 年度城乡居民基本养老保险待遇领取资格认证公告', tag: '社保', at: '2026-10-28' },
          { id: 'p-sync2', title: '南泥湾镇高龄老人生活保健补贴发放名单（第四季度）', tag: '民政', at: '2026-10-26' },
          { id: 'p-sync3', title: '关于做好寒潮天气独居老人探访工作的通知', tag: '应急', at: '2026-10-24' },
        ],
        note: '线上对接宝塔区政府门户 / 延安市人社局公开栏目，按村匹配后再推送',
      });
    },

    // ---------------- 联系方式 ----------------
    async contactsGet() {
      await delay(80, 160);
      return ok(db.contacts || null);
    },

    async contactsSave(body) {
      await delay(150, 260);
      db.contacts = { ...(db.contacts || {}), ...(body || {}) };
      return ok(db.contacts);
    },

    // 同步读取（供前端列表直接使用）
    snapshot() {
      return { orders: db.orders, cert: db.cert, users: db.users.map((u) => ({ phone: u.phone, name: u.name, role: u.role })) };
    },
  };

  return api;
});
