/* 乡亲办 · 接口层 v2
 * 三种数据模式，绝不静默把"真实业务失败"变成"本地模拟成功"：
 *   real  仅真实后端（V2.1 /api/v1），失败即抛错
 *   mock  仅本地模拟，不写任何数据库
 *   mixed 真实业务走 V2.1；仅"展示类"功能可回退 Mock，并打标 __fallback/__source
 */
(function (root) {
  'use strict';

  const MOCK = root.XQB_MOCK;
  const LS_TOKEN = 'xqban.token';       // 原版模拟身份（仅 mock 模式用）
  const LS_V2 = 'xqban.v2token';        // V2.1 身份
  const LS_MODE = 'xqban.mode';
  const LS_BASE = 'xqban.v2base';

  // 局域网访问：跟随当前页面主机名，避免客户端访问自己的 localhost
  const HOST = (location.hostname && location.hostname !== '') ? location.hostname : 'localhost';
  const DEFAULT_BASE = 'http://' + HOST + ':' + (root.XQB_V2_PORT || 8012) + '/api/v1';

  // 原版路由（8011 演示后端），保留用于展示类功能
  const ROUTES = {
    sendCode: '/api/auth/sendCode',
    login: '/api/auth/login',
    loginByPwd: '/api/auth/loginByPwd',
    register: '/api/auth/register',
    resetPassword: '/api/auth/resetPassword',
    asr: '/api/voice/asr',
    identityVerify: '/api/identity/verify',
    faceLiveness: '/api/face/liveness',
    faceCompare: '/api/face/compare',
    certSubmit: '/api/cert/submit',
    orderList: '/api/order/list',
    orderCreate: '/api/order/create',
    orderStep: '/api/order/step',
    policyList: '/api/policy/list',
    policyDetail: '/api/policy/detail',
    callStart: '/api/call/start',
    elderList: '/api/elder/list',
    elderGet: '/api/elder/get',
    adminGetConfig: '/api/admin/config/get',
    adminSaveConfig: '/api/admin/config/save',
    doctorTasks: '/api/doctor/tasks',
    staffTasks: '/api/staff/tasks',
    meProfile: '/api/me/profile',
    familyHome: '/api/family/home',
    bindElder: '/api/family/bind',
    villageTodos: '/api/village/todos',
    wechatRtcToken: '/api/wechat/rtc/token',
    wechatFaceVerify: '/api/wechat/face/verify',
    asrRecognize: '/api/asr/recognize',
    asrCorpusImport: '/api/asr/corpus/import',
    policySync: '/api/policy/sync',
    contactsGet: '/api/contacts/get',
    contactsSave: '/api/contacts/save',
  };

  // 真实业务：必须走 V2.1，失败不允许回退
  const V2_BUSINESS = ['orderCreate', 'orderList'];
  // 展示类功能：mixed 模式下允许回退 Mock，但必须打标
  const DEMO_ONLY = ['policyList', 'policyDetail', 'asr', 'callStart', 'elderList', 'elderGet', 'doctorTasks', 'staffTasks', 'familyHome', 'villageTodos', 'meProfile', 'contactsGet'];

  const ERR = { NET: 'NET', TIMEOUT: 'TIMEOUT', HTTP: 'HTTP', BIZ: 'BIZ' };

  const state = {
    mode: (root.localStorage && root.localStorage.getItem(LS_MODE)) || 'mixed',
    base: (root.localStorage && root.localStorage.getItem(LS_BASE)) || DEFAULT_BASE,
    online: null,
    lastError: null,
    lastSource: null,
  };

  class ApiError extends Error {
    constructor(kind, message, extra) {
      super(message);
      this.name = 'ApiError';
      this.kind = kind;
      Object.assign(this, extra || {});
    }
  }

  function withTimeout(factory, ms) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    return factory(ctrl.signal).finally(() => clearTimeout(timer));
  }

  async function httpJson(url, options, timeoutMs) {
    try {
      const res = await withTimeout((signal) => fetch(url, { ...options, signal }), timeoutMs || 5000);
      let json = null;
      try { json = await res.json(); } catch { /* 非 JSON */ }
      if (!res.ok) {
        const msg = (json && json.message) || ('HTTP ' + res.status);
        throw new ApiError(res.status === 401 || res.status === 403 ? ERR.BIZ : ERR.HTTP, msg, { status: res.status });
      }
      if (!json || json.code !== 0) {
        throw new ApiError(ERR.BIZ, (json && json.message) || '业务处理失败', { code: json && json.code });
      }
      return json.data;
    } catch (e) {
      if (e && e.name === 'AbortError') throw new ApiError(ERR.TIMEOUT, '请求超时');
      if (e instanceof ApiError) throw e;
      // 浏览器超时/中断与普通断网要分开：超时结果未知，不能当"没发出去"
      const msg = String((e && e.message) || '');
      if (/timed?out|ERR_TIMED_OUT|ERR_NETWORK_CHANGED/i.test(msg)) {
        throw new ApiError(ERR.TIMEOUT, '请求超时');
      }
      throw new ApiError(ERR.NET, '网络不可达');
    }
  }

  let v2LoginVersion = 0;
  let v2User = null;
  const v2 = {
    get token() { return (root.sessionStorage && root.sessionStorage.getItem(LS_V2)) || ''; },
    set token(t) { if (root.sessionStorage) root.sessionStorage.setItem(LS_V2, t || ''); },

    async login(phone, credentials = {}) {
      return httpJson(state.base + '/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, ...credentials }),
      });
    },

    request(method, path, body, extraHeaders) {
      return httpJson(state.base + path, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(v2.token ? { Authorization: 'Bearer ' + v2.token } : {}),
          ...(extraHeaders || {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    },
  };

  // ---------------- 映射：原版语义 → V2.1 ----------------
  const LINE_OF_SVC = { cert: 'social', rescue: 'health', clinic: 'health', family: 'social', policy: 'civil' };
  const NAME_OF_SVC = { cert: '养老金资格认证', rescue: '紧急救助', clinic: '远程问诊', family: '亲情连线', policy: '政策咨询' };
  const SVC_OF_LINE = { social: 'cert', health: 'clinic', civil: 'policy', medical: 'clinic', life: 'family' };

  const elderNameOf = (id) => {
    const D = root.XQB_DATA;
    const hit = D && (D.elders || []).find((e) => e.id === id);
    return (hit && hit.name) || '本村老人';
  };

  function fromV2(o) {
    const done = o.platformState === 'done';
    const terminated = o.platformState === 'terminated';
    return {
      no: o.no,
      elderId: o.elderId,
      elderName: o.elderName || elderNameOf(o.elderId),
      type: o.itemName,
      svc: SVC_OF_LINE[o.line] || 'cert',
      channel: o.source === 'voice' ? '语音 · 方言' : o.source === 'village' ? '村委终端' : '小程序',
      status: done || terminated ? 'done' : 'processing',
      step: done ? 4 : 2,
      createdAt: o.createdAt,
      finishedAt: done ? o.createdAt : null,
      duration: null,
      operator: o.assignee || '待分派',
      assigneeId: o.assigneeId,
      category: o.category,
      result: done ? '已办结' : '办理中',
      platformState: o.platformState,
      resultSource: o.resultSource,
      businessConclusion: o.businessConclusion,
      itemCode: o.itemCode,
      currentStep: o.currentStep,
      updatedAt: o.updatedAt,
      demo: o.demo,
      __source: 'v2',
    };
  }

  async function callMock(name, body) {
    state.lastSource = 'mock';
    const data = await MOCK[name](body);
    if (data && typeof data === 'object') {
      data.__source = 'mock';
      data.__fallback = true;
    }
    return data;
  }

  async function callDemoBackend(name, body) {
    const path = ROUTES[name];
    const data = await httpJson(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Token': (root.localStorage && root.localStorage.getItem(LS_TOKEN)) || '' },
      body: JSON.stringify(body || {}),
    }, 4000);
    state.lastSource = 'demo-backend';
    // 页面层统一按 { code, message, data } 处理，这里还原 envelope
    return { code: 0, message: 'ok', data, __source: 'demo-backend' };
  }

  const API = {
    ERR,

    get mode() { return state.mode; },
    set mode(m) {
      if (['real', 'mock', 'mixed'].indexOf(m) < 0) return;
      state.mode = m;
      if (root.localStorage) root.localStorage.setItem(LS_MODE, m);
    },
    get online() { return state.online; },
    get lastError() { return state.lastError; },
    get lastSource() { return state.lastSource; },
    get base() { return state.base; },
    set base(b) { state.base = b; if (root.localStorage) root.localStorage.setItem(LS_BASE, b); },

    async loginV2(phone, role, credentials) {
      const version = ++v2LoginVersion;
      v2.token = '';
      v2User = null;
      const { token, user } = await v2.login(phone, credentials);
      if (version !== v2LoginVersion) return null;
      if (!token || !user || (role && user.role !== role)) {
        throw new ApiError(403, '账号身份与所选角色不匹配');
      }
      v2.token = token;
      v2User = user;
      state.online = true;
      return user;
    },

    async probe() {
      try {
        await httpJson(state.base + '/health', { method: 'GET' }, 2500);
        state.online = true;
      } catch {
        state.online = false;
      }
      return state.online;
    },

    async call(name, body) {
      if (!ROUTES[name] && V2_BUSINESS.indexOf(name) < 0) throw new Error('未知接口：' + name);

      if (state.mode === 'mock') return callMock(name, body);

      // 真实业务：只走 V2.1，失败抛出，绝不回退
      if (V2_BUSINESS.indexOf(name) >= 0) {
        try {
          const data = await this._v2Business(name, body);
          state.lastSource = 'v2';
          // 保持原版 envelope 形状，避免页面层大改
          return { code: 0, message: 'ok', data, __source: 'v2' };
        } catch (e) {
          state.lastError = e;
          throw e;
        }
      }

      if (state.mode === 'real') {
        try {
          return await callDemoBackend(name, body);
        } catch (e) {
          state.lastError = e;
          throw e;
        }
      }

      // mixed：先试原版后端，失败后仅"展示类"允许 Mock
      try {
        return await callDemoBackend(name, body);
      } catch (e1) {
        if (DEMO_ONLY.indexOf(name) < 0) {
          state.lastError = e1;
          throw e1;
        }
        try {
          return await callMock(name, body);
        } catch (e2) {
          state.lastError = e2;
          throw e2;
        }
      }
    },

    async _v2Business(name, body) {
      if (name === 'orderCreate') {
        const svc = body.svc || 'cert';
        const created = await v2.request('POST', '/orders', {
          elderId: body.elderId,
          itemCode: 'DEMO_' + String(svc).toUpperCase(),
          itemName: NAME_OF_SVC[svc] || body.type || '代办事项',
          line: LINE_OF_SVC[svc] || 'social',
          source: body.channel && String(body.channel).indexOf('语音') >= 0 ? 'voice' : 'village',
        });
        const detail = await v2.request('GET', '/orders/' + created.orderNo);
        return fromV2(detail.order);
      }
      if (name === 'orderList') {
        const list = await v2.request('GET', '/orders?limit=200');
        return { orders: (list.items || []).map(fromV2), total: list.total };
      }
      throw new ApiError(ERR.BIZ, '未实现的真实业务：' + name);
    },

    // ---------------- V2.2 事项目录 ----------------
    async catalog(category) {
      const q = '/catalog' + (category ? '?category=' + encodeURIComponent(category) : '');
      return v2.request('GET', q);
    },
    async catalogItem(code) {
      return v2.request('GET', '/catalog/' + encodeURIComponent(code));
    },
    async uploadEvidence(orderNo, material, mime, dataBase64, requestItemId, type) {
      return v2.request('POST', '/evidence/upload', { orderNo, material, mime, dataBase64, requestItemId, type });
    },
    async verifyEvidence(id) {
      return v2.request('POST', '/evidence/' + encodeURIComponent(id) + '/verify', {});
    },
    async consultDoctors(elderId) { return v2.request('GET', '/consult/doctors?' + new URLSearchParams(elderId ? { elderId } : {})); },
    async doctorProfile(id,elderId) { return v2.request('GET', '/consult/doctors/' + encodeURIComponent(id) + '?' + new URLSearchParams(elderId ? {elderId} : {})); },
    async publishConsultSlot(fields) { return v2.request('POST', '/consult/slots', fields); },
    async healthFollowups(elderId) { return v2.request('GET', '/health/followups?' + new URLSearchParams(elderId ? { elderId } : {})); },
    async healthFollowup(id) { return v2.request('GET','/health/followups/' + encodeURIComponent(id)); },
    async scheduleHealthFollowup(fields) { return v2.request('POST','/health/followups',fields); },
    async completeHealthFollowup(id,fields) { return v2.request('POST','/health/followups/' + encodeURIComponent(id) + '/complete',fields); },
    async consultTopics() { return v2.request('GET', '/consult/topics'); },
    async staffSchedule() { return v2.request('GET', '/staff/schedule'); },
    async villageOrders(params = {}) { return v2.request('GET', '/village/orders?' + new URLSearchParams(params)); },
    async villageResidents(params = {}) { return v2.request('GET', '/village/residents?' + new URLSearchParams(params)); },
    async villageResident(id) { return v2.request('GET', '/village/residents/' + encodeURIComponent(id)); },
    async villageEmergencies() { return v2.request('GET', '/village/emergencies'); },
    async emergencyDetail(id) { return v2.request('GET', '/emergencies/' + encodeURIComponent(id)); },
    async coordinateEmergency(id, fields) { return v2.request('POST', '/emergencies/' + encodeURIComponent(id) + '/coordinate', fields); },
    async myNotifications() { return v2.request('GET', '/notifications/mine'); },
    async notificationDetail(id) { return v2.request('GET', '/notifications/mine/' + encodeURIComponent(id)); },
    async markNotificationRead(id) { return v2.request('POST', '/notifications/mine/' + encodeURIComponent(id) + '/read', {}); },
    async consultSlots(doctorId, date) {
      return v2.request('GET', '/consult/slots?doctorId=' + encodeURIComponent(doctorId) + '&date=' + encodeURIComponent(date));
    },
    async consultCreate(payload) { return v2.request('POST', '/consult/appointments', payload); },
    async consultList() { return v2.request('GET', '/consult/appointments'); },
    async consultDetail(no) { return v2.request('GET', '/consult/appointments/' + encodeURIComponent(no)); },
    async consultConfirm(no) { return v2.request('POST', '/consult/appointments/' + encodeURIComponent(no) + '/confirm', {}); },
    async consultComplete(no, form) { return v2.request('POST', '/consult/appointments/' + encodeURIComponent(no) + '/complete', form); },
    async consultCancel(no) { return v2.request('POST', '/consult/appointments/' + encodeURIComponent(no) + '/cancel', {}); },
    async consultReschedule(no, fields) { return v2.request('POST', '/consult/appointments/' + encodeURIComponent(no) + '/reschedule', fields); },
    async consultNurses(no) { return v2.request('GET', '/consult/appointments/' + encodeURIComponent(no) + '/nurses'); },
    async careTasks(elderId) { return v2.request('GET', '/care/tasks' + (elderId ? '?elderId=' + encodeURIComponent(elderId) : '')); },
    async careTask(id) { return v2.request('GET', '/care/tasks/' + encodeURIComponent(id)); },
    async createCarePlan(input) { return v2.request('POST', '/care/plans', input); },
    async transitionCareTask(id, input) { return v2.request('POST', '/care/tasks/' + encodeURIComponent(id) + '/transition', input); },
    async medicationReminders(elderId) { return v2.request('GET', '/medication-reminders' + (elderId ? '?elderId=' + encodeURIComponent(elderId) : '')); },
    async setMedicationReminder(no, form) { return v2.request('POST', '/medication-reminders/' + encodeURIComponent(no), form); },
    async elderAvatar(elderId) { return v2.request('GET', '/elder-avatar' + (elderId ? '?elderId=' + encodeURIComponent(elderId) : '')); },
    async saveElderAvatar(form) { return v2.request('POST', '/elder-avatar', form); },
    async orderList() {
      return v2.request('GET', '/orders');
    },
    async orderDetail(no) {
      const data = await v2.request('GET', '/orders/' + encodeURIComponent(no));
      return {
        ...data,
        summary: fromV2(data.order),
      };
    },
    async acceptOrder(no) { return v2.request('POST', '/orders/' + encodeURIComponent(no) + '/accept', {}); },
    async orderCandidates(no) { return v2.request('GET', '/orders/' + encodeURIComponent(no) + '/candidates'); },
    async assignOrder(no, fields) { return v2.request('POST', '/orders/' + encodeURIComponent(no) + '/assign', fields); },
    async finishOrderMaterials(no) { return v2.request('POST', '/orders/' + encodeURIComponent(no) + '/materials-complete', {}); },
    async evidenceFile(id) {
      const response = await fetch(state.base + '/evidence/' + encodeURIComponent(id) + '/file', {
        headers: { Authorization: 'Bearer ' + v2.token },
      });
      if (!response.ok) throw new Error('暂时无法读取材料文件（' + response.status + '）');
      return response.blob();
    },
    async requestOrderMaterials(no, fields) {
      return v2.request('POST', '/orders/' + encodeURIComponent(no) + '/need-materials', fields);
    },
    async orderAudit(no) {
      return v2.request('GET', '/orders/' + encodeURIComponent(no) + '/audit');
    },
    async orderAuditCsv(no) {
      const r = await fetch(state.base + '/orders/' + encodeURIComponent(no) + '/audit.csv', {
        headers: { Authorization: 'Bearer ' + v2.token },
      });
      if (!r.ok) throw new Error('导出失败（' + r.status + '）');
      return r.text();
    },
    async listReceipts(no) {
      return v2.request('GET', '/orders/' + encodeURIComponent(no) + '/receipts');
    },
    async addReceipt(no, payload) {
      return v2.request('POST', '/orders/' + encodeURIComponent(no) + '/receipts', payload);
    },
    async verifyReceipt(id, note) {
      return v2.request('POST', '/receipts/' + encodeURIComponent(id) + '/verify', { note });
    },
    async completeOrder(no, payload) {
      return v2.request('POST', '/orders/' + encodeURIComponent(no) + '/complete', payload);
    },
    async onDuty() {
      return v2.request('GET', '/staff/on-duty');
    },
    async checklist(no) {
      return v2.request('GET', '/orders/' + encodeURIComponent(no) + '/checklist');
    },
    async transferOrder(no, toOrg, note) {
      return v2.request('POST', '/orders/' + encodeURIComponent(no) + '/transfer', { toOrg, note });
    },
    async handoffTargets(no) {
      return v2.request('GET', '/orders/' + encodeURIComponent(no) + '/handoff-targets');
    },
    async createHandoff(no, fields) {
      return v2.request('POST', '/orders/' + encodeURIComponent(no) + '/handoffs', fields);
    },
    async incomingHandoffs() { return v2.request('GET','/handoffs?direction=incoming'); },
    async decideHandoff(no,id,decision,reason) {
      return v2.request('POST','/orders/'+encodeURIComponent(no)+'/handoffs/'+encodeURIComponent(id)+'/'+decision,{reason});
    },
    async orderProgress(no) {
      return v2.request('GET', '/orders/' + encodeURIComponent(no) + '/progress');
    },
    /** 按事项提交（真实工单，失败抛错，不伪造成功） */
    async submitItem(item, elderId, idemKey, application, assistanceConsent) {
      const headers = {};
      if (idemKey) headers['Idempotency-Key'] = idemKey;
      const created = await v2.request('POST', '/orders', {
        elderId,
        itemCode: item.code,
        itemName: item.name,
        // 旧工单字段不接受 general，后端仍按事项编码记录实际分派分类。
        line: Object.hasOwn(SVC_OF_LINE, item.category) ? item.category : 'social',
        source: 'village',
        ...(application ? { application } : {}),
        ...(assistanceConsent ? { assistanceConsent } : {}),
      }, headers);
      return created;
    },

    // ---------------- V2.2 联络调度 ----------------
    /** 按服务类型匹配联系人；返回 { mode, candidates, hotline, fallback } */
    async resolveContacts(service, elderId) {
      const q = '/contacts/resolve?service=' + encodeURIComponent(service) +
        (elderId ? '&elderId=' + encodeURIComponent(elderId) : '');
      const data = await v2.request('GET', q);
      state.lastSource = 'v2';
      return data;
    },

    async authorizations() {
      return v2.request('GET', '/authorizations');
    },
    async saveAuthorization(payload) {
      return v2.request('POST', '/authorizations', payload);
    },
    async revokeAuthorization(id) {
      return v2.request('DELETE', '/authorizations/' + encodeURIComponent(id));
    },
    async requestAuthorization(payload) {
      return v2.request('POST', '/authorizations/request', payload);
    },
    async authorizationRequests() {
      return v2.request('GET', '/authorizations/requests');
    },
    async decideAuthorizationRequest(id, decision) {
      return v2.request('POST', '/authorizations/requests/' + encodeURIComponent(id) + '/decide', { decision });
    },
    async familyCircle(elderId) {
      const q = '/family/circle' + (elderId ? '?elderId=' + encodeURIComponent(elderId) : '');
      return v2.request('GET', q);
    },
    async familyLinks() { return v2.request('GET', '/family/links'); },
    async createFamilyInvite(relation) { return v2.request('POST', '/family/links', { relation }); },
    async claimFamilyInvite(code) { return v2.request('POST', '/family/links/claim', { code }); },
    async decideFamilyLink(id, decision) { return v2.request('POST', '/family/links/' + encodeURIComponent(id) + '/decide', { decision }); },
    async careToday(elderId) { return v2.request('GET', '/care/today?' + new URLSearchParams(elderId ? { elderId } : {})); },
    async recordCheckin(note) { return v2.request('POST','/care/checkin',{note}); },
    async checkin(id) { return v2.request('GET','/care/checkin/'+encodeURIComponent(id)); },
    async policyOutreach() { return v2.request('GET','/policy-outreach'); },
    async sendPolicy(input) { return v2.request('POST','/policy-outreach',input); },
    async policyOutreachDetail(id) { return v2.request('GET','/policy-outreach/'+encodeURIComponent(id)); },
    async markPolicyRead(id) { return v2.request('POST','/policy-outreach/'+encodeURIComponent(id)+'/read',{}); },
    async followUpPolicy(id,note) { return v2.request('POST','/policy-outreach/'+encodeURIComponent(id)+'/followup',{note}); },
    async careTeam(elderId) {
      const q = '/care-team' + (elderId ? '?elderId=' + encodeURIComponent(elderId) : '');
      return v2.request('GET', q);
    },
    async demoUsers(params = {}) {
      return v2.request('GET', '/demo/users?' + new URLSearchParams(params));
    },
    async demoStatus() { return v2.request('GET', '/demo/status'); },
    async sendV2LoginCode(phone) { return v2.request('POST', '/auth/otp/send', { phone }); },
    async demoElderGraph(elderId = '') {
      return v2.request('GET', '/demo/elder-graph?' + new URLSearchParams({ elderId }));
    },
    async switchDemoUser(userId) {
      const version = ++v2LoginVersion;
      const { token, user } = await v2.request('POST', '/demo/switch', { userId });
      if (version !== v2LoginVersion) return null;
      v2.token = token;
      v2User = user;
      return user;
    },
    async restoreV2User() {
      const version = ++v2LoginVersion;
      const user = await v2.request('GET', '/auth/whoami');
      if (version !== v2LoginVersion) return null;
      v2User = user;
      return user;
    },
    async careTeamCandidates(id) { return v2.request('GET', '/care-team/' + encodeURIComponent(id) + '/candidates'); },
    async assignCareTeam(id, body) { return v2.request('POST', '/care-team/' + encodeURIComponent(id) + '/assign', body); },
    async confirmOrderResult(no) {
      return v2.request('POST', '/orders/' + encodeURIComponent(no) + '/confirm-result', {});
    },
    async familyContacts(elderId) {
      const q = '/contacts/family' + (elderId ? '?elderId=' + encodeURIComponent(elderId) : '');
      return v2.request('GET', q);
    },

    /** 创建会话邀请（不等于接通） */
    async startCall(targetType, targetId, orderNo) {
      return v2.request('POST', '/calls', { targetType, targetId, orderNo });
    },
    async respondCall(sessionId, accept) {
      return v2.request('POST', '/calls/' + sessionId + '/respond', { accept: !!accept });
    },
    async endCall(sessionId) {
      return v2.request('POST', '/calls/' + sessionId + '/end', {});
    },
    async markMissed(sessionId) {
      return v2.request('POST', '/calls/' + sessionId + '/missed', {});
    },

    /** 问诊候诊 */
    async queueConsult(orderNo, note) {
      return v2.request('POST', '/consultations/queue', { orderNo, note });
    },
    async myQueue() {
      return v2.request('GET', '/consultations/queue/me');
    },
    async acceptConsult(queueId) {
      return v2.request('POST', '/consultations/' + queueId + '/accept', {});
    },

    /** 紧急事件 */
    async createEmergency(level) {
      return v2.request('POST', '/emergencies', { level: level || 'urgent' });
    },
    async ackEmergency(id) {
      return v2.request('POST', '/emergencies/' + id + '/ack', {});
    },
    async escalateEmergency(id) {
      return v2.request('POST', '/emergencies/' + id + '/escalate', {});
    },
    async followUpEmergency(id, note) {
      return v2.request('POST', '/emergencies/' + id + '/follow-up', { note });
    },
    async notifications() {
      return v2.request('GET', '/notifications');
    },

    setToken(t) { if (root.localStorage) root.localStorage.setItem(LS_TOKEN, t); },
    getToken() { return (root.localStorage && root.localStorage.getItem(LS_TOKEN)) || ''; },
    clearToken() { if (root.localStorage) root.localStorage.removeItem(LS_TOKEN); },
    getV2Token() { return v2.token; },
    getV2User() { return v2User; },
    clearV2Token() { v2LoginVersion++; v2.token = ''; v2User = null; },
  };

  root.XQB_API = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
