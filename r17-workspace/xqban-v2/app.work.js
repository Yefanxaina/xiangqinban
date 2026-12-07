/* 乡亲办 · 前端演示（原生 JS，无框架、无构建；所有数据为虚构演示数据） */
(function () {
  'use strict';

  const D = window.XQB_DATA;
  const API = window.XQB_API;
  const MOCK = window.XQB_MOCK;
  const V = D.village;

  // ---------------- 基础工具 ----------------
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const pad = (n) => String(n).padStart(2, '0');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const hhmm = (ts) => { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const hhmmss = (ts) => { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
  const ymd = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

  const svg = (inner, size) => `<svg viewBox="0 0 24 24" width="${size || 24}" height="${size || 24}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
  const ICON = {
    cert: svg('<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><circle cx="8.5" cy="10.5" r="2"/><path d="M5.6 16c.5-1.7 1.7-2.6 2.9-2.6s2.4.9 2.9 2.6"/><path d="M14.5 9.5h4.5M14.5 12.5h4.5M14.5 15.5h2.5"/>'),
    rescue: svg('<path d="M2.5 12h3.2l1.8-4.6 3 9.2 2.3-6 1.5 3.1h6.7"/><path d="M17.5 4.2a4 4 0 0 1 0 5.6"/>'),
    clinic: svg('<path d="M6 3.5v5.2a4 4 0 0 0 8 0V3.5"/><path d="M6 3.5h1.6M12.4 3.5H14"/><path d="M10 12.7v2.1a3.6 3.6 0 0 0 7.2 0v-1.6"/><circle cx="17.2" cy="10.4" r="2.1"/>'),
    family: svg('<rect x="2.5" y="6" width="12.5" height="10.5" rx="2.2"/><path d="M15 10.4l5.4-3v9.2L15 13.6z"/>'),
    policy: svg('<path d="M4 10.2v3.6l11 4.2V6L4 10.2z"/><path d="M15 8.4a3.8 3.8 0 0 1 0 7.2"/><path d="M6.4 14.4V19"/><path d="M20 9.5v5"/>'),
    mic: svg('<rect x="9" y="2.6" width="6" height="11" rx="3"/><path d="M5 11.2a7 7 0 0 0 14 0"/><path d="M12 18.2v3"/>'),
    person: svg('<circle cx="12" cy="8.6" r="4"/><path d="M4.2 20.4c1.6-3.6 4.6-5.3 7.8-5.3s6.2 1.7 7.8 5.3"/>'),
    home: svg('<path d="M4 10.5 12 4l8 6.5"/><path d="M6 9.6V20h12V9.6"/>', 22),
    grid: svg('<rect x="3.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.6"/>', 22),
    list: svg('<rect x="4" y="3.6" width="16" height="16.8" rx="2.2"/><path d="M8 8.4h8M8 12h8M8 15.6h5"/>', 22),
    me: svg('<circle cx="12" cy="8.6" r="3.6"/><path d="M5 20c1.4-3.2 4-4.8 7-4.8s5.6 1.6 7 4.8"/>', 22),
    back: svg('<path d="M14.5 5 8 12l6.5 7"/>', 22),
    more: svg('<circle cx="6" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.5" fill="currentColor" stroke="none"/>', 18),
    target: svg('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3"/><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3"/>', 18),
    check: svg('<path d="M4.5 12.5 9.5 17.5 19.5 6.5"/>', 18),
    phone: svg('<path d="M6.5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2.2 2A17 17 0 0 1 4.5 5.7a2 2 0 0 1 2-2.2z"/>', 20),
    chevron: svg('<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>', 18),
  };
  const big = (s, n) => s.replace('width="24" height="24"', `width="${n}" height="${n}"`);

  // ---------------- 全局状态 ----------------
  const LS_SESSION = 'xqban.session';
  const LS_STORE = 'xqban.state.v3';

  let session = null;
  try { session = JSON.parse(localStorage.getItem(LS_SESSION) || 'null'); } catch (e) { session = null; }

  // ---------------- 角色模型 ----------------
  const ROLES = {
    elder:   { name: '老人本人', who: '张桂英', color: '#17724F', home: 'home' },
    family:  { name: '家属', who: '张海燕（女儿）', color: '#C2703D', home: 'familyHome' },
    doctor:  { name: '村医', who: '李建国', color: '#2F6FA8', home: 'staffHome' },
    nurse:   { name: '护理员', who: '陈秋兰', color: '#71579B', home: 'nurseHome' },
    village: { name: '村委', who: '王会计', color: '#0E5238', home: 'villageHome' },
    agent:   { name: '代办员', who: '刘小军', color: '#17684B', home: 'officeHome' },
    town:    { name: '镇级经办', who: '马欣', color: '#17684B', home: 'officeHome' },
  };
  const PHONE_OF_ROLE = {
    elder: '13800000001', agent: '13800000002', village: '13800000003',
    family: '13800000004', doctor: '13800000005', nurse: '13800000011', town: '13800000012',
    familySon: '13800000013',
  };
  const SCOPE_TEXT = {
    ELDER_PROFILE: '查看基本资料', HEALTH_VIEW: '查看健康与用药', ORDER_VIEW: '查看办理记录',
    ORDER_CREATE: '发起代办', ORDER_MATERIAL: '补交材料', ORDER_CONFIRM: '确认结果',
    CONSULT_ASSIST: '问诊预约协助', SOCIAL_ASSIST: '社保协助', MEDICAL_ASSIST: '医保协助',
    CIVIL_ASSIST: '民政补贴协助', AGRI_ASSIST: '惠农协助', EMERGENCY_NOTICE: '紧急通知',
  };
  const rememberedRole = sessionStorage.getItem('xqban.role') || localStorage.getItem('xqban.role');
  const S = {
    orders: D.seedOrders.map((o) => ({ ...o })),
    cert: {},
    consoleTab: 'overview',
    elderQuery: '',
    auto: /(^|[?&])auto=1/.test(location.search),
    loginTab: 'code',
    loginPhone: D.demoUser.phone,
    policyTag: '全部',
    orderFilter: 'all',
    elder: D.hero,
    role: Object.hasOwn(ROLES, rememberedRole) ? rememberedRole : 'elder',
    nav: 'overview',
    big: localStorage.getItem('xqban.big') !== '0',
    fs: Number(localStorage.getItem('xqban.fs') || (localStorage.getItem('xqban.big') === '0' ? 0 : 1)),
  };
  try {
    const raw = localStorage.getItem(LS_STORE);
    if (raw) {
      const saved = JSON.parse(raw);
      if (saved.orders) S.orders = saved.orders;
      if (saved.cert) S.cert = saved.cert;
    }
  } catch (e) { /* ignore */ }

  function persist() {
    try { localStorage.setItem(LS_STORE, JSON.stringify({ orders: S.orders.slice(0, 120), cert: S.cert })); } catch (e) {}
  }

  // 后台配置（村委可改）
  const LS_CONFIG = 'xqban.config';
  function loadConfig() {
    const base = JSON.parse(JSON.stringify(D.defaultConfig));
    try {
      const raw = localStorage.getItem(LS_CONFIG);
      if (raw) Object.assign(base, JSON.parse(raw));
    } catch (e) { /* ignore */ }
    return base;
  }
  const CFG = loadConfig();
  function saveConfig(patch) {
    Object.assign(CFG, patch || {});
    try { localStorage.setItem(LS_CONFIG, JSON.stringify(CFG)); } catch (e) {}
    API.call('adminSaveConfig', CFG).catch(() => {});
  }
  const svcOn = (k) => CFG.services[k] !== false;
  const taskOn = (id) => CFG.tasks[id] !== false;
  const noticeText = (i) => (CFG.notices && CFG.notices[i]) || '';

  if (localStorage.getItem('xqban.big') === null && CFG.bigDefault === false) {
    localStorage.setItem('xqban.big', '0');
  }

  const certOf = (e) => S.cert[e.id] || e.certStatus;
  const certText = (e) => { const c = certOf(e); return c === 'done' ? '已认证' : c === 'overdue' ? '已逾期' : '待认证'; };

  // ---------------- 路由 ----------------
  const TABS = ['home', 'services', 'orders', 'me'];
  const ELDER_ONLY = ['home', 'services', 'orders', 'me', 'voice', 'voiceText', 'certIdentity', 'certFace', 'certSubmit', 'certResult', 'call', 'policyList', 'policyDetail', 'tasks', 'task', 'taskResult', 'tutorial', 'check', 'profile', 'family', 'help', 'settings', 'about', 'orderDetail', 'voiceNav', 'catalog', 'itemDetail', 'itemApply', 'progress', 'sign', 'signVideo', 'consult', 'consultList', 'consultDetail', 'medication', 'weather', 'certHelp', 'powerHelp'];
  const ROLE_PAGES = {
    family: ['familyHome', 'familyOrders', 'familyMe', 'orderDetail', 'catalog', 'itemDetail', 'itemApply', 'progress', 'help', 'about', 'consult', 'consultList', 'consultDetail', 'certHelp', 'powerHelp', 'policyList', 'weather', 'medication', 'sign', 'signVideo', 'familyCircle', 'authNeed', 'demoConsole'],
    doctor: ['staffHome', 'staffTasks', 'staffMe', 'staffSchedule', 'call', 'help', 'about', 'consultList', 'consultDetail', 'demoConsole'],
    nurse: ['nurseHome', 'staffMe', 'staffSchedule', 'call', 'help', 'about', 'medication', 'demoConsole'],
    village: ['villageHome', 'villageOrders', 'villageResidents', 'villageServices', 'villageMe', 'villageAccessibility',
      'residentDetail', 'accountSecurity', 'staffMe', 'staffSchedule', 'orderDetail', 'catalog', 'itemDetail', 'itemApply',
      'progress', 'help', 'about', 'consultList', 'consultDetail', 'demoConsole'],
    agent: ['officeHome','demoConsole','orderDetail','progress','help','about'],
    town: ['officeHome','demoConsole','orderDetail','progress','receiptRegister','help','about'],
  };

  for (const role of ['family','doctor','nurse','village']) ROLE_PAGES[role].push('emergencyDetail', 'workMessages');
  ROLE_PAGES.village.push('villageEmergency', 'materialReview', 'receiptRegister', 'villageAudit', 'consultReschedule');
  ROLE_PAGES.family.push('familyLinks', 'authRequests', 'familyCare');
  ELDER_ONLY.push('familyLinks', 'familyCare');
  ELDER_ONLY.push('messageDetail');
  for (const groups of Object.values(ROLE_PAGES)) groups.push('messageDetail', 'workMessages');
  ROLE_PAGES.doctor.push('doctorSlots','followupList','followupDetail');
  ROLE_PAGES.family.push('doctorProfile','followupList','followupDetail');
  ROLE_PAGES.village.push('consult','doctorProfile');
  ELDER_ONLY.push('doctorProfile','followupList','followupDetail');
  for (const role of ['family','doctor','nurse','village']) ROLE_PAGES[role].push('careTasks','careTask');
  ELDER_ONLY.push('careTasks','careTask');
  ELDER_ONLY.push('policyOutreach','policyNotice','checkinRecord');
  ROLE_PAGES.village.push('policyOutreach','policyNotice');
  ROLE_PAGES.family.push('policyOutreach','policyNotice','checkinRecord');
  ELDER_ONLY.push('emergencyDetail', 'workMessages', 'familyCircle', 'familyPermissions', 'authRequests', 'demoConsole');

  const PUBLIC = ['login', 'register', 'forgot'];
  let route = { name: session ? 'home' : 'login', params: {} };
  let backPending = null;
  let villageEmergencyTimer = null;
  // 通话状态只允许"重置"，永远不置 null，避免 go()/MOUNT.call() 空引用
  const CALL_IDLE = () => ({ status: 'idle', mounted: false, sessionId: null, peer: null, gateway: 'not_configured' });
  let callState = CALL_IDLE();
  let taskResult = null;
  let busy = false;
  let loadingTimer = null;

  function rememberRoute() {
    try { sessionStorage.setItem('xqban.route', JSON.stringify(route)); } catch (e) { /* ignore */ }
  }


  // ---- 事项分发器：按事项编码进入专属页面 ----
  async function dispatchItem(code) {
    const reg = window.XQB_ITEMS || {};
    if (!code) { toast('缺少事项编码'); return; }
    const item = reg[code];
    if (API.getV2Token()) {
      const current = route;
      try {
        const catalogItem = await API.catalogItem(code);
        if (route === current) go('itemDetail', { code: catalogItem.code, category: catalogItem.category });
      } catch (e) {
        if (route === current) toast(e.status === 404 ? '该事项尚未启用线上办理' : e.message);
      }
      return;
    }
    if (!item) { toast('事项不存在：' + code); return; }
    if (!item.page) { toast('该事项尚未配置页面'); return; }
    if (!PAGES[item.page]) {
      toast('「' + item.title + '」页面建设中');
      console.warn('[ITEM_PENDING]', code, item.page);
      return;
    }
    go(item.page, { code: code });
  }
  window.__xqbanDispatch = dispatchItem;

  function defaultRoute() {
    return { name: session ? (ROLES[S.role] || ROLES.elder).home : 'login', params: {} };
  }

  function routeHash(target) {
    const query = new URLSearchParams(target.params);
    query.sort();
    const params = query.toString();
    return '#' + target.name + (params ? '?' + params : '');
  }

  function readRoute() {
    const [name, query] = location.hash.slice(1).split('?');
    if (!Object.hasOwn(PAGES, name)) return null;
    return { name, params: Object.fromEntries(new URLSearchParams(query)) };
  }

  function allowedRoute(target) {
    const auth = PUBLIC.includes(target.name);
    if (!session) return auth ? target : defaultRoute();
    if (target.name === 'demoConsole' && !S.demoEnabled) return defaultRoute();
    if (auth) return target.params.keep ? target : defaultRoute();
    if (target.name === 'familyPermissions' && S.role !== 'elder') return defaultRoute();
    if (target.name === 'avatarEdit' && S.role !== 'elder') return defaultRoute();
    const allowed = ROLE_PAGES[S.role];
    if (allowed && !allowed.includes(target.name)) return defaultRoute();
    if (!allowed && !ELDER_ONLY.includes(target.name) && Object.values(ROLE_PAGES).some((pages) => pages.includes(target.name))) {
      return defaultRoute();
    }
    return target;
  }

  function routeHistory() {
    const entry = history.state && history.state.xqb;
    return entry && entry.hash === location.hash && entry.role === S.role ? entry : null;
  }

  function writeRouteHistory(method, previous = null) {
    const hash = routeHash(route);
    history[method]({ xqb: { hash, role: S.role, previous } }, '', hash);
    rememberRoute();
  }

  function leavePage() {
    if (villageEmergencyTimer) { clearInterval(villageEmergencyTimer); villageEmergencyTimer = null; }
    $('.vg-file-dialog[open]')?.close();
    if (route.name === 'itemApply') saveApplicationDraft();
    loading(false);
    if (carTimer) { clearInterval(carTimer); carTimer = null; }
    stopCamera();
    stopVoice();
    if (route.name === 'call') {
      const { capTimer, sessionId } = callState || {};
      if (capTimer) clearInterval(capTimer);
      callState = CALL_IDLE();
      if (sessionId && API.getV2Token()) {
        API.endCall(sessionId).catch((err) => console.warn('[call] 结束同步失败', err.message));
      }
    }
  }

  window.addEventListener('popstate', () => {
    const pending = backPending;
    backPending = null;
    const target = allowedRoute((pending?.role===S.role && pending.target) || readRoute() || defaultRoute());
    leavePage();
    const entry = routeHistory();
    route = target;
    writeRouteHistory('replaceState', entry && entry.hash === routeHash(route) ? entry.previous : null);
    render();
  });

  function go(name, params, { replace = false, resetHistory = false } = {}) {
    const target = allowedRoute({ name, params: params || {} });
    const sourceHash = routeHash(route);
    if (!resetHistory && sourceHash === routeHash(target)) return;
    let entry = routeHistory();
    if (!resetHistory && location.hash !== sourceHash) {
      writeRouteHistory('replaceState');
      entry = null;
    }
    const previous = resetHistory ? null : replace ? entry?.previous : route;
    leavePage();
    route = target;
    writeRouteHistory(replace || resetHistory ? 'replaceState' : 'pushState', previous);
    render();
  }

  function back() {
    if (backPending) return;
    const previous = routeHistory()?.previous;
    if (previous && Object.hasOwn(PAGES, previous.name) && allowedRoute(previous) === previous && history.length > 1) {
      backPending = {role:S.role,target:previous};
      history.back();
      return;
    }
    const roleOrders = { family: 'familyOrders', village: 'villageOrders', town:'officeHome', agent:'officeHome' };
    const parents = {
      register: 'login', forgot: 'login',
      catalog: 'services', itemDetail: 'catalog', itemApply: 'itemDetail', ssPensionCert: 'services',
      pick: 'services', policyList: 'services', policyDetail: 'policyList', rescue: 'services',
      certIdentity: 'services', certFace: 'certIdentity', certSubmit: 'certFace',
      certResult: 'orders', progress: 'orderDetail', orderDetail: roleOrders[S.role] || 'orders',
      task: 'tasks', taskResult: 'tasks', tutorial: 'services',
      settings: 'me', help: 'me', about: 'me', profile: 'me', family: 'me', familyPermissions: 'family',
      familyCircle: S.role === 'family' ? 'familyHome' : 'family', authNeed: 'familyHome', authRequests: S.role === 'elder' ? 'me' : 'familyMe', demoConsole: defaultRoute().name,
      familyLinks: S.role === 'elder' ? 'family' : 'familyMe', familyCare: S.role === 'elder' ? 'me' : 'familyHome', messageDetail: 'workMessages',
      doctorProfile: 'consult', doctorSlots: 'staffHome', followupDetail:'followupList', followupList:S.role==='doctor'?'staffHome':'familyCare',
      careTask:'careTasks', careTasks:({doctor:'staffHome',nurse:'nurseHome',village:'villageHome'})[S.role] || 'familyCare',
      receiptRegister:'orderDetail',
      policyNotice:'policyOutreach', policyOutreach:S.role==='village'?'villageServices':'policyList', checkinRecord:'familyCare',
      sign: S.role === 'family' ? 'familyMe' : 'me', signVideo: 'sign', consultDetail: 'consultList', consultList: defaultRoute().name, consult: S.role === 'family' ? 'familyHome' : 'services',
      medication: defaultRoute().name, weather: defaultRoute().name, certHelp: defaultRoute().name, powerHelp: defaultRoute().name, avatarEdit: 'me', staffSchedule: 'staffMe',
    };
    let parent = parents[route.name] || defaultRoute().name;
    if (S.role === 'village') parent = ({
      catalog: 'villageServices', staffSchedule: 'villageMe', villageAccessibility: 'villageMe',
      help: 'villageMe', about: 'villageMe', accountSecurity: 'villageMe',
      residentDetail: 'villageResidents', workMessages: 'villageMe',
      emergencyDetail: 'villageEmergency', villageEmergency: 'villageHome', materialReview: 'orderDetail',
      receiptRegister: 'orderDetail', villageAudit: 'orderDetail', consultReschedule: 'consultDetail',
    })[route.name] || parent;
    const params = {};
    if (['progress','materialReview','receiptRegister','villageAudit','consultReschedule'].includes(route.name) && route.params.no) params.no = route.params.no;
    if (route.name === 'itemApply') {
      params.code = route.params.code;
      if (route.params.category) params.category = route.params.category;
    }
    if (['itemDetail', 'itemApply'].includes(route.name) && route.params.elderId) params.elderId = route.params.elderId;
    if (route.name === 'catalog' && S.role === 'family') parent = 'familyHome';
    if (route.name === 'catalog' && S.role === 'village' && route.params.elderId) {
      parent = 'residentDetail';
      params.id = route.params.elderId;
    }
    if (route.name === 'itemDetail') {
      const category = route.params.category || (S.itemDetail?.code === route.params.code && S.itemDetail.category);
      if (category) params.category = category;
      else parent = 'services';
    }
    go(parent, params, { resetHistory: true });
  }

  function switchTab(name) {
    go(name);
  }

  async function setRole(role) {
    if (!ROLES[role]) return;
    if (!S.demoEnabled) return;
    if (session && session.token !== 'demo' && role !== S.role) {
      if (rolePick) rolePick.value = S.role;
      toast('请使用对应角色的账号登录');
      return;
    }
    leavePage();
    API.clearV2Token();
    applicationDrafts.clear();
    applicationRequests.clear();
    S.ownOrders = null;
    S.orderDetailView = null;
    S.familyView = null;
    S.rescueState = null;
    S.familyList = [];
    S.role = role;
    S.me = null;
    try { sessionStorage.setItem('xqban.role', role); } catch (e) {}
    S.consoleView = role === 'doctor' ? 'doctor' : role === 'nurse' ? 'nurse' : 'village';
    S.nav = 'overview';
    go(ROLES[role].home, {}, { resetHistory: true });
    if (!session) return;
    try {
      const user = await API.loginV2(PHONE_OF_ROLE[role], role);
      if (!user || S.role !== role) return;
      render();
      toast(`已切换到：${ROLES[role].name} · ${user.name}`);
    } catch (e) {
      if (S.role === role) toast('办理账号登录失败：' + e.message);
    }
  }

  // ---------------- 交互反馈 ----------------
  function toast(msg, ms) {
    const t = $('#toast');
    if (!t) return;
    t.textContent = msg || '已处理';   // 避免空文案渲染成黑块
    t.classList.add('on');
    clearTimeout(t._h);
    t._h = setTimeout(() => t.classList.remove('on'), ms || 2200);
  }

  function speak(text) {
    try {
      if (!window.speechSynthesis) return;
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'zh-CN';
      u.rate = 0.92;
      window.speechSynthesis.speak(u);
    } catch (e) { /* ignore */ }
  }

  function loading(on, text) {
    const el = $('#loading');
    if (!el) return;
    el.classList.toggle('on', !!on);
    const t = el.querySelector('span');
    if (t) t.textContent = text || '处理中…';
    clearTimeout(loadingTimer);
    // 看门狗：任何路径忘记关闭都不会永久卡住页面
    if (on) {
      loadingTimer = setTimeout(() => {
        el.classList.remove('on');
        console.warn('[loading] 超时自动关闭，最后提示：', (t && t.textContent) || '');
      }, 8000);
    }
  }

  // ---------------- 摄像头 ----------------
  const media = { stream: null, timer: null };

  async function startCamera(videoEl) {
    stopCamera();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return false;
    try {
      const stream = await Promise.race([
        navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 960 } },
          audio: false,
        }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('camera-timeout')), 1600)),
      ]);
      media.stream = stream;
      if (videoEl) {
        videoEl.srcObject = stream;
        videoEl.setAttribute('playsinline', '');
        videoEl.play().catch(() => {});
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function stopCamera() {
    if (media.stream) {
      media.stream.getTracks().forEach((t) => t.stop());
      media.stream = null;
    }
    if (media.timer) { clearInterval(media.timer); media.timer = null; }
  }

  // ---------------- 语音模拟 ----------------
  let voiceTimers = [];
  function stopVoice() {
    voiceTimers.forEach(clearTimeout);
    voiceTimers = [];
    if (window.speechSynthesis) { try { window.speechSynthesis.cancel(); } catch (e) {} }
  }
  const later = (ms, fn) => { const id = setTimeout(fn, ms); voiceTimers.push(id); return id; };

  // ---------------- 页面骨架 ----------------
  const NAV_TITLE = {
    officeHome: '经办工作台',
    familyLinks: '关系确认', familyCare: '今日关怀', messageDetail: '消息详情',
    doctorProfile: '村医详情', doctorSlots: '预约时段', followupList: '健康随访', followupDetail: '随访记录',
    careTasks: '护理任务', careTask: '护理任务详情',
    policyOutreach: '村级政策通知', policyNotice: '政策通知详情', checkinRecord: '报平安记录',
    villageHome: '村级工作台', villageOrders: '工单管理', villageResidents: '村民服务', villageServices: '业务管理',
    villageMe: '个人工作中心', villageAccessibility: '字体与无障碍', residentDetail: '村民档案',
    villageEmergency: '紧急事件', emergencyDetail: '响应详情', materialReview: '材料核验', receiptRegister: '回执登记',
    villageAudit: '办理记录', workMessages: '消息与通知', consultReschedule: '协调改约',
    accountSecurity: '账号与安全',
    catalog: '事项办理', itemDetail: '事项详情', itemApply: '填写申请', progress: '办理进度', familyPermissions: '家属授权', nurseHome: '护理台', staffSchedule: '值班排班',
    sign: '手语视频教程', signVideo: '手语视频', consult: '预约村医', consultList: '问诊预约', consultDetail: '预约详情',
    medication: '用药提醒', weather: '天气预报', certHelp: '认证办理指南', powerHelp: '生活缴费',
    familyHome: '家庭照护', familyOrders: '办理记录', familyMe: '我的', familyCircle: '家庭与服务关系',
    authNeed: '需要老人授权', authRequests: '授权申请', demoConsole: '演示控制台',
    home: '乡亲办', services: '服务大厅', orders: '我的办理', me: '我的',
    login: '登录', register: '注册', forgot: '找回密码',
    voice: '正在听您说', certIdentity: '养老金认证', certFace: '核验指引', certSubmit: '提交指引', certResult: '认证结果查询',
    pick:'选择联系人', rescue:'紧急求助', staffHome:'村医工作台', staffTasks:'问诊待办', staffMe:'我的',
    contact:'联系与帮助', avatarEdit:'更换头像', ssPensionCert:'养老金认证协助',
    call: '视频通话', policyList: '政策播报', policyDetail: '政策详情', help: '帮助中心',
    orderDetail: '办理详情', profile: '我的档案', settings: '设置', about: '关于乡亲办', family: '我的家人',
    tasks: '全部办事', task: '办事指南', taskResult: '办理结果',
    voiceNav: '语音直达', tutorial: '图文教程', check: '设备自检',
  };

  function statusBar() {
    const d = new Date();
    return `<div class="m-status">
      <span class="t">${pad(d.getHours())}:${pad(d.getMinutes())}</span>
      <span class="r">
        <svg width="17" height="11" viewBox="0 0 17 11" fill="currentColor"><rect x="0" y="7" width="3" height="4" rx=".6"/><rect x="4.5" y="5" width="3" height="6" rx=".6"/><rect x="9" y="2.5" width="3" height="8.5" rx=".6"/><rect x="13.5" y="0" width="3" height="11" rx=".6"/></svg>
        <svg width="16" height="12" viewBox="0 0 16 12" fill="currentColor"><path d="M8 11.2 5.6 8.6a3.4 3.4 0 0 1 4.8 0L8 11.2zM8 6.2c-1.6 0-3 .6-4.1 1.7L2.4 6.4A8 8 0 0 1 8 4.2a8 8 0 0 1 5.6 2.2l-1.5 1.5A5.8 5.8 0 0 0 8 6.2zM8 1.9c-2.5 0-4.8.9-6.5 2.5L0 2.9A11.6 11.6 0 0 1 8 0c3 0 5.9 1.1 8 3l-1.5 1.5A9.6 9.6 0 0 0 8 1.9z"/></svg>
        <svg width="25" height="12" viewBox="0 0 25 12" fill="none"><rect x=".5" y=".5" width="21" height="11" rx="3" stroke="currentColor" opacity=".4"/><rect x="2" y="2" width="16" height="8" rx="1.8" fill="currentColor"/><path d="M23 4.2v3.6c.9-.3 1.4-1 1.4-1.8s-.5-1.5-1.4-1.8z" fill="currentColor" opacity=".5"/></svg>
      </span>
    </div>`;
  }

  function navBar() {
    const isTab = route.name === defaultRoute().name || TABS.includes(route.name) ||
      (S.role === 'village' && ROLE_TAB_ITEMS.village.some(([name]) => name === route.name));
    const title = route.name === 'voice' && voiceState.mode === 'text' ? '打字办事' : NAV_TITLE[route.name] || '乡亲办';
    const online = API.online;
    return `<div class="m-nav">
      <div class="m-nav-left">${isTab || route.name === 'login' ? '' : `<button type="button" class="m-back" data-act="back" aria-label="返回上一级">${ICON.back}</button>`}</div>
      <div class="m-nav-title">${esc(title)}${online === false ? '<i class="offline" title="演示后端未启动，使用本地模拟接口">本地</i>' : ''}</div>
      <div class="m-nav-right">
        <button type="button" class="m-bigbtn ${S.fs ? 'on' : ''}" data-act="toggle-big" title="切换字号" aria-label="切换字号，当前为${['标准字号', '大字', '特大字'][S.fs || 0]}">${['字', '大', '特'][S.fs || 0]}</button>
        <div class="m-capsule" role="group" aria-label="小程序操作">
          <button type="button" data-act="open-more" aria-haspopup="dialog" aria-controls="phoneMore" aria-label="更多服务" title="更多服务"><span class="capsule-dots" aria-hidden="true"></span></button>
          <button type="button" data-act="minimize-phone" aria-label="最小化小程序" title="最小化小程序"><span class="capsule-dash" aria-hidden="true"></span></button>
          <button type="button" data-act="phone-home" aria-label="返回首页" title="返回首页" ${route.name === defaultRoute().name ? 'disabled' : ''}><span class="capsule-circle" aria-hidden="true"></span></button>
        </div>
      </div>
    </div>`;
  }

  function moreDialog() {
    const items = [
      ['help', '帮助中心', '使用指南与常见问题'],
      ['about', '关于乡亲办', '平台介绍与版本信息'],
      ['settings', '设置', '字体、语音及隐私设置'],
    ].filter(([name]) => allowedRoute({ name, params: {} }).name === name);
    return `<dialog id="phoneMore" class="more-sheet" aria-labelledby="phoneMoreTitle">
      <div class="more-head"><b id="phoneMoreTitle">更多服务</b><button type="button" class="more-x" data-act="close-more" aria-label="关闭更多服务">×</button></div>
      ${items.map(([name, label, desc]) => `
        <button type="button" class="more-item" data-act="more-go" data-to="${name}">
          <span class="more-txt"><b>${label}</b><span>${desc}</span></span>
          ${ICON.chevron}
        </button>`).join('')}
      ${session ? '' : '<p class="page-p">登录后可查看帮助和设置。</p>'}
    </dialog>`;
  }

  function fabMic() {
    return `<button class="fab-mic" data-act="voice" aria-label="说话办事">
      <i class="fab-ring"></i>${ICON.mic}
    </button>`;
  }

  const ROLE_TAB_ITEMS = {
    elder: [
      ['home', '首页', ICON.home],
      ['services', '服务', ICON.grid],
      ['orders', '办理', ICON.list],
      ['me', '我的', ICON.me],
    ],
    family: [
      ['familyHome', '首页', ICON.home],
      ['familyCare', '关怀', ICON.family],
      ['familyOrders', '办理', ICON.list],
      ['familyMe', '我的', ICON.me],
    ],
    doctor: [
      ['staffHome', '工作台', ICON.grid],
      ['staffTasks', '待办', ICON.list],
      ['staffMe', '我的', ICON.me],
    ],
    nurse: [
      ['nurseHome', '工作台', ICON.grid],
      ['medication', '用药', ICON.list],
      ['staffMe', '我的', ICON.me],
    ],
    village: [
      ['villageHome', '工作台', ICON.grid],
      ['villageOrders', '工单', ICON.list],
      ['villageResidents', '村民', ICON.person],
      ['villageServices', '服务', ICON.grid],
      ['villageMe', '我的', ICON.me],
    ],
  };

  function tabBar() {
    const items = ROLE_TAB_ITEMS[S.role] || ROLE_TAB_ITEMS.elder;
    return `<div class="m-tabbar">${items.map(([k, label, icon]) => `
      <button class="m-tab ${route.name === k ? 'on' : ''}" data-act="tab" data-tab="${k}" ${route.name === k ? 'aria-current="page"' : ''}>
        <span class="ico">${icon}</span><span class="lbl">${label}</span>
      </button>`).join('')}</div>`;
  }

  const PAGES = {};
  const MOUNT = {};

  // ================= 事项专属页：养老待遇资格认证（SS_PENSION_CERT） =================
  const ITEM_SS = 'SS_PENSION_CERT';

  PAGES.ssPensionCert = () => {
    const item = (window.XQB_ITEMS || {})[ITEM_SS] || {};
    const steps = item.steps || ['身份核验', '官方认证', '结果反馈'];
    const sub = S.ssSub || {};
    const order = sub.order;
    return `<div class="page pad-top">
      <div class="page-h2">养老待遇资格认证</div>
      <p class="page-p">协助老人完成养老金领取资格认证；平台只做协助与转交，不代表官方认证结果。</p>

      <div class="sec"><div class="sec-head"><h3>这是什么</h3></div>
        <div class="card pad">
          <div class="kv"><span>适用对象</span><b>按月领取养老金、需年检认证的人员</b></div>
          <div class="kv"><span>办理频次</span><b>按当地规定周期认证（通常每年一次）</b></div>
        </div>
      </div>

      <div class="sec"><div class="sec-head"><h3>政策与办理渠道</h3></div>
        <div class="card pad">
          <div class="kv"><span>政策依据</span><b>${esc((item.policy && item.policy.name) || '领取养老金人员待遇资格认证办事指南')}</b></div>
          <div class="kv"><span>主管部门</span><b>${esc((item.policy && item.policy.official) || '人力资源和社会保障部门')}</b></div>
          <div class="kv"><span>官方渠道</span><b>${esc((item.policy && item.policy.entry) || '国家社会保险公共服务平台 / 掌上12333')}</b></div>
        </div>
        <div class="tips">${esc((item.policy && item.policy.note) || '官方渠道可线上办理，无需材料、即时办结、免费；村级仅协助。')}</div>
      </div>

      <div class="sec"><div class="sec-head"><h3>材料</h3></div>
        <div class="card pad">
          <div class="kv"><span>官方线上认证</span><b>无需材料</b></div>
          <div class="kv"><span>村级协助核对</span><b>身份信息、联系方式</b></div>
        </div>
        <div class="tips">不要把身份证、社保卡当成本事项的必交材料。</div>
      </div>

      <div class="sec"><div class="sec-head"><h3>办理流程</h3></div>
        <div class="card pad">
          ${steps.map((x, i) => `<div class="kv"><span>0${i + 1}</span><b>${esc(x)}</b></div>`).join('')}
        </div>
      </div>

      ${order ? `<div class="sec"><div class="sec-head"><h3>我的协助申请</h3></div>
        <div class="card pad">
          <div class="kv"><span>工单编号</span><b>${esc(order.no)}</b></div>
          <div class="kv"><span>当前状态</span><b>${esc(legacyCertificationStateText(order.state))}</b></div>
          <div class="kv"><span>事项编码</span><b>${ITEM_SS}</b></div>
        </div>
        <div class="tips">村委提交协助申请 ≠ 官方认证成功；认证结果以官方渠道回执为准。</div>
      </div>` : `
      <div class="sec"><div class="sec-head"><h3>提交协助申请</h3></div>
        <div class="card pad">
          <input id="ssName" class="input-line" placeholder="申请人姓名" value="${esc((S.elder && S.elder.name) || '')}">
          <input id="ssPhone" class="input-line" placeholder="联系电话（11 位）" inputmode="numeric" maxlength="11" style="margin-top:10px" value="">
          <select id="ssWay" class="input-line" style="margin-top:10px">
            <option value="self">本人办理</option>
            <option value="family">家属协助</option>
            <option value="village">村委代办协助</option>
          </select>
          <input id="ssNote" class="input-line" placeholder="备注（可选）" style="margin-top:10px">
          <button class="btn btn-primary btn-block" data-act="ss-submit" style="margin-top:12px">提交协助申请</button>
        </div>
        <div class="tips">提交后由村委受理并协助对接官方渠道，不会自动变成“认证成功”。</div>
      </div>`}

      <button class="btn btn-ghost btn-block" data-act="tab" data-tab="services" style="margin-top:14px">返回服务大厅</button>
      <div class="page-foot">事项编码 ${ITEM_SS} · 页面依据事项注册表生成</div>
    </div>`;
  };

  function legacyCertificationStateText(st) {
    return ({ pending_accept: '待村委受理', accepted: '已受理', processing: '办理中', done: '已办结', terminated: '已终止' })[st] || (st || '待受理');
  }

  function render({ mountPage = true } = {}) {
    route = allowedRoute(route);
    const pageRenderer = PAGES[route.name];
    if (typeof pageRenderer !== 'function') {
      console.error('[PAGE_NOT_FOUND]', route.name);
      const hostEl = $('#phone');
      if (hostEl) hostEl.innerHTML = statusBar() + navBar() + '<div class="m-body"><div class="page"><div class="page-h2">页面加载异常</div>' + '<p class="page-p">未找到页面：' + route.name + '</p>' + '<button class="btn btn-ghost btn-block" data-act="go" data-to="home">返回首页</button></div></div>' + moreDialog();
      return;
    }
    const page = pageRenderer;
    const auth = PUBLIC.includes(route.name);
    $('#phone').classList.toggle('auth-mode', auth);
    $('#phone').classList.toggle('big', (S.fs || 0) >= 1);
    $('#phone').classList.toggle('big2', (S.fs || 0) >= 2);
    $('#phone').classList.toggle('green-top', S.role === 'elder' && route.name === 'home');
    $('#phone').classList.toggle('village-ui', S.role === 'village' && !auth);
    $('#phone').classList.toggle('workbench-ui', ['family', 'doctor', 'nurse'].includes(S.role) && !auth);

    const roleTabs = ROLE_TAB_ITEMS[S.role] || ROLE_TAB_ITEMS.elder;
    const isElderTab = roleTabs.some((it) => it[0] === route.name);
    const full = route.name === 'voiceNav';
    const html = full
      ? `${statusBar()}<div class="m-body vn-full">${page()}</div>`
      : `${statusBar()}${navBar()}<div class="m-body ${S.role === 'elder' ? '' : 'role-body'}">${page()}</div>${isElderTab ? (S.role !== 'elder' || !['orders', 'me'].includes(route.name) ? '' : fabMic()) + tabBar() : ''}${moreDialog()}`;
    const host = $('#phone');
    host.innerHTML = html;
    const mount = MOUNT[route.name];

    if (mountPage && mount) { try { mount(); } catch (e) { console.error(e); } }
    renderConsole();

    if (S.auto) autoDrive();
  }

  // ---------------- 组件 ----------------
  const cell = (label, value, act, extra) => `
    <div class="cell" ${act ? `data-act="${act}"` : ''}>
      <span class="cell-label">${label}</span>
      <span class="cell-value">${value || ''}</span>
      <span class="cell-arrow">${ICON.chevron}</span>
    </div>`;

  const cellRaw = (inner) => `<div class="cell">${inner}</div>`;

  const pill = (text, cls) => `<span class="pill ${cls || ''}">${text}</span>`;

  const certPill = (e) => {
    const c = certOf(e);
    return pill(certText(e), c === 'done' ? 'done' : c === 'overdue' ? 'overdue' : 'pending');
  };

  // ---------------- 登录 / 注册 / 找回 ----------------
  PAGES.login = () => {
    const tab = S.loginTab;
    return `<div class="auth">
      <div class="auth-head">
        <img src="assets/logo.jpg" class="auth-logo" alt="乡亲办">
        <div class="auth-name">乡亲办</div>
        <div class="auth-slogan">开口即办 · ${esc(V.town)}${esc(V.name)}数字助老服务</div>
      </div>

      <div class="auth-card">
        <div class="auth-tabs">
          <button class="${tab === 'code' ? 'on' : ''}" data-act="login-tab" data-tab="code">验证码登录</button>
          <button class="${tab === 'pwd' ? 'on' : ''}" data-act="login-tab" data-tab="pwd">密码登录</button>
        </div>

        <div class="field">
          <span class="f-label">手机号</span>
          <input id="fPhone" type="tel" maxlength="11" value="${esc(S.loginPhone)}" placeholder="请输入手机号">
        </div>

        ${tab === 'code' ? `
          <div class="field">
            <span class="f-label">验证码</span>
            <input id="fCode" type="tel" maxlength="6" placeholder="6 位验证码">
            <button class="code-btn" id="btnCode" data-act="send-code">获取验证码</button>
          </div>` : `
          <div class="field">
            <span class="f-label">密码</span>
            <input id="fPwd" type="password" maxlength="12" placeholder="6 位数字密码">
          </div>`}

        <button class="btn btn-primary btn-block" data-act="login">登 录</button>

        <div class="auth-links">
          <button data-act="go" data-to="register">注册新账号</button>
          <span class="dot">·</span>
          <button data-act="go" data-to="forgot">忘记密码</button>
        </div>

        <div class="auth-divider"><span>其他方式</span></div>
        ${S.demoEnabled ? '<button class="btn btn-ghost btn-block" data-act="wx-login">进入演示</button>' : ''}
      </div>

      ${S.demoEnabled ? `<div class="auth-tip">演示账号 ${D.demoUser.phone}</div>` : ''}
      <div class="auth-foot">登录即表示同意《用户协议》《隐私政策》<br>本页所有数据均为虚构演示数据</div>
    </div>`;
  };

  PAGES.register = () => `<div class="auth">
    <div class="auth-head small">
      <div class="auth-name">注册账号</div>
      <div class="auth-slogan">为家人开通乡亲办，代办更方便</div>
    </div>
    <div class="auth-card">
      <div class="field"><span class="f-label">手机号</span><input id="rPhone" type="tel" maxlength="11" placeholder="请输入手机号"></div>
      <div class="field"><span class="f-label">验证码</span><input id="rCode" type="tel" maxlength="6" placeholder="6 位验证码"><button class="code-btn" data-act="send-code" data-scope="r">获取验证码</button></div>
      <div class="field"><span class="f-label">姓名</span><input id="rName" maxlength="20" placeholder="请输入真实姓名"></div>
      <div class="field"><span class="f-label">密码</span><input id="rPwd" type="password" maxlength="6" placeholder="设置 6 位数字密码"></div>
      <button class="btn btn-primary btn-block" data-act="register">注 册</button>
      <div class="auth-links"><button data-act="go" data-to="login">已有账号，返回登录</button></div>
    </div>
    <div class="auth-foot">注册信息仅保存在本次演示的本地内存中</div>
  </div>`;

  PAGES.forgot = () => `<div class="auth">
    <div class="auth-head small">
      <div class="auth-name">找回密码</div>
      <div class="auth-slogan">验证手机号后重设 6 位数字密码</div>
    </div>
    <div class="auth-card">
      <div class="field"><span class="f-label">手机号</span><input id="gPhone" type="tel" maxlength="11" placeholder="请输入注册手机号"></div>
      <div class="field"><span class="f-label">验证码</span><input id="gCode" type="tel" maxlength="6" placeholder="6 位验证码"><button class="code-btn" data-act="send-code" data-scope="g">获取验证码</button></div>
      <div class="field"><span class="f-label">新密码</span><input id="gPwd" type="password" maxlength="6" placeholder="6 位数字密码"></div>
      <button class="btn btn-primary btn-block" data-act="reset">重置密码</button>
      <div class="auth-links"><button data-act="go" data-to="login">返回登录</button></div>
    </div>
    <div class="auth-foot">演示环境验证码固定为 123456</div>
  </div>`;

  // ---------------- 首页（适老：大字、大按钮、语音优先） ----------------
  const AVATAR_SVG = `<svg viewBox="0 0 120 120" aria-label="老人头像">
    <defs><clipPath id="cpA"><rect width="120" height="120" rx="24"/></clipPath>
    <linearGradient id="bgA" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F7DFC2"/><stop offset="1" stop-color="#E7C39C"/></linearGradient></defs>
    <g clip-path="url(#cpA)">
      <rect width="120" height="120" fill="url(#bgA)"/>
      <circle cx="92" cy="26" r="26" fill="#fff" opacity=".18"/>
      <path d="M8 122c2-24 22-36 52-36s50 12 52 36z" fill="#2F6FA8"/>
      <path d="M60 84c9 0 16 4 17 11l-17 9-17-9c1-7 8-11 17-11z" fill="#F4F1E9"/>
      <rect x="50" y="72" width="20" height="20" rx="10" fill="#E3AC83"/>
      <ellipse cx="60" cy="53" rx="25" ry="28" fill="#F0BE96"/>
      <path d="M34 52c0-19 12-30 26-30s26 11 26 30c-3-8-9-13-16-14-7-1-12 2-20 2-9 0-14 4-16 12z" fill="#D7D2C9"/>
      <circle cx="60" cy="22" r="10" fill="#D7D2C9"/>
      <ellipse cx="35.5" cy="57" rx="4" ry="5.5" fill="#EDB78E"/>
      <ellipse cx="84.5" cy="57" rx="4" ry="5.5" fill="#EDB78E"/>
      <g stroke="#6E5B49" stroke-width="1.8" fill="none"><circle cx="49" cy="54" r="8"/><circle cx="71" cy="54" r="8"/><path d="M57 54h6M41 53l-5 1M79 53l5 1"/></g>
      <path d="M45 55c1.6-1.6 5-1.6 6.6 0M68.4 55c1.6-1.6 5-1.6 6.6 0" stroke="#3B3229" stroke-width="2.2" stroke-linecap="round" fill="none"/>
      <path d="M53 68c2.6 2.2 11.4 2.2 14 0" stroke="#B3705A" stroke-width="2.2" stroke-linecap="round" fill="none"/>
      <ellipse cx="42" cy="63" rx="6" ry="3.6" fill="#E89A82" opacity=".45"/>
      <ellipse cx="78" cy="63" rx="6" ry="3.6" fill="#E89A82" opacity=".45"/>
    </g></svg>`;

  PAGES.home = () => {
    const e = S.elder;
    const recent = S.orders.filter((o) => o.elderId === e.id).slice(0, 3);
    return `<div class="page emerg">
      <div class="em-hero">
        <div class="em-ico">${ICON.rescue}</div>
        <h2>紧急呼叫</h2>
      </div>

      <div class="em-card">
        <p class="em-desc">方言语音智能服务：支持多地方言识别与紧急求助</p>
        <button type="button" class="em-call" data-act="rescue-start"><span>一键呼叫</span></button>
        <div class="em-rows">
          <div class="em-row"><span class="em-rk">服务时间</span><span class="em-rv">7 × 24 小时</span></div>
          <div class="em-row"><span class="em-rk">客服电话</span><span class="em-rv">未配置（演示环境）</span></div>
        </div>
      </div>

      <div class="em-note">演示环境：不会真的拨号；正式版将通知值班村医、家属与村委</div>
      <div class="page-foot">${esc(V.fullName)}<br>数据为虚构演示数据</div>
    </div>`;
  };

  let carTimer = null;
  MOUNT.home = () => {
    const track = document.getElementById('cardTrack');
    const dots = Array.from(document.querySelectorAll('#cardDots i'));
    if (!track || !dots.length) return;
    let idx = 0;
    const step = () => track.clientWidth + 12;
    const paint = () => dots.forEach((d, i) => d.classList.toggle('on', i === idx));
    const goTo = (i, smooth) => {
      idx = (i + dots.length) % dots.length;
      track.scrollTo({ left: step() * idx, behavior: smooth === false ? 'auto' : 'smooth' });
      paint();
    };
    track.addEventListener('scroll', () => {
      const i = Math.round(track.scrollLeft / step());
      if (i !== idx && i >= 0 && i < dots.length) { idx = i; paint(); }
    });
    dots.forEach((d, i) => d.addEventListener('click', () => { goTo(i); restart(); }));
    function restart() {
      if (carTimer) clearInterval(carTimer);
      carTimer = setInterval(() => goTo(idx + 1), 5200);
    }
    track.addEventListener('pointerdown', () => { if (carTimer) clearInterval(carTimer); });
    track.addEventListener('pointerup', restart);
    restart();
  };

  // ---------------- 全部办事（16 项） ----------------
  PAGES.tasks = () => `<div class="page">
    <div class="sec pad-top">
      <h2 class="page-h2">全部办事</h2>
      <p class="page-p">想办哪件就点哪件，点不动就说一句，村里帮您办。</p>
    </div>

    <button class="huge-voice small" data-act="voice">
      <span class="hv-mic">${ICON.mic}</span>
      <span class="hv-text"><b>说一句，我来找</b><i>比如“我要办养老金认证”</i></span>
    </button>

    ${D.taskGroups.filter((g) => g.items.some((it) => taskOn(it.id))).map((g) => `
      <div class="sec">
        <div class="sec-head"><h3>${esc(g.name)}</h3><span class="sec-tip">${esc(g.desc)}</span></div>
        <div class="task-list">
          ${g.items.filter((it) => taskOn(it.id)).map((it) => `
            <button class="task-row" data-act="task" data-id="${it.id}">
              <span class="tr-ico" style="color:${g.color};background:${g.color}14">${ICON[TASK_ICON[it.id] || "cert"]}</span>
              <span class="tr-main"><b>${esc(it.name)}</b><i>${esc(it.sub)}</i></span>
              <span class="tr-go">去办</span>
            </button>`).join('')}
        </div>
      </div>`).join('')}

    <div class="page-foot">共 ${D.tasks.length} 件事 · 都能语音办理或叫村委代办</div>
  </div>`;

  const TASK_ICON = {
    cert: 'cert', record: 'list', card: 'cert', subsidy: 'policy',
    insurance: 'clinic', reimburse: 'list', appoint: 'clinic', medicine: 'clinic',
    farm: 'policy', poor: 'person', disabled: 'person',
    power: 'policy', mobile: 'phone', buy: 'family',
    proxy: 'person', village: 'phone', feedback: 'list',
  };

  // ---------------- 单件办事 ----------------
  PAGES.task = () => {
    const t = D.tasks.find((x) => x.id === route.params.id) || D.tasks[0];
    const color = t.color || '#0e8a3e';
    return `<div class="page">
      <div class="task-head" style="background:linear-gradient(150deg,${color},${color}cc)">
        <div class="th-name">${esc(t.name)}</div>
        <div class="th-sub">${esc(t.sub)}</div>
      </div>

      ${t.need.length ? `
        <div class="sec">
          <div class="sec-head"><h3>要带什么</h3></div>
          <div class="card pad"><div class="chips big">${t.need.map((n) => `<span class="chip">${esc(n)}</span>`).join('')}</div></div>
        </div>` : ''}

      <div class="sec">
        <div class="sec-head"><h3>怎么办</h3></div>
        <div class="card pad">
          ${t.steps.map((s, i) => `<div class="step-row"><i>${i + 1}</i><span>${esc(s)}</span></div>`).join('')}
        </div>
      </div>

      <div class="sec">
        ${t.type === 'cert'
          ? '<button class="btn btn-primary btn-block big" data-act="go" data-to="certIdentity">现在就开始认证</button>'
          : t.type === 'call'
            ? '<button class="btn btn-primary btn-block big" data-act="call" data-type="village">现在就打给村委值班人员</button>'
            : t.type === 'query'
              ? '<button class="btn btn-primary btn-block big" data-act="task-run" data-id="' + t.id + '">帮我查一下</button>'
              : '<button class="btn btn-primary btn-block big" data-act="task-run" data-id="' + t.id + '">让村里帮我办</button>'}
        <button class="btn btn-ghost btn-block big" data-act="voice">我还是说一句吧</button>
      </div>

      <div class="tips">${t.type === 'query' ? '查完会直接用普通话念给您听。' : '提交后村里会收到，办好了会打电话告诉您。'}</div>
    </div>`;
  };

  PAGES.taskResult = () => {
    const r = taskResult;
    if (!r) return '<div class="page"><h2 class="page-h2">没有待查看的办理结果</h2><button class="btn btn-primary btn-block" data-act="tab" data-tab="orders">查看办理记录</button></div>';
    const isQuery = r.kind === 'query';
    return `<div class="page">
      <div class="result-head">
        <div class="ok-ring">${isQuery ? ICON.list : ICON.check}</div>
        <h2>${isQuery ? esc(r.item.name) : '村里收到了'}</h2>
        <p>${isQuery ? '查到的结果在下面，我念给您听' : '已经安排人办，办好了打电话告诉您'}</p>
      </div>

      <div class="card pad receipt">
        ${isQuery
          ? r.rows.map(([k, v]) => `<div class="kv big"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')
          : `<div class="kv big"><span>办的事</span><b>${esc(r.item.name)}</b></div>
             <div class="kv big"><span>办事编号</span><b class="mono">${esc(r.no)}</b></div>
             <div class="kv big"><span>谁给您办</span><b>${esc(r.operator)}</b></div>
             <div class="kv big"><span>什么时候</span><b>${esc(r.when)}</b></div>`}
      </div>

      <div class="sec">
        <button class="btn btn-primary btn-block big" data-act="speak-task">再听一遍</button>
        <button class="btn btn-ghost btn-block big" data-act="tab" data-tab="orders">看看办到哪一步了</button>
        <button class="btn btn-ghost btn-block big" data-act="tab" data-tab="home">回首页</button>
      </div>
      <div class="tips">数据为演示数据。</div>
    </div>`;
  };
  // ---------------- 服务大厅 ----------------
  PAGES.services = () => {
    const e = S.elder;
    const recent = S.orders.filter((o) => o.elderId === e.id).slice(0, 3);
    const certed = certOf(e) === 'done';
    const circles = [
      ['call', 'rescue', '紧急呼叫', ICON.rescue, 'rescue'],
      ['service', 'clinic', '远程问诊', ICON.clinic, 'clinic'],
      ['service', 'cert', '社保服务', ICON.cert, 'cert'],
      ['service', 'medical', '医保服务', ICON.cert, 'medical'],
      ['service', 'subsidy', '养老服务', ICON.person, 'subsidy'],
      ['service', 'agri', '惠农服务', ICON.policy, 'agri'],
      ['service', 'industry', '产业服务', ICON.grid, 'industry'],
      ['service', 'family', '亲情连线', ICON.family, 'family'],
      ['service', 'policy', '政策播报', ICON.policy, 'policy'],
      ['go', 'tasks', '全部办事', ICON.grid, 'tasks'],
    ];

    return `<div class="page svc-page">
      <div class="idcard" style="margin-bottom:14px">
        <div class="id-avatar">${AVATAR_SVG}<div class="ring"></div><div class="dot"></div></div>
        <div class="id-info">
          <div class="id-name">${esc(e.name)} <span class="id-chip">${certed ? '今年已认证' : '今年待认证'}</span></div>
          <div class="id-meta">${e.age} 岁 · ${esc(e.group)} · 一户一档 ${e.id}</div>
          <div class="id-last">上次认证 ${esc(e.lastCertAt)} · 已绑子女 2 人</div>
        </div>
      </div>

      <div class="svc-head">
        <div class="svc-title">方言语音智能服务</div>
        <div class="svc-sub">说一句就行，不用找按钮</div>
      </div>

      <div class="circ-grid">
        ${circles.map(([kind, key, name, icon, sid]) => `
          <button class="circ" ${kind === 'call'
            ? 'data-act="call" data-type="rescue"'
            : kind === 'task'
              ? `data-act="task" data-id="${key}"`
              : kind === 'go'
                ? `data-act="go" data-to="${key}"`
                : `data-act="service" data-svc="${key}"`}>
            <span class="circ-ico">${icon}</span>
            <span class="circ-lb">${name}</span>
          </button>`).join('')}
      </div>

      <div class="cert-mini ${certed ? 'ok' : ''}">
        <div class="cm-l">
          <div class="cm-t">${certed ? '今年已认证' : '今年还没认证'}</div>
          <div class="cm-d">${certed ? `有效期到 ${esc(e.nextCertAt)}` : `到期 ${esc(e.nextCertAt)}，逾期会暂停发放`}</div>
        </div>
        <button class="cm-btn" data-act="go" data-to="${certed ? 'orders' : 'certIdentity'}">${certed ? '看记录' : '去认证'}</button>
      </div>

      <div class="sec">
        <div class="sec-head"><h3>最近办理</h3><button class="sec-more" data-act="tab" data-tab="orders">全部 ›</button></div>
        <div class="recent">
          ${recent.length ? recent.map((o) => `
            <button class="rc" data-act="order-detail" data-no="${o.no}">
              <span class="rc-ic" style="background:#E8F1EC;color:#17724F">${ICON[o.svc] || ICON.cert}</span>
              <span class="rc-t"><b>${esc(o.type)}</b><span>${ymd(o.createdAt).slice(5)} · ${esc(o.operator)}</span></span>
              <span class="rc-s ${o.status === 'done' ? 'ok' : 'run'}">${o.status === 'done' ? '已办结' : '办理中'}</span>
            </button>`).join('') : '<div class="empty">还没有办理记录</div>'}
        </div>
      </div>

      <button class="news" data-act="go" data-to="policyList">
        <span class="news-t">村务资讯</span>
        <span class="news-x">${esc(noticeText(0))}</span>
        <span class="nb-arrow">${ICON.chevron}</span>
      </button>

      <div class="sec">
        <div class="sec-head"><h3>便民工具</h3></div>
        <div class="card list">
          ${[
            ['语音直达模式', '屏幕都不用点，说话就翻页办事', 'voiceNav', ICON.mic, '#17724F'],
            ['图文教程', '有图有字，一步一步教', 'tutorial', ICON.list, '#55635a'],
            ['设备自检', '先看看摄像头、麦克风能不能用', 'check', ICON.grid, '#2F6FA8'],
            ['政策查询', '按分类查补贴、认证、预警通知', 'policyList', ICON.policy, '#71579B'],
            ['生活缴费', '医保、社保、水电与话费', 'powerHelp', ICON.policy, '#17724F'],
            ['我的档案', '一户一档，看看村里登记的信息', 'profile', ICON.person, '#2F6FA8'],
            ['我的家人', '子女联系方式与亲情连线', 'family', ICON.family, '#C2703D'],
            ['手语视频', '听障老人看动作学办事', 'sign', ICON.family, '#71579B'],
            ['联系与帮助', '村委、村医、12345 一键拨', 'contact', ICON.person, '#BE4A3F'],
            ['帮助中心', '不会用？这里有一步步的说明', 'help', ICON.list, '#55635a'],
          ].map(([n, d, to, ico, c]) => `
            <div class="list-row" data-act="go" data-to="${to}">
              <span class="lr-ico" style="color:${c};background:${c}12">${ico}</span>
              <span class="lr-main"><b>${n}</b><i>${d}</i></span>
              <span class="lr-right">${ICON.chevron}</span>
            </div>`).join('')}
        </div>
      </div>

      <div class="page-foot">${esc(V.fullName)}<br>数据为虚构演示数据</div>
    </div>`;
  };

  const ORDER_STATUS_TEXT = {
    pending_accept: '待受理', processing: '办理中', need_materials: '待补材料',
    awaiting_external: '待外部确认', done: '已办结', terminated: '已终止',
  };

  function orderStateText(o) {
    return ORDER_STATUS_TEXT[o.platformState] || (o.status === 'done' ? '已办结' : '办理中');
  }

  PAGES.orders = () => {
    const f = S.orderFilter;
    const view = S.ownOrders;
    const orders = API.getV2Token() ? (view?.items || []) : S.orders.filter((o) => o.__source !== 'v2');
    const pending = orders.filter((o) => o.platformState === 'pending_accept');
    const doing = orders.filter((o) => o.status !== 'done' && o.platformState !== 'pending_accept');
    const done = orders.filter((o) => o.platformState === 'done' || (!o.platformState && o.status === 'done'));
    const filters = [
      ['all', '全部', orders], ['pending', '待受理', pending], ['doing', '办理中', doing], ['done', '已办结', done],
    ];
    const list = filters.find(([key]) => key === f)?.[2] || orders;
    return `<div class="page">
      <div class="filter-bar">
        ${filters.map(([k, t, group]) => `
          <button class="filter ${f === k ? 'on' : ''}" data-act="order-filter" data-f="${k}">${t} ${group.length}</button>`).join('')}
      </div>
      ${view?.loading ? '<div class="loading-card">正在读取办理记录…</div>' : ''}
      ${view?.error ? `<div class="card pad">${esc(view.error)} <button class="mini-btn" data-act="retry-orders">重试</button></div>` : ''}
      <div class="card list">
        ${list.length ? list.map((o) => `
          <div class="order-card" data-act="order-detail" data-no="${esc(o.no)}">
            <div class="oc-head">
              <span class="oc-type">${esc(o.type)}</span>
              ${pill(orderStateText(o), o.platformState === 'done' || (!o.platformState && o.status === 'done') ? 'done' : 'processing')}
            </div>
            <div class="oc-body">
              <div><span>办事编号</span><b>${esc(o.no)}</b></div>
              <div><span>最近更新</span><b>${ymd(o.updatedAt || o.createdAt)} ${hhmm(o.updatedAt || o.createdAt)}</b></div>
              <div><span>当前环节</span><b>${esc(o.currentStep || orderStateText(o))}</b></div>
              <div><span>经办人</span><b>${esc(o.operator)}</b></div>
            </div>
            <div class="oc-foot">
              <span class="oc-arrow">查看详情 ${ICON.chevron}</span>
            </div>
          </div>`).join('') : view?.loading || view?.error ? '' : '<div class="empty">暂无记录</div>'}
      </div>
      <div class="page-foot">${API.getV2Token() ? '村级协助工单的处理结果以相关部门回执为准' : '本地演示记录'}</div>
    </div>`;
  };

  MOUNT.orders = async () => {
    const current = route;
    S.ownOrders = null;
    if (!API.getV2Token()) return;
    S.ownOrders = { loading: true };
    refreshPageContent();
    try {
      const result = await API.call('orderList', {});
      if (route !== current) return;
      S.ownOrders = { items: result.data.orders };
    } catch (e) {
      if (route !== current) return;
      S.ownOrders = { error: e.message || '办理记录读取失败' };
    }
    refreshPageContent();
  };

  // ---------------- 我的 ----------------
  PAGES.me = () => {
    const e = S.elder;
    const u = session ? session.user : { name: e.name, phone: D.demoUser.phone, role: '老人本人' };
    return `<div class="page">
      <div class="me-head">
        <div class="me-avatar">${S.myAvatar ? `<img src="${esc(S.myAvatar)}" alt="本人头像">` : big(ICON.person, 46)}</div>
        <div class="me-info">
          <div class="me-name">${esc(u.name)} <span class="me-role">${esc(u.role)}</span></div>
          <div class="me-phone">${esc(u.phone).replace(/(\d{3})\d{4}(\d{4})/, '$1****$2')}</div>
        </div>
      </div>

      <div class="me-cert card">
        <div class="mc-l">
          <div class="mc-t">养老金待遇资格认证</div>
          <div class="mc-d">认证状态与时间请在官方渠道查询</div>
        </div>
        <button type="button" class="mc-btn" data-act="go" data-to="certHelp">查看指南</button>
      </div>

      <div class="card list">
        <div class="cell" data-act="go" data-to="profile"><span class="cell-label">我的档案</span><span class="cell-value">一户一档</span><span class="cell-arrow">${ICON.chevron}</span></div>
        <button type="button" class="rc" data-act="go" data-to="avatarEdit">更换本人头像</button>
        <button type="button" class="rc" data-act="go" data-to="medication">用药提醒</button>
        <button type="button" class="rc" data-act="go" data-to="sign">手语视频教程</button>
        <div class="cell" data-act="go" data-to="family"><span class="cell-label">我的家人</span><span class="cell-value">${esc(e.child.name)}</span><span class="cell-arrow">${ICON.chevron}</span></div>
        <div class="cell" data-act="go" data-to="policyList"><span class="cell-label">政策播报</span><span class="cell-value">惠民政策</span><span class="cell-arrow">${ICON.chevron}</span></div>
        <div class="cell" data-act="go" data-to="orders"><span class="cell-label">我的办理</span><span class="cell-value">${S.orders.filter((o) => o.elderId === e.id).length} 条记录</span><span class="cell-arrow">${ICON.chevron}</span></div>
      </div>
      <div class="card list">
        <div class="cell" data-act="voice-nav"><span class="cell-label">语音直达模式</span><span class="cell-value">只用嘴，不点屏幕</span><span class="cell-arrow">${ICON.chevron}</span></div>
        <div class="cell" data-act="go" data-to="tutorial"><span class="cell-label">图文教程</span><span class="cell-value">一步步教您</span><span class="cell-arrow">${ICON.chevron}</span></div>
        <div class="cell" data-act="go" data-to="check"><span class="cell-label">设备自检</span><span class="cell-value">摄像头 / 麦克风</span><span class="cell-arrow">${ICON.chevron}</span></div>
        <div class="cell" data-act="go" data-to="help"><span class="cell-label">帮助中心</span><span class="cell-arrow">${ICON.chevron}</span></div>
        <div class="cell" data-act="go" data-to="settings"><span class="cell-label">设置</span><span class="cell-arrow">${ICON.chevron}</span></div>
        <div class="cell" data-act="go" data-to="about"><span class="cell-label">关于乡亲办</span><span class="cell-value">R17 演示版</span><span class="cell-arrow">${ICON.chevron}</span></div>
      </div>

      <button class="btn btn-danger btn-block" data-act="logout">退出登录</button>
      <div class="page-foot">${esc(V.fullName)}<br>数据为虚构演示数据</div>
    </div>`;
  };
  MOUNT.me = async () => {
    const current = route;
    const result = await API.elderAvatar().catch(() => null);
    if (route !== current) return;
    S.myAvatar = result?.avatar || null;
    refreshPageContent();
  };
  // ---------------- 家属端 ----------------
  function familyFocusElder(grants) {
    const selected = route.params.elderId || S.familyElderId || grants[0]?.elderId;
    return grants.find((g) => g.elderId === selected) || grants[0] || null;
  }

  function familyTodoFromOrders(orders) {
    return orders.filter((o) => ['need_materials', 'pending_accept', 'processing'].includes(o.platformState || o.status)).slice(0, 5);
  }

  PAGES.familyHome = () => {
    const view = S.familyView || {};
    const grants = view.items || [];
    const actor = API.getV2User();
    const focus = familyFocusElder(grants);
    const orders = (view.orders || []).filter(o => o.elderId === focus?.elderId);
    const todos = familyTodoFromOrders(orders);
    const team = view.careTeam || [];
    const age = focus?.birthYear ? (new Date().getFullYear() - focus.birthYear) : '';
    return wbShell(`
      <section class="vg-identity fh-head">
        <div><p class="fh-kicker">家庭照护</p><h2>${esc(actor?.name || '家属')}</h2><p>家属端 · 围绕老人协同办事</p></div>
        <span class="vg-duty">${grants.length ? grants.length + ' 位老人' : '待授权'}</span>
      </section>
      ${view.loading ? '<p class="vg-empty" role="status">正在读取家庭授权与办理记录…</p>' : ''}
      ${view.error ? `<p class="vg-empty">${esc(view.error)}</p>` : ''}
      ${!view.loading && !grants.length ? `<p class="vg-empty">暂无可用授权。</p>${careLink('确认关系或申请授权','',ICON.family,'familyLinks')}` : ''}
      ${grants.length > 1 ? `<nav class="vg-filters" aria-label="切换老人">${grants.map((g) =>
        `<button type="button" aria-pressed="${focus?.elderId === g.elderId}" data-act="family-focus" data-elder-id="${esc(g.elderId)}">${esc(g.elderName)}</button>`).join('')}</nav>` : ''}
      ${focus ? `
        <section class="fh-elder">
          <div><h3>${esc(focus.elderName)}</h3><p>${esc(focus.relation || '家属')} · ${age ? age + '岁' : '服务对象'}</p></div>
          <button type="button" class="mini-btn" data-act="go" data-to="familyCircle" data-elder-id="${esc(focus.elderId)}">家庭关系</button>
        </section>
        <section class="vg-panel">
          <header class="vg-heading"><h3>需要您关注</h3><p>${todos.length ? '待处理事项' : '暂无待办'}</p></header>
          <div class="vg-list">${todos.length ? careOrderRows(todos) : '<p class="vg-empty">当前没有需要您处理的材料或确认事项。</p>'}</div>
        </section>
        <section class="vg-panel">
          <header class="vg-heading"><h3>为老人办事</h3></header>
          <div class="vg-tiles vg-tiles-4">
            <button type="button" data-act="elder-service" data-to="certHelp" data-elder-id="${esc(focus.elderId)}"><span class="vg-icon">${ICON.cert}</span><span>认证协助</span></button>
            <button type="button" data-act="${focus.scopes.includes('CONSULT_ASSIST') ? 'elder-service' : 'auth-need'}" data-to="consult" data-elder-id="${esc(focus.elderId)}" data-scope="CONSULT_ASSIST"><span class="vg-icon">${ICON.clinic}</span><span>预约村医</span></button>
            <button type="button" data-act="${focus.scopes.includes('HEALTH_VIEW') ? 'elder-service' : 'auth-need'}" data-to="medication" data-elder-id="${esc(focus.elderId)}" data-scope="HEALTH_VIEW"><span class="vg-icon">${ICON.list}</span><span>用药提醒</span></button>
            <button type="button" data-act="family-service" data-svc="medical" data-elder-id="${esc(focus.elderId)}"><span class="vg-icon">${ICON.clinic}</span><span>医保服务</span></button>
            <button type="button" data-act="family-service" data-svc="agri" data-elder-id="${esc(focus.elderId)}"><span class="vg-icon">${ICON.policy}</span><span>补贴协助</span></button>
            <button type="button" data-act="go" data-to="powerHelp"><span class="vg-icon">${ICON.home}</span><span>生活缴费</span></button>
            <button type="button" data-act="tab" data-tab="familyOrders"><span class="vg-icon">${ICON.list}</span><span>办理记录</span></button>
            <button type="button" data-act="go" data-to="weather"><span class="vg-icon">${ICON.policy}</span><span>天气提醒</span></button>
          </div>
        </section>
        <section class="vg-panel">
          <header class="vg-heading"><h3>老人的服务人员</h3></header>
          <div class="fh-team">${team.length ? team.map((p) => `<div class="fh-member"><b>${esc(p.staffName)}</b><span>${esc(p.title)}</span></div>`).join('') : '<p class="vg-empty">暂未配置责任服务人员。</p>'}</div>
        </section>
        ${wbPanel('最近服务', `<div class="vg-list">${careOrderRows(orders.slice(0, 3)) || '<p class="vg-empty">暂无办理记录。</p>'}`,
          '<button type="button" data-act="tab" data-tab="familyOrders">全部</button>')}
      ` : ''}
    `);
  };

  MOUNT.familyHome = async () => {
    const current = route;
    S.familyView = { loading: true };
    refreshPageContent();
    try {
      if (!API.getV2Token()) throw new Error('请先连接家属办理账号');
      const [result, orders] = await Promise.all([API.authorizations(), API.call('orderList', {}).catch(() => null)]);
      const grants = result.items || [];
      const requested = route.params.elderId || S.familyElderId;
      const focusId = grants.find(g => g.elderId === requested)?.elderId || grants[0]?.elderId;
      S.familyElderId = focusId;
      let careTeam = [];
      let birthYear = null;
      if (focusId) {
        const circle = await API.familyCircle(focusId).catch(() => null);
        careTeam = circle?.careTeam || [];
        birthYear = circle?.elder?.birthYear || null;
      }
      if (route !== current) return;
      S.familyView = {
        items: grants.map((g) => ({ ...g, birthYear: g.elderId === focusId ? birthYear : g.birthYear })),
        orders: orders?.data?.orders || orders?.orders || [],
        careTeam,
      };
    } catch (e) {
      if (route !== current) return;
      S.familyView = { error: e.message };
    }
    refreshPageContent();
  };

  function careHero(kicker, title, icon, detail = '') {
    if (['family', 'doctor', 'nurse', 'village'].includes(S.role)) {
      return `<section class="vg-identity">
        <div><h2>${esc(title)}</h2><p>${esc(kicker)}${detail ? ' · ' + esc(detail) : ''}</p></div>
        <span class="vg-icon">${icon}</span>
      </section>`;
    }
    return `<header class="care-hero"><div><p>${esc(kicker)}</p><h2>${esc(title)}</h2>${detail ? `<p class="care-hero-detail">${esc(detail)}</p>` : ''}</div>${icon}</header>`;
  }

  function careLink(title, subtitle, icon, to, act = 'go') {
    if (['family', 'doctor', 'nurse', 'village'].includes(S.role)) {
      return `<button type="button" class="vg-row" data-act="${act}" data-to="${to}" data-tab="${to}">
        <span class="vg-icon">${icon}</span><span><b>${esc(title)}</b>${subtitle ? `<small>${esc(subtitle)}</small>` : ''}</span>${ICON.chevron}
      </button>`;
    }
    return `<button type="button" class="care-link" data-act="${act}" data-to="${to}" data-tab="${to}">
      <span class="care-link-icon">${icon}</span><span><b>${esc(title)}</b>${subtitle ? `<small>${esc(subtitle)}</small>` : ''}</span>${ICON.chevron}
    </button>`;
  }

  function wbShell(body) {
    return `<div class="page vg-dashboard">${body}</div>`;
  }

  function wbMetrics(items) {
    return `<div class="vg-metrics">${items.map(([label, count, attrs]) =>
      `<button type="button" ${attrs || ''}><strong>${count}</strong><small>${esc(label)}</small></button>`).join('')}</div>`;
  }

  function wbPanel(title, content, action = '') {
    return `<section class="vg-panel"><header class="vg-heading"><h3>${esc(title)}</h3>${action}</header>${content}</section>`;
  }

  function careOrderRows(items, showElder = false) {
    if (['family', 'doctor', 'nurse', 'village'].includes(S.role)) {
      return items.map(o => `<button type="button" class="vg-order" data-act="order-detail" data-no="${esc(o.no)}">
        <span class="vg-order-top"><span>${esc(o.no || '')}</span><span class="vg-state ${o.status === 'done' ? 'vg-ok' : ''}">${esc(orderStateText(o))}</span></span>
        <span class="vg-order-main"><span class="vg-icon">${ICON[o.svc] || ICON.list}</span><span><strong>${showElder ? esc(o.elderName) + ' · ' : ''}${esc(o.type)}</strong><small>${ymd(o.createdAt).slice(5)} · ${esc(o.operator || '系统')}</small></span>${ICON.chevron}</span>
      </button>`).join('');
    }
    return items.map(o => `<button type="button" class="rc" data-act="order-detail" data-no="${esc(o.no)}">
      <span class="rc-ic">${ICON[o.svc] || ICON.list}</span>
      <span class="rc-t"><b>${showElder ? esc(o.elderName) + ' · ' : ''}${esc(o.type)}</b>
      <span>${ymd(o.createdAt).slice(5)} · ${esc(o.operator)}</span></span>
      <span class="rc-s ${o.status === 'done' ? 'ok' : 'run'}">${esc(orderStateText(o))}</span>
    </button>`).join('');
  }

  function careOrderView(village = false) {
    const view = S.ownOrders || {};
    const actor = API.getV2User();
    const orders = view.items || [];
    const filter = route.params.filter || (village ? 'mine' : 'all');
    const ongoing = orders.filter(o => o.status !== 'done');
    const mine = ongoing.filter(o => o.assigneeId && o.assigneeId === actor?.id &&
      ['pending_accept', 'processing', 'received', 'pending_verify'].includes(o.platformState));
    const unassigned = ongoing.filter(o => !o.assigneeId && o.platformState === 'pending_accept');
    const filters = village ? [['mine', '我的待办', mine], ['queue', '待受理', unassigned], ['all', '辖区工单', orders], ['done', '已结束', orders.filter(o => o.status === 'done')]] :
      [['all', '全部', orders], ['active', '进行中', ongoing], ['done', '已结束', orders.filter(o => o.status === 'done')]];
    const visible = (filters.find(([key]) => key === filter) || filters[0])[2];
    const pageSize = 12;
    const page = Math.max(1, Math.min(Math.ceil(visible.length / pageSize) || 1, Number(route.params.page) || 1));
    const pager = (label, target) => `<button class="mini-btn" data-act="care-order-page" data-page="${target}" ${target < 1 || target > Math.ceil(visible.length / pageSize) ? 'disabled' : ''}>${label}</button>`;
    return wbShell(`
      <section class="vg-identity"><div><h2>${village ? '办理工单' : '办理记录'}</h2><p>${village ? '村级综合受理' : '授权代办记录 · 来自真实工单接口'}</p></div><span class="vg-icon">${ICON.list}</span></section>
      <nav class="vg-filters" aria-label="办理筛选">${filters.map(([key, label, items]) => `<button type="button" aria-pressed="${key === filter}" data-act="care-order-filter" data-filter="${key}">${label} ${items.length}</button>`).join('')}</nav>
      ${view.loading ? '<p class="vg-empty" role="status">正在读取工单…</p>' :
        view.error ? `<p class="vg-empty" role="status">${esc(view.error)}</p>` :
          visible.length ? `<div class="vg-list">${careOrderRows(visible.slice((page - 1) * pageSize, page * pageSize), village)}</div>` : '<p class="vg-empty">这一栏暂无记录。</p>'}
      ${visible.length > pageSize ? `<div class="vg-pager">${pager('上一页', page - 1)}<span>第 ${page} / ${Math.ceil(visible.length / pageSize)} 页</span>${pager('下一页', page + 1)}</div>` : ''}
      ${village ? '' : `<div class="vg-panel vg-rows">${careLink('问诊预约记录', '查看村医确认与接诊结果', ICON.clinic, 'consultList')}</div>`}
    `);
  }

  PAGES.familyOrders = () => careOrderView();
  MOUNT.familyOrders = MOUNT.orders;

  PAGES.familyMe = () => {
    const actor = API.getV2User();
    const grants = S.familyView?.items || [];
    return wbShell(`
      <section class="vg-profile-card"><p>家属账号</p><h2>${esc(actor?.name || '家属')}</h2><p>家庭照护协同 · 已关联 ${grants.length} 位老人</p></section>
      <p class="vg-section-label">家庭与授权</p>
      <div class="vg-panel vg-rows">
        ${careLink('服务对象', grants.map((g) => g.elderName).join('、') || '等待老人授权', ICON.family, 'familyHome', 'tab')}
        ${careLink('家庭关系', '查看家属、村医与护理员', ICON.person, 'familyCircle')}
        ${careLink('关系确认与授权', '填写邀请码或向老人申请授权', ICON.family, 'familyLinks')}
        ${careLink('我的授权申请', '', ICON.cert, 'authRequests')}
        ${careLink('消息与通知', '补材料、预约与授权通知', ICON.rescue, 'workMessages')}
      </div>
      <p class="vg-section-label">账号与设置</p>
      <div class="vg-panel vg-rows">
        ${S.demoEnabled ? careLink('演示控制台', '切换全部演示用户', ICON.grid, 'demoConsole') : ''}
        ${careLink('帮助与客服', '', ICON.list, 'help')}
        ${careLink('关于乡亲办', '家庭照护协同 V2.2', ICON.home, 'about')}
      </div>
      <button type="button" class="btn btn-ghost btn-block vg-logout" data-act="logout">退出登录</button>
    `);
  };

  PAGES.familyCircle = () => careState(S.familyCircleView, ({ elder, members, careTeam }) => wbShell(`
    <section class="vg-identity"><div><h2>${esc(elder?.name || '家庭关系')}</h2><p>${esc(elder?.village || '')} · 一人一档 · 一户一圈</p></div><span class="vg-icon">${ICON.family}</span></section>
    <section class="vg-panel">
      <header class="vg-heading"><h3>我的家属</h3></header>
      <div class="fh-team">${(members || []).map((m) => `
        <div class="fh-member">
          <b>${esc(m.name)}</b>
          <span>${esc(m.relation)}${m.primary ? ' · 紧急联系人' : ''}</span>
          <em>${m.authStatus === 'active' ? '已授权' : m.authStatus === 'unbound' ? '未绑定账号' : m.authStatus === 'none' ? '未授权' : esc(m.authStatus)}</em>
        </div>`).join('') || '<p class="vg-empty">暂无家属记录。</p>'}</div>
    </section>
    <section class="vg-panel">
      <header class="vg-heading"><h3>服务人员</h3></header>
      <div class="fh-team">${(careTeam || []).map((p) => `
        <div class="fh-member"><b>${esc(p.staffName)}</b><span>${esc(p.title)}</span><em>${esc(p.org || '')}</em></div>`).join('') || '<p class="vg-empty">暂未配置责任服务人员。</p>'}</div>
    </section>
    ${S.role === 'elder' ? `<div class="vg-panel vg-rows">${careLink('管理家属授权', '调整代办范围', ICON.cert, 'familyPermissions')}</div>` : ''}
  `));
  MOUNT.familyCircle = () => loadCareView('familyCircleView', ({ elderId }) => API.familyCircle(elderId || S.familyElderId));

  PAGES.authNeed = () => {
    const elderId = route.params.elderId || S.familyElderId || '';
    const elderName = (S.familyView?.items || []).find((g) => g.elderId === elderId)?.elderName || '老人';
    const scope = route.params.scope || 'CONSULT_ASSIST';
    const label = SCOPE_TEXT[scope] || '相关服务';
    return wbShell(`
      <section class="vg-identity"><div><h2>需要老人授权</h2><p>获得同意后即可继续办理</p></div><span class="vg-duty">待授权</span></section>
      <section class="vg-panel">
        <div class="vg-kv">
          <div class="kv"><span>服务对象</span><b>${esc(elderName)}</b></div>
          <div class="kv"><span>申请权限</span><b>${esc(label)}</b></div>
          <div class="kv"><span>授权方式</span><b>老人本人确认</b></div>
        </div>
        <p class="vg-note">您暂时不能为${esc(elderName)}办理「${esc(label)}」。向老人发送申请后，老人可在「授权申请」中确认。</p>
        ${elderId ? `<form class="care-form" data-care-form="family-auth-apply">
          <input type="hidden" name="elderId" value="${esc(elderId)}">
          <label>申请范围<select name="scope">${villageOptions(Object.entries(SCOPE_TEXT), scope)}</select></label>
          <label>申请说明（选填）<input name="note" maxlength="200"></label>
          <button type="submit" class="btn btn-primary btn-block">向老人申请授权</button>
        </form>` : careLink('先确认家庭关系','',ICON.family,'familyLinks')}
        <button type="button" class="btn btn-ghost btn-block" data-act="tab" data-tab="familyHome">暂不申请 · 返回首页</button>
      </section>
    `);
  };

  PAGES.authRequests = () => careState(S.authRequestsView, ({ items }) => wbShell(`
    <section class="vg-identity"><div><h2>授权申请</h2><p>${S.role === 'elder' ? '确认家属代办范围' : '我发出的申请'}</p></div><span class="vg-icon">${ICON.cert}</span></section>
    <div class="vg-list">${(items || []).map((r) => `
      <article class="vg-order">
        <span class="vg-order-top"><span>${esc(r.familyName)} → ${esc(r.elderName)}</span><span class="vg-state">${esc(({ pending: '待确认', approved: '已同意', rejected: '已拒绝', cancelled: '已取消' })[r.status] || r.status)}</span></span>
        <span class="vg-order-main"><span class="vg-icon">${ICON.person}</span><span><strong>${(r.scopes || []).map((s) => SCOPE_TEXT[s] || s).join('、') || '服务授权'}</strong><small>${ymd(r.createdAt)} ${hhmm(r.createdAt)}</small></span></span>
        ${S.role === 'elder' && r.status === 'pending' ? `<div class="care-options" style="padding:8px 12px 12px">
          <button type="button" class="btn btn-primary" data-act="auth-decide" data-id="${esc(r.id)}" data-decision="approve">同意</button>
          <button type="button" class="btn btn-ghost" data-act="auth-decide" data-id="${esc(r.id)}" data-decision="reject">拒绝</button>
        </div>` : ''}
      </article>`).join('') || '<p class="vg-empty">暂无授权申请。</p>'}</div>
  `));
  MOUNT.authRequests = () => loadCareView('authRequestsView', () => API.authorizationRequests());

  const linkLabels = { issued: '等待家属领取', claimed: '等待老人确认', confirmed: '关系已确认', rejected: '已拒绝' };

  PAGES.familyLinks = () => careState(S.familyLinks, ({ items, linked }) => {
    const owner = S.role === 'elder';
    const status = item => item.state === 'issued' && item.expiresAt <= Date.now() ? '已过期' : linkLabels[item.state];
    return wbShell(`
      ${owner ? `<form class="care-form card" data-care-form="family-link-issue">
        <label>邀请对象与您的关系<select name="relation">${villageOptions(['子女','配偶','孙辈','亲属','其他照护联系人'].map(v => [v,v]))}</select></label>
        <button type="submit" class="btn btn-primary btn-block">生成家庭邀请码</button>
      </form>
      ${S.familyInviteCode ? `<div class="card pad"><h3>邀请码</h3><p class="family-invite-code">${esc(S.familyInviteCode)}</p><p>请当面或私下交给家属，24 小时内可领取。</p></div>` : ''}` :
        `<form class="care-form card" data-care-form="family-link-claim">
          <label>老人交给您的邀请码<input name="code" maxlength="12" minlength="12" autocomplete="off" required></label>
          <button type="submit" class="btn btn-primary btn-block">提交关系确认</button>
        </form>`}
      ${!owner && linked.length ? `<div class="care-links">${linked.map(e => `<button type="button" class="care-link" ${villageAction('authNeed', { elderId:e.elderId })}>
        <span class="care-link-icon">${ICON.cert}</span><span><b>${esc(e.elderName)}</b><small>申请授权 · ${esc(e.relation)}</small></span>${ICON.chevron}</button>`).join('')}</div>` : ''}
      <section><header class="vg-heading"><h3>关系确认记录</h3></header><div class="vg-list">
        ${items.map(item => `<article class="card pad"><h3>${esc((owner ? item.familyName : item.elderName) || item.relation)}</h3>
          <p class="care-hint">${esc(status(item))}</p>
          ${owner && item.state === 'claimed' ? `<div class="care-options">
            <button type="button" class="mini-btn" data-act="family-link-decide" data-id="${esc(item.id)}" data-choice="confirm">确认关系</button>
            <button type="button" class="mini-btn" data-act="family-link-decide" data-id="${esc(item.id)}" data-choice="reject">拒绝</button>
          </div>` : ''}
        </article>`).join('') || '<p class="vg-empty">暂无关系确认记录。</p>'}
      </div></section>
    `);
  });
  MOUNT.familyLinks = () => loadCareView('familyLinks', API.familyLinks);

  PAGES.familyCare = () => careState(S.familyCare, ({ grants, elderId, overview }) => wbShell(`
    ${grants.length > 1 ? `<nav class="vg-filters" aria-label="选择关怀对象">${grants.map(person =>
      `<button type="button" aria-pressed="${person.elderId === elderId}" ${villageAction('familyCare', { elderId:person.elderId })}>${esc(person.elderName)}</button>`).join('')}</nav>` : ''}
    ${overview ? `${careHero('服务日历', overview.elder.name + '的关怀', ICON.clinic, overview.today)}
      ${overview.checkin ? `<button type="button" class="care-link" ${villageAction('checkinRecord',{id:overview.checkin.id})}><span class="care-link-icon">${ICON.cert}</span><b>今日已报平安</b>${ICON.chevron}</button>` :
      S.role==='elder' ? `<form class="care-form card" data-care-form="care-checkin">
        <label>给家人留句话（选填）<input name="note" maxlength="140"></label>
        <button class="btn btn-primary btn-block" type="submit">今日报平安</button>
      </form>` : '<p class="vg-empty">今天暂未收到报平安记录。</p>'}
      <section><header class="vg-heading"><h3>近期问诊预约</h3></header><div class="care-links">
      ${overview.appointments.map(a => `<button type="button" class="care-link" data-act="consult-detail" data-no="${esc(a.no)}"><span class="care-link-icon">${ICON.clinic}</span>
        <span><b>${esc(a.date)} · ${esc(a.startTime)}</b><small>${esc(a.doctorName)} · ${esc(consultStates[a.status])}</small></span>${ICON.chevron}</button>`).join('') || '<p class="pad">暂无后续预约。</p>'}
      </div></section>
      <button type="button" class="care-link" ${villageAction('medication', {elderId:overview.elder.id})}><span class="care-link-icon">${ICON.list}</span>
      <span><b>用药提醒</b><small>${overview.reminderCount} 条有效提醒</small></span>${ICON.chevron}</button>
      <button type="button" class="care-link" ${villageAction('followupList',{elderId:overview.elder.id})}><span class="care-link-icon">${ICON.clinic}</span><b>健康随访</b>${ICON.chevron}</button>
      <button type="button" class="care-link" ${villageAction('careTasks',{elderId:overview.elder.id})}><span class="care-link-icon">${ICON.list}</span><b>护理安排与记录</b>${ICON.chevron}</button>` :
      elderId ? `<p class="vg-empty">查看健康日历需要老人授权。</p><button type="button" class="btn btn-primary btn-block" ${villageAction('authNeed', {elderId,scope:'HEALTH_VIEW'})}>申请查看关怀日历</button>` :
      `<p class="vg-empty">请先确认家庭关系和服务对象。</p>${careLink('确认家庭关系','',ICON.family,'familyLinks')}`}
  `));
  MOUNT.familyCare = () => loadCareView('familyCare', async ({ elderId }) => {
    if (S.role === 'elder') return { overview:await API.careToday(), grants:[] };
    const { linked: grants } = await API.familyLinks();
    const focus = grants.find(e => e.elderId === (elderId || S.familyElderId)) || grants[0];
    let overview;
    if (focus) {
      try { overview = await API.careToday(focus.elderId); }
      catch (e) { if (e.code !== 403 && e.status !== 403) throw e; }
    }
    return { grants, elderId:focus?.elderId, overview };
  });

  PAGES.demoConsole = () => careState(S.demoConsoleView, ({ items, total, page, pageSize, role, q, graph }) => wbShell(`
    ${careHero('演示账号', '用户与关系', ICON.person)}
    <form class="care-form card" data-care-form="demo-filter">
      <label>角色<select name="role">${villageOptions([['','全部角色'], ...Object.entries(ROLES).map(([key, entry]) => [key, entry.name])], role)}</select></label>
      <label>搜索<input name="q" maxlength="80" value="${esc(q)}" placeholder="姓名或关联老人"></label>
      <label>老人关系图<select name="elderId">${villageOptions([['','选择一位老人'], ...graph.elders.map(e => [e.id, e.name + ' · ' + e.groupName])], graph.selected?.id)}</select></label>
      <button type="submit" class="btn btn-primary btn-block">查询</button>
    </form>
    ${graph.selected ? `<section class="vg-panel"><header class="vg-heading"><h3>${esc(graph.selected.name)}的家庭与责任团队</h3></header>
      <div class="care-links">
        ${graph.families.filter(f => f.elderId === graph.selected.id).map(f => `<div class="pad">
          <b>${esc(f.name)} · ${esc(f.relation)}</b>
          <p class="care-hint">${esc({active:'已授权',revoked:'已撤销',expired:'已过期',none:'待授权',unbound:'未连接账号'}[f.status] || '待核实')}${f.verified ? '' : ' · 关系待核验'}${f.scopes.length ? ' · ' + esc(f.scopes.map(code => SCOPE_TEXT[code] || '指定事项').join('、')) : ''}</p>
        </div>`).join('') || '<p class="pad">暂无家庭关系。</p>'}
        ${graph.careTeam.filter(p => p.elderId === graph.selected.id && p.status === 'active').map(p => `<div class="pad"><b>${esc(p.name)}</b><p class="care-hint">${esc(p.title || ROLES[p.role]?.name)}</p></div>`).join('')}
      </div>
      <details class="card pad"><summary>关联业务</summary>
        ${graph.linked.orders.map(o => `<p>${esc(o.no)} · ${esc(o.title)} · ${esc(villageStates[o.state] || o.state)}</p>`).join('')}
        ${graph.linked.appointments.map(a => `<p>${esc(a.no)} · 问诊 · ${esc(consultStates[a.status])}</p>`).join('')}
        ${graph.linked.emergencies.map(e => `<p>${esc(e.id)} · 求助记录</p>`).join('')}
        ${!graph.linked.orders.length && !graph.linked.appointments.length && !graph.linked.emergencies.length ? '<p>暂无关联业务。</p>' : ''}
      </details></section>` : ''}
    <header class="vg-heading"><h3>账号列表</h3><p>${total} 人</p></header>
    <div class="vg-list">${items.map(u => `
      <button type="button" class="vg-order" data-act="demo-switch" data-user-id="${esc(u.id)}" ${u.status !== 'active' ? 'disabled' : ''}>
        <span class="vg-order-top"><span>${esc(ROLES[u.role]?.name || u.role)}</span><span class="vg-state">${u.status === 'active' ? '切换身份' : '账号停用'}</span></span>
        <span class="vg-order-main"><span class="vg-icon">${ICON.person}</span><span><strong>${esc(u.name)}</strong><small>${esc(u.elderName || u.org || u.village || '未登记机构')}</small></span>${ICON.chevron}</span>
      </button>`).join('') || '<p class="vg-empty">没有匹配的演示用户。</p>'}</div>
    ${villagePager({total,page,pageSize})}
  `));
  MOUNT.demoConsole = () => loadCareView('demoConsoleView', async (params) => {
    const { role = '', q = '', page = '1', elderId = '' } = params;
    const [users, graph] = await Promise.all([API.demoUsers({ role, q, page }), API.demoElderGraph(elderId)]);
    return { ...users, role, q, graph };
  });

  PAGES.officeHome = () => careState(S.officeOrders, ({ items, handoffs }) => `
    ${careHero(ROLES[S.role].name, API.getV2User()?.name || '经办工作台', ICON.list, API.getV2User()?.org)}
    ${handoffs ? `<section><h3>待签收转交</h3>
      ${handoffs.map(t=>`<form class="care-form card" data-care-form="office-handoff" data-id="${esc(t.id)}" data-no="${esc(t.orderNo)}">
        <h4>${esc(t.itemName)}</h4>
        <p>${esc(t.orderNo)} · ${esc(t.fromOrg)}</p><p>${esc(t.note)}</p>
        <label>签收决定<select name="decision"><option value="accept">签收</option><option value="return">退回</option></select></label>
        <label>处理说明（退回时必填）<textarea name="reason" rows="2" maxlength="500"></textarea></label>
        <button type="submit" class="btn btn-primary btn-block">提交处理</button>
      </form>`).join('') || '<p class="vg-empty">暂无待签收转交。</p>'}</section>`:''}
    <div class="recent">${careOrderRows(items.map(o => ({
      ...o, type: o.itemName, operator: o.assignee || '待分派', status: o.platformState === 'done' ? 'done' : 'processing',
    })), true) || '<p class="pad">暂无可经办的工单。</p>'}</div>
    ${S.demoEnabled ? careLink('演示控制台', '', ICON.grid, 'demoConsole') : ''}
    <button type="button" class="btn btn-ghost btn-block" data-act="logout">退出登录</button>`);
  MOUNT.officeHome = () => loadCareView('officeOrders',async ()=>{
    const [orders,handoffs] = await Promise.all([API.orderList(),S.role==='town' ? API.incomingHandoffs() : null]);
    return {...orders,handoffs:handoffs?.items.filter(task=>task.status==='pending')};
  });

  PAGES.staffMe = () => {
    const actor = API.getV2User();
    const role = ROLES[S.role].name;
    return wbShell(`
      <section class="vg-profile-card"><p>${esc(role)}</p><h2>${esc(actor?.name || '工作人员')}</h2><p>${esc(actor?.org || '乡亲办岗位工作台')}</p></section>
      <p class="vg-section-label">我的工作</p>
      <div class="vg-panel vg-rows">
        ${careLink('值班与排班', '查看本人未来 14 天的排班', ICON.grid, 'staffSchedule')}
        ${careLink('消息与通知', '分派给您的协调消息', ICON.rescue, 'workMessages')}
      </div>
      <p class="vg-section-label">账号与设置</p>
      <div class="vg-panel vg-rows">
        ${S.demoEnabled ? careLink('演示控制台', '切换全部演示用户', ICON.grid, 'demoConsole') : ''}
        ${careLink('关于乡亲办', '', ICON.home, 'about')}
      </div>
      <button type="button" class="btn btn-ghost btn-block vg-logout" data-act="logout">退出登录</button>
    `);
  };

  PAGES.staffSchedule = () => careState(S.staffSchedule, ({ items }) => {
    const shiftName = { day: '白班', night: '夜班', oncall: '备班' };
    const shiftTime = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' });
    return wbShell(`
      <section class="vg-identity"><div><h2>我的排班</h2><p>${esc(ROLES[S.role].name)} · 未来 14 天</p></div><span class="vg-icon">${ICON.grid}</span></section>
      ${items.length ? `<div class="vg-kv">${items.map(s => `<div class="kv"><span>${esc(s.date)} · ${esc(shiftName[s.shift])}</span><b>${shiftTime.format(s.startAt)}–${shiftTime.format(s.endAt)}</b></div>`).join('')}</div>` : '<p class="vg-empty">未来 14 天暂无排班。</p>'}
    `);
  });
  MOUNT.staffSchedule = () => loadCareView('staffSchedule', API.staffSchedule);

  PAGES.nurseHome = () => careState(S.nurseQueue, ({ items }) => {
    const finished = items.filter(item => item.reminded_day === cnDate()).length;
    const pending = items.length - finished;
    const actor = API.getV2User();
    return wbShell(`
      <section class="vg-identity">
        <div><h2>${esc(actor?.name || '护理员')}</h2><p>护理工作台 · 医生交接的处方提醒</p></div>
        <span class="vg-duty">${pending ? '待提醒 ' + pending : '今日已完成'}</span>
      </section>
      ${wbMetrics([
        ['待提醒', pending, 'data-act="go" data-to="medication"'],
        ['已提醒', finished, 'data-act="nurse-history" data-to="medication"'],
        ['全部任务', items.length, 'data-act="go" data-to="medication"'],
        ['排班', '查', 'data-act="go" data-to="staffSchedule"'],
      ])}
      <div class="vg-panel vg-rows">
        ${careLink('护理任务', '接收安排、登记服务和异常', ICON.list, 'careTasks')}
        ${careLink('今日待提醒', pending + ' 项需要处理', ICON.list, 'medication')}
        ${careLink('今日已提醒', finished + ' 项已登记', ICON.cert, 'medication', 'nurse-history')}
        ${careLink('我的排班', '查看值班安排', ICON.grid, 'staffSchedule')}
        ${careLink('消息与通知', '', ICON.rescue, 'workMessages')}
      </div>
    `);
  });
  MOUNT.nurseHome = () => loadCareView('nurseQueue', () => API.medicationReminders());

  PAGES.staffHome = () => careState(S.consultList, ({ items }) => {
    const pending = items.filter(a => a.status === 'pending').length;
    const confirmed = items.filter(a => a.status === 'confirmed').length;
    const actor = API.getV2User();
    return wbShell(`
      <section class="vg-identity">
        <div><h2>${esc(actor?.name || '村医')}</h2><p>村医工作台 · ${esc(actor?.org || '村卫生室')}</p></div>
        <span class="vg-duty">${pending ? '待确认 ' + pending : '值班接诊'}</span>
      </section>
      ${wbMetrics([
        ['待确认', pending, 'data-act="tab" data-tab="staffTasks"'],
        ['待接诊', confirmed, 'data-act="tab" data-tab="staffTasks"'],
        ['全部预约', items.length, 'data-act="consult-history" data-to="consultList"'],
        ['排班', '查', 'data-act="go" data-to="staffSchedule"'],
      ])}
      <div class="vg-panel vg-rows">
        ${careLink('问诊待办', pending + ' 条待确认 · ' + confirmed + ' 条待接诊', ICON.list, 'staffTasks', 'tab')}
        ${careLink('问诊历史', '查看已完成或已取消的预约', ICON.cert, 'consultList', 'consult-history')}
        ${careLink('管理可约时段', '发布接诊时段和预约名额', ICON.grid, 'doctorSlots')}
        ${careLink('护理交接', '查看执行反馈和待处理异常', ICON.list, 'careTasks')}
        ${careLink('健康随访', '查看计划及实际随访结果', ICON.clinic, 'followupList')}
        ${careLink('我的排班', '查看值班安排', ICON.grid, 'staffSchedule')}
        ${careLink('消息与通知', '', ICON.rescue, 'workMessages')}
      </div>
    `);
  });
  MOUNT.staffHome = () => MOUNT.consultList();

  PAGES.staffTasks = () => consultQueue('active');
  MOUNT.staffTasks = () => MOUNT.consultList();

  const villageCategories = { health: '诊疗服务', social: '社保服务', medical: '医保服务', civil: '民政补贴', life: '农业服务', general: '产业服务' };
  const villageStates = { ...ORDER_STATUS_TEXT, verification: '待核验', handoff: '待签收', closed_today: '今日办结' };
  const villageScopes = { mine: '我的待办', all: '辖区工单', unassigned: '待分派', handled: '我的已办' };
  const villageAction = (to, params = {}) => `data-act="village-nav" data-to="${to}" data-vquery="${esc(new URLSearchParams(params))}"`;

  function villagePager(view) {
    const last = Math.max(1, Math.ceil(view.total / view.pageSize));
    if (last === 1) return '';
    const link = (label, page) => `<button type="button" class="mini-btn" ${villageAction(route.name, { ...route.params, page })} ${page < 1 || page > last ? 'disabled' : ''}>${label}</button>`;
    return `<nav class="vg-pager" aria-label="分页">${link('上一页', view.page - 1)}<span>${view.page} / ${last}</span>${link('下一页', view.page + 1)}</nav>`;
  }

  function villageTiles(links, cols = 4) {
    return `<div class="vg-tiles${cols === 3 ? ' vg-tiles-3' : ''}">${links.map(([label, icon, to, params, tone]) => `<button type="button" ${villageAction(to, params || {})}>
      <span class="vg-icon${tone ? ' vg-icon-' + tone : ''}">${icon}</span><span>${label}</span></button>`).join('')}</div>`;
  }

  function villageRow(title, subtitle, icon, attrs) {
    return `<button type="button" class="vg-row" ${attrs}>
      <span class="vg-icon">${icon}</span><span><b>${esc(title)}</b>${subtitle ? `<small>${esc(subtitle)}</small>` : ''}</span>${ICON.chevron}
    </button>`;
  }

  function villageOptions(entries, selected) {
    return entries.map(([value, label]) => `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(label)}</option>`).join('');
  }

  function villageOrderRow(order) {
    const urgent = order.overdue || order.category === 'emergency';
    return `<button type="button" class="vg-order${urgent ? ' vg-order-urgent' : ''}" data-act="order-detail" data-no="${esc(order.no)}">
      <span class="vg-order-top"><span>${esc(order.no)}</span><span class="vg-state ${urgent ? 'vg-urgent' : ''}">${order.overdue ? '已超时 · ' : ''}${esc(villageStates[order.state] || order.state)}</span></span>
      <span class="vg-order-main"><span class="vg-icon${urgent ? ' vg-icon-urgent' : ''}">${urgent ? ICON.rescue : ICON.list}</span><span><strong>${esc(order.itemName)}</strong><small>${esc(order.elderName)} · ${esc(order.group)}</small></span>${ICON.chevron}</span>
      <span class="vg-order-foot"><span>负责人 ${esc(order.assignee || '待分派')}</span><time>${ymd(order.createdAt)} ${hhmm(order.createdAt)}</time></span>
    </button>`;
  }

  function villageOnDuty(rows) {
    return !!(rows && rows.some(shift => shift.startAt <= Date.now() && shift.endAt >= Date.now()));
  }

  function villageDutyText(rows) {
    if (!rows) return '暂未读取值班';
    return villageOnDuty(rows) ? '值班中' : '当前未值班';
  }

  function villageIdentity(actor, schedule, note = '') {
    const onDuty = villageOnDuty(schedule);
    return `<section class="vg-identity">
      <div><h2>${esc(actor?.name || '村委工作人员')}</h2><p>${esc(actor?.org || '村级服务端')}${note ? ' · ' + esc(note) : ''}</p></div>
      <span class="vg-duty${onDuty ? '' : ' is-off'}">${esc(villageDutyText(schedule))}</span>
    </section>`;
  }

  function villageOverview() {
    const actor = API.getV2User();
    return careState(S.villageOverview, ({ orders, schedule, visits, emergencies }) => {
      const waitCount = emergencies?.items.filter(e => e.responseState === 'waiting').length ?? null;
      const pendingConsult = visits?.items?.filter(visit => visit.status === 'pending').length || 0;
      const stats = [
        ['我的待办', orders.stats.mine, { scope: 'mine' }],
        ['待受理', orders.stats.pending, { scope: 'all', state: 'pending_accept' }],
        ['待核验', orders.stats.verification, { scope: 'all', state: 'verification' }],
        ['今日办结', orders.stats.closedToday, { scope: 'all', state: 'closed_today' }],
      ];
      return `<div class="vg-dashboard">
        ${villageIdentity(actor, schedule, '村级服务端')}
        <div class="vg-metrics">${stats.map(([label, count, params]) => `<button type="button" ${villageAction('villageOrders', params)}><strong>${count}</strong><small>${label}</small></button>`).join('')}</div>
        <button type="button" class="vg-alarm${waitCount ? '' : ' vg-alarm-idle'}" ${villageAction('villageEmergency')}>
          <span class="vg-icon vg-icon-urgent">${ICON.rescue}</span>
          <span><strong>紧急事件</strong><small>${waitCount == null ? '打开查看响应记录' : (waitCount ? waitCount + ' 条待响应' : '暂无待响应事件')}</small></span>${ICON.chevron}
        </button>
        <section class="vg-panel">
          <header class="vg-heading"><h3>快捷办理</h3><button type="button" ${villageAction('villageServices')}>全部 ${ICON.chevron}</button></header>
          ${villageTiles([
            ['工单受理', ICON.list, 'villageOrders', { scope: 'all', state: 'pending_accept' }],
            ['村民档案', ICON.person, 'villageResidents'],
            ['材料核验', ICON.cert, 'villageOrders', { scope: 'all', state: 'verification' }],
            ['问诊预约', ICON.clinic, 'consultList', { view: 'pending' }],
            ['待转交', ICON.list, 'villageOrders', { scope: 'all', state: 'handoff' }],
            ['护理协调', ICON.person, 'careTasks', {}, 'warn'],
            ['政策通知', ICON.policy, 'policyOutreach', {}],
            ['值班排班', ICON.grid, 'staffSchedule'],
          ])}
        </section>
        <section>
          <header class="vg-heading"><h3>今日任务</h3><button type="button" ${villageAction('villageOrders', { scope: 'mine' })}>我的待办 ${ICON.chevron}</button></header>
          <div class="vg-panel vg-rows">
            ${pendingConsult ? villageRow('问诊预约待确认', pendingConsult + ' 条需协调', ICON.clinic, 'data-act="consult-pending" data-to="consultList"') : ''}
            ${waitCount ? villageRow('紧急事件待响应', waitCount + ' 条', ICON.rescue, villageAction('villageEmergency', { state: 'waiting' })) : ''}
          </div>
          <div class="vg-list" style="margin-top:8px">${orders.items.slice(0, 3).map(villageOrderRow).join('') || '<p class="vg-empty">暂无分派给您的工单。</p>'}</div>
        </section>
      </div>`;
    });
  }

  async function loadVillageOverview() {
    const [orders, duty, visits, emergencies] = await Promise.all([
      API.villageOrders({ scope: 'mine' }), API.staffSchedule().catch(() => null), API.consultList().catch(() => null),
      API.villageEmergencies().catch(() => null),
    ]);
    return { orders, schedule: duty?.items, visits, emergencies };
  }

  PAGES.villageHome = villageOverview;
  MOUNT.villageHome = async () => {
    const current = route;
    await loadCareView('villageOverview', loadVillageOverview);
    if (route !== current || !S.villageOverview?.orders) return;
    if (villageEmergencyTimer) clearInterval(villageEmergencyTimer);
    villageEmergencyTimer = setInterval(async () => {
      if (document.hidden) return;
      const emergencies = await API.villageEmergencies().catch(() => null);
      if (route !== current || !emergencies) return;
      const status = items => items?.map(e => [e.id, e.responseState, e.overdue]).join('|');
      const prior = status(S.villageOverview.emergencies?.items);
      S.villageOverview.emergencies = emergencies;
      if (prior !== status(emergencies.items)) refreshPageContent();
    }, 15000);
  };

  PAGES.villageOrders = () => careState(S.villageQueue, view => {
    const params = route.params;
    const filterHint = [params.state && villageStates[params.state], params.category && villageCategories[params.category], params.overdue && '仅超时']
      .filter(Boolean).join(' · ');
    return `<div class="vg-dashboard">
      <form class="vg-filter" data-village-form="orders">
        <label class="vg-search"><span class="sr-only">搜索工单</span><input type="search" name="q" maxlength="80" value="${esc(params.q)}" placeholder="姓名、事项、工单编号"></label>
        <button type="submit" class="mini-btn">查询</button>
        <input type="hidden" name="scope" value="${esc(params.scope || 'mine')}">
        ${params.elderId ? `<input type="hidden" name="elderId" value="${esc(params.elderId)}">` : ''}
        <details class="vg-advanced">
          <summary>条件筛选${filterHint ? ' · ' + esc(filterHint) : ''}</summary><div class="vg-fields">
            <label>办理状态<select name="state">${villageOptions([['', '全部状态'], ...Object.entries(villageStates)], params.state)}</select></label>
            <label>业务类别<select name="category">${villageOptions([['', '全部类别'], ...Object.entries(villageCategories)], params.category)}</select></label>
            <label>负责人<select name="assignee">${villageOptions([['', '全部负责人'], ...view.assignees.map(([id, name]) => [id, name || '未登记姓名'])], params.assignee)}</select></label>
            <label>排序<select name="sort">${villageOptions([['', '超时优先'], ['latest', '最新申请']], params.sort)}</select></label>
            <label>开始日期<input type="date" name="since" value="${esc(params.since)}"></label>
            <label>结束日期<input type="date" name="until" value="${esc(params.until)}"></label>
            <label class="vg-check"><input type="checkbox" name="overdue" value="1" ${params.overdue ? 'checked' : ''}>仅看超时</label>
            <button type="submit" class="mini-btn">应用筛选</button>
          </div>
        </details>
      </form>
      <nav class="vg-filters" aria-label="办理范围">${Object.entries(villageScopes).map(([value, label]) => `<button type="button" aria-pressed="${(params.scope || 'mine') === value}" ${villageAction('villageOrders', { ...params, scope: value, page: 1 })}>${label}</button>`).join('')}</nav>
      <header class="vg-heading"><p>${view.total} 条工单</p><button type="button" data-act="village-refresh">刷新</button></header>
      <div class="vg-list">${view.items.map(villageOrderRow).join('') || '<p class="vg-empty">没有符合条件的工单。</p>'}</div>
      ${villagePager(view)}
    </div>`;
  });
  MOUNT.villageOrders = () => loadCareView('villageQueue', params => API.villageOrders({ scope: 'mine', ...params }));

  PAGES.villageResidents = () => careState(S.villageDirectory, view => `<div class="vg-dashboard">
    <form class="vg-filter" data-village-form="residents"><label class="vg-search"><span class="sr-only">搜索本村村民</span>
      <input name="q" type="search" maxlength="60" value="${esc(route.params.q)}" placeholder="姓名、村组、脱敏手机号"></label><button type="submit" class="mini-btn">查询</button></form>
    <header class="vg-heading"><h3>辖区服务档案</h3><p>${view.total} 人</p></header>
    <div class="vg-panel vg-rows">${view.items.map(resident => villageRow(resident.name, (resident.groupName || '') + (resident.phone ? ' · ' + resident.phone : ''), ICON.person, villageAction('residentDetail', { id: resident.id }))).join('') || '<p class="vg-empty">没有符合条件的村民档案。</p>'}</div>
    ${villagePager(view)}
  </div>`);
  MOUNT.villageResidents = () => loadCareView('villageDirectory', API.villageResidents);

  PAGES.residentDetail = () => careState(S.villageResident, ({ resident, authorizations, team, candidates }) => `<div class="vg-dashboard">
    <section class="vg-profile-card">
      <p>${esc(resident.village || '辖区村民')}</p>
      <h2>${esc(resident.name)}</h2>
      <p>${esc(resident.groupName || '未分组')}</p>
    </section>
    <div class="vg-kv"><div class="kv"><span>联系号码</span><b>${esc(resident.phone || '未登记')}</b></div></div>
    <p class="vg-section-label">授权记录</p>
    <div class="vg-kv">${authorizations.map(a => `<div class="kv"><span>${esc(a.name)} · ${esc(a.relation)}</span><b>${a.status === 'active' && a.expiresAt > Date.now() ? '有效至 ' + ymd(a.expiresAt) : '已失效'}</b></div>`).join('') || '<div class="kv"><span>暂无授权记录</span><b>—</b></div>'}</div>
    <section class="vg-panel"><header class="vg-heading"><h3>责任团队</h3></header>
      <div class="vg-kv">${team.map(member => `<div class="kv"><span>${esc(member.title)}</span><b>${esc(member.staffName)}</b></div>`).join('') || '<p class="pad">暂无责任人员。</p>'}</div>
      ${candidates.length ? `<form class="care-form" data-care-form="care-team-assign">
        <label>新增或变更责任人员<select name="member" required>${villageOptions([['','选择本村在册人员'], ...candidates.map(person => [
          (['doctor','nurse'].includes(person.role) ? person.role : 'village_agent') + ':' + person.id, ROLES[person.role].name + ' · ' + person.name,
        ])])}</select></label>
        <label>变更说明<input name="reason" maxlength="300" required></label><button type="submit" class="btn btn-ghost btn-block">保存责任人员</button>
      </form>` : ''}
    </section>
    <button type="button" class="btn btn-primary btn-block" ${villageAction('villageOrders', { scope: 'all', elderId: resident.id })}>查看办理记录</button>
    <button type="button" class="btn btn-ghost btn-block" ${villageAction('policyOutreach',{elderId:resident.id,elderName:resident.name})}>发送政策通知</button>
    <button type="button" class="btn btn-ghost btn-block" ${villageAction('catalog', { elderId: resident.id })}>为这位村民代办</button>
  </div>`);
  MOUNT.residentDetail = () => loadCareView('villageResident', async ({ id }) => {
    const [file, team, candidates] = await Promise.all([API.villageResident(id), API.careTeam(id), API.careTeamCandidates(id)]);
    return { ...file, team: team.items, candidates: candidates.items };
  });

  PAGES.villageServices = () => `<div class="page vg-dashboard">
    <section><header class="vg-heading"><h3>六类便民服务</h3></header>
      ${villageTiles(Object.entries(villageCategories).map(([category, label]) => [label, category === 'health' ? ICON.clinic : ICON.list, 'villageOrders', { scope: 'all', category }]), 3)}
    </section>
    <section><header class="vg-heading"><h3>专项业务</h3></header>${villageTiles([
      ['问诊预约', ICON.clinic, 'consultList'],
      ['紧急救助', ICON.rescue, 'villageEmergency', {}, 'urgent'],
      ['材料核验', ICON.cert, 'villageOrders', { scope: 'all', state: 'verification' }],
      ['转交签收', ICON.list, 'villageOrders', { scope: 'all', state: 'handoff' }],
      ['护理协调', ICON.person, 'careTasks', {}, 'warn'],
      ['政策通知', ICON.policy, 'policyOutreach', {}],
      ['村民代办', ICON.list, 'villageResidents'],
    ])}</section>
  </div>`;

  PAGES.villageMe = () => {
    const { orders, schedule } = S.villageProfile || {};
    const actor = API.getV2User();
    return `<div class="page vg-dashboard">
      <section class="vg-profile-card">
        <p>${esc(actor?.org || '村委')}</p>
        <h2>${esc(actor?.name || '村委工作人员')}</h2>
        <p>${orders ? '本月负责新工单 ' + orders.stats.monthMine + ' 件' : '正在读取工作概况…'}</p>
        <span class="vg-duty${villageOnDuty(schedule) ? '' : ' is-off'}">${esc(villageDutyText(schedule))}</span>
      </section>
      <p class="vg-section-label">我的工作</p>
      <div class="vg-panel vg-rows">
        ${villageRow('值班与排班', '未来 14 天安排', ICON.grid, 'data-act="go" data-to="staffSchedule"')}
        ${villageRow('消息与通知', '分派给您的协调消息', ICON.rescue, 'data-act="go" data-to="workMessages"')}
        ${villageRow('我的办理记录', '已办结与已处理工单', ICON.list, villageAction('villageOrders', { scope: 'handled' }))}
      </div>
      <p class="vg-section-label">账号与设置</p>
      <div class="vg-panel vg-rows">
        ${villageRow('账号与安全', '登录身份与会话状态', ICON.cert, 'data-act="go" data-to="accountSecurity"')}
        ${villageRow('字体与无障碍', '标准 / 大字 / 特大字', ICON.me, 'data-act="go" data-to="villageAccessibility"')}
        ${S.demoEnabled ? villageRow('演示控制台', '切换全部演示用户与家庭关系', ICON.grid, 'data-act="go" data-to="demoConsole"') : ''}
        ${villageRow('帮助与反馈', '', ICON.list, 'data-act="go" data-to="help"')}
        ${villageRow('关于乡亲办', '家庭照护协同 V2.2', ICON.home, 'data-act="go" data-to="about"')}
      </div>
      <button type="button" class="btn btn-ghost btn-block vg-logout" data-act="logout">退出登录</button>
    </div>`;
  };
  MOUNT.villageMe = () => loadCareView('villageProfile', loadVillageOverview);

  PAGES.accountSecurity = () => {
    const actor = API.getV2User() || {};
    const phone = String(actor.phone || '').replace(/^(\d{3})\d{4}(\d{4})$/, '$1****$2');
    return `<div class="page vg-dashboard">
      <p class="vg-note">仅展示当前登录会话信息。修改密码等能力接入统一账号体系后再开放。</p>
      <div class="vg-kv">
        <div class="kv"><span>姓名</span><b>${esc(actor.name || '—')}</b></div>
        <div class="kv"><span>角色</span><b>村委工作人员</b></div>
        <div class="kv"><span>所属组织</span><b>${esc(actor.org || '—')}</b></div>
        <div class="kv"><span>手机号</span><b>${esc(phone || '未绑定')}</b></div>
        <div class="kv"><span>会话状态</span><b>${API.getV2Token() || actor.id ? '已登录' : '未登录'}</b></div>
      </div>
      <button type="button" class="btn btn-ghost btn-block" data-act="logout">退出并清理会话</button>
    </div>`;
  };

  PAGES.villageAccessibility = () => `<div class="page vg-dashboard">
    <p class="vg-note">选择适合自己的界面字号。放大后列表与按钮仍保持可点击。</p>
    <div class="vg-filters">${['标准', '大字', '特大字'].map((label, index) => `<button type="button" aria-pressed="${index === (S.fs || 0)}" data-act="village-font" data-size="${index}">${label}</button>`).join('')}</div>
  </div>`;

  // ---------------- 语音 / 打字 ----------------
  let voiceState = { phase: 'listen', result: null, mode: 'voice', typed: '' };

  PAGES.voice = () => {
    const r = voiceState.result;
    if (voiceState.mode === 'text' && !r) return voiceTextPage();

    return `<div class="page voice-page">
      <div class="voice-orb ${r ? 'done' : 'listening'}">
        <span class="orb">${ICON.mic}</span>
        ${r ? '' : '<i class="ripple"></i><i class="ripple r2"></i>'}
      </div>
      <div class="voice-hint">${r ? '听清楚了' : '请说延安话，我在听…'}</div>

      ${r ? `
        <div class="card bubble">
          <div class="said">${esc(r.text)}</div>
          ${r.standard && r.standard !== r.text ? `<div class="tr"><span class="tr-k">普通话</span><span class="tr-v">${esc(r.standard)}</span></div>` : ''}
          ${r.words && r.words.length ? `<div class="words">${r.words.map((w) => `<span class="w"><i>${esc(w.dialect)}</i>=${esc(w.meaning)}</span>`).join('')}</div>` : ''}
          ${r.svc
            ? `<div class="intent">
                 <span class="i-k">${ICON.target} 要办的事</span>
                 <span class="i-v">${esc(r.intent)}</span>
                 <span class="i-c">${r.from === 'text' ? '文字识别' : '方言识别'} ${r.confidence}</span>
               </div>`
            : `<div class="intent miss">
                 <span class="i-k">没听明白</span>
                 <span class="i-v">您再说一遍，或点下面的说法</span>
               </div>`}
          <div class="engine">${esc(r.engine)} · ${r.latency}ms</div>
        </div>
        ${r.svc
          ? `<button class="btn btn-primary btn-block big" data-act="voice-go">就这样办</button>`
          : `<div class="say-chips">${D.voiceSamples.slice(0, 4).map((v) => `<button class="say-chip big" data-act="say" data-svc="${v.svc}">“${esc(v.said)}”</button>`).join('')}</div>`}
        <button class="btn btn-ghost btn-block big" data-act="voice">再说一遍</button>
        <button class="btn btn-ghost btn-block big" data-act="voice-text">改成打字</button>
      ` : `
        <div class="wave">${Array.from({ length: 24 }).map((_, i) => `<i style="animation-delay:${(i * 0.06).toFixed(2)}s"></i>`).join('')}</div>
        <div class="say-chips">
          ${D.voiceSamples.map((v) => `<button class="say-chip big" data-act="say" data-svc="${v.svc}">“${esc(v.said)}”</button>`).join('')}
        </div>
        <button class="btn btn-ghost btn-block big" data-act="voice-text">说不清？点这里打字</button>
        <button class="btn btn-ghost btn-block big" data-act="back">取消</button>
      `}
    </div>`;
  };

  function voiceTextPage() {
    return `<div class="page">
      <div class="sec pad-top">
        <h2 class="page-h2">打字告诉我要办啥</h2>
        <p class="page-p">写几个字就行，不用写全，比如“认证”“交电费”。</p>
      </div>

      <div class="big-input">
        <textarea id="voiceText" rows="2" placeholder="例如：我要办养老认证">${esc(voiceState.typed || '')}</textarea>
      </div>

      <div class="sec">
        <div class="sec-head"><h3>不会写？点一句现成的</h3></div>
        <div class="chips big">
          ${['我要办养老认证', '我要交电费', '查我的补贴', '我不舒服', '给女儿打电话'].map((t) => `<button class="chip tap" data-act="fill-text" data-t="${esc(t)}">${esc(t)}</button>`).join('')}
        </div>
      </div>

      <div class="sec">
        <button class="btn btn-primary btn-block big" data-act="text-submit">就这么办</button>
        <button class="btn btn-ghost btn-block big" data-act="voice">还是说话吧</button>
      </div>
      <div class="tips">打字和说话是一回事，都一样能办。</div>
    </div>`;
  }

  MOUNT.voice = () => {
    if (voiceState.result || voiceState.mode === 'text') return;
    const chips = $$('.say-chip');
    if (!chips.length) return;
    later(500, () => {
      if (route.name !== 'voice') return;
      runAsr();
    });
  };

  async function runAsr(prefer, text) {
    if (route.name !== 'voice') return;
    voiceState.phase = 'asr';
    loading(true, text ? '正在识别…' : '正在识别延安方言…');
    const body = text ? { text } : { prefer: prefer || (S.auto ? 'cert' : undefined) };
    const res = await API.call('asr', body);
    loading(false);
    voiceState.result = res.data || D.voiceSamples[0];
    if (route.name === 'voice') render();
  }

  // ---------------- 社保认证 ----------------

  PAGES.certIdentity = () => {
    const e = S.elder;
    return `<div class="page">
      ${stepBar(1)}
      <div class="sec pad-top">
        <h2 class="page-h2">先核对是您本人</h2>
        <p class="page-p">信息由村里提前登记好，您看一眼对不对。</p>
      </div>
      <div class="card pad">
        <div class="kv"><span>姓名</span><b>${esc(e.name)}</b></div>
        <div class="kv"><span>身份证</span><b class="mono">${esc(e.maskedId)}</b></div>
        <div class="kv"><span>村组</span><b>${esc(e.group)} ${esc(e.house)}</b></div>
        <div class="kv"><span>办理事项</span><b style="color:#0e8a3e">养老金待遇资格认证</b></div>
        <div class="kv"><span>户籍</span><b>${esc(V.district)}${esc(V.town)}${esc(V.name)}</b></div>
      </div>
      <div class="sec">
        <button class="btn btn-primary btn-block" data-act="go" data-to="certHelp">查看本人认证方式</button>
        <button class="btn btn-ghost btn-block" data-act="go" data-to="catalog" data-category="social">申请村级认证协助</button>
      </div>
      <div class="tips">认证资格和结果请通过官方渠道核对。</div>
    </div>`;
  };

  function stepBar(n) {
    return `<div class="flow-steps">
      ${['核对信息', '人脸核验', '提交办理', '完成'].map((t, i) => `
        <div class="fs ${i + 1 < n ? 'done' : i + 1 === n ? 'on' : ''}">
          <i>${i + 1 < n ? ICON.check : i + 1}</i><span>${t}</span>
        </div>`).join('')}
    </div>`;
  }

  function pensionChannelPage(title,description) {
    return `<div class="page">
      <div class="card pad">
        <h2 class="page-h2">${esc(title)}</h2>
        <p>${esc(description)}</p>
      </div>
      <div class="sec">
        <button class="btn btn-primary btn-block" data-act="go" data-to="certHelp">查看官方认证方式</button>
        <button class="btn btn-ghost btn-block" data-act="go" data-to="catalog" data-category="social">申请村级协助</button>
      </div>
    </div>`;
  }
  PAGES.certFace = () => pensionChannelPage('请在官方渠道核验身份','乡亲办未接入官方人脸核验。请通过电子社保卡完成本人认证。');
  PAGES.certSubmit = () => pensionChannelPage('请通过官方渠道提交','打开电子社保卡或人社服务平台，按官方步骤提交本人认证。');
  PAGES.certResult = () => pensionChannelPage('请查看官方认证结果','此页面没有官方认证回执。认证状态和有效期请以官方渠道的记录为准。');
  let startingCall = false;

  function syncOrder(o) {
    if (!o) return;
    const i = S.orders.findIndex((x) => x.no === o.no);
    if (i >= 0) S.orders[i] = { ...S.orders[i], ...o };
    else S.orders.unshift(o);
    persist();
  }

  // ---------------- 通话对象 ----------------
  const CONTACTS = {
    clinic: [
      { id: 'doc1', name: '李建国', role: '乡村医生 · 三台庄卫生室', scene: '远程问诊', free: true },
      { id: 'doc2', name: '邓小军', role: '南泥湾镇卫生院 · 全科', scene: '远程问诊', free: false },
      { id: 'doc3', name: '高志强', role: '县医院 · 内科（远程会诊）', scene: '远程问诊', free: true },
    ],
    family: [
      { id: 'fam1', name: '张海燕', role: '女儿 · 常用联系人', scene: '亲情连线', free: true },
      { id: 'fam2', name: '张建国', role: '儿子', scene: '亲情连线', free: true },
    ],
    village: [
      { id: 'vil1', name: '王会计', role: '村委值班 · 社保/医保事项', scene: '联系村委', free: true },
    ],
  };

  const SVC_OF_CALL = { family: 'FAMILY', clinic: 'CLINIC', village: 'CERT', rescue: 'RESCUE' };

  // 紧急呼叫：同时通知四方
  const RESCUE_TARGETS = [
    { id: 'r1', name: '村医 李建国', role: '村卫生室 · 7×24 值班', delay: 700 },
    { id: 'r2', name: '女儿 张海燕', role: '家属 · 一键通知', delay: 1500 },
    { id: 'r3', name: '村委 王会计', role: '村委会 · 网格员', delay: 2300 },
    { id: 'r4', name: '120 急救中心', role: '演示环境不真实拨号', delay: 3100 },
  ];

  PAGES.pick = () => {
    const kind = route.params.kind || 'clinic';
    const isV2 = route.params.mode === 'v2' && S.pick && S.pick.list && S.pick.list.length;
    if (isV2) {
      const items = S.pick.list;
      return `<div class="page">
        <div class="pick-head">
          <h2 class="page-h2">${kind === 'family' ? '选择要联系的家人' : '选择接诊的村医'}</h2>
          <p class="page-p">${esc(S.pick.note || '来自值班表与在岗状态')}</p>
        </div>
        <div class="recent">
          ${items.map((c) => `
            <button class="rc" data-act="v2-call" data-type="${esc(c.type)}" data-id="${esc(c.id)}">
              <span class="rc-ic" style="background:${c.type === 'family' ? '#E8F1EC' : '#E8EFF6'};color:${c.type === 'family' ? '#17724F' : '#2F6FA8'}">${c.type === 'family' ? ICON.family : ICON.clinic}</span>
              <span class="rc-t"><b>${esc(c.name)}</b><span>${esc(c.label || '')} · ${esc(c.reason || '')}</span></span>
              <span class="rc-s ${c.available ? 'ok' : 'run'}">${c.available ? '可联系' : '忙线'}</span>
            </button>`).join('')}
        </div>
        <div class="pick-tip">接通前会先发出会话邀请，对方接听后才建立通话</div>
        <div class="page-foot">演示环境：不产生真实音视频</div>
      </div>`;
    }
    const list = CONTACTS[kind] || CONTACTS.clinic;
    const isClinic = kind === 'clinic';
    return `<div class="page">
      <div class="pick-head">
        <h2 class="page-h2">${isClinic ? '选择今天值班的村医' : '选择要联系的家人'}</h2>
        <p class="page-p">${isClinic ? '只显示今日值班且空闲的医生，忙线的会自动跳过' : '点一下就能视频，不用自己拨号'}</p>
      </div>

      <div class="recent">
        ${list.map((c) => `
          <button class="rc ${c.free ? '' : 'busy'}" ${c.free ? `data-act="call-cid" data-cid="${c.id}" data-kind="${kind}"` : 'disabled'}>
            <span class="rc-ic" style="background:${isClinic ? '#E8EFF6' : '#E8F1EC'};color:${isClinic ? '#2F6FA8' : '#17724F'}">${isClinic ? ICON.clinic : ICON.family}</span>
            <span class="rc-t"><b>${esc(c.name)}</b><span>${esc(c.role)}</span></span>
            <span class="rc-s ${c.free ? 'ok' : 'run'}">${c.free ? (isClinic ? '值班中' : '在线') : '忙线中'}</span>
          </button>`).join('')}
      </div>

      <div class="pick-tip">${isClinic ? '💡 接通后会占用一条线路，忙线医生不会被打扰' : '💡 家属电话由系统代拨，老人不用记号码'}</div>
      <div class="page-foot">通话为演示，对方为模拟接听</div>
    </div>`;
  };

  PAGES.rescue = () => {
    const st = S.rescueState || {};
    const ev = st.event;
    const targets = (ev && ev.targets) || [];
    return `<div class="page rescue-page">
    <div class="rs-hero">
      <div class="rs-pulse"><span>${ICON.rescue}</span></div>
      <div class="rs-title">${ev ? '已发起求助' : '紧急呼叫'}</div>
      <div class="rs-sub">${ev ? '正在通知值班人员与家属' : '点击下方按钮发起求助'}</div>
    </div>

    ${st.error ? `<div class="card pad" style="color:#B3261E">发起失败：${esc(st.error)}<br>请直接拨打 120</div>` : ''}

    <div class="card pad rs-list">
      ${targets.length ? targets.map((r) => `
        <div class="rs-row">
          <span class="rs-dot"></span>
          <span class="rs-name">${esc(r.name)}<i>${esc(typeLabel(r.type))}${r.channel === 'sms' ? ' · 短信' : ''}</i></span>
          <span class="rs-state">${r.channel === 'sms' ? '待短信通知' : '待接听'}</span>
        </div>`).join('') : '<div class="empty">尚未发起求助</div>'}
    </div>

    <a class="btn btn-danger btn-block" href="tel:120">直接拨打 120</a>
    <div class="rs-note">
      ${ev ? '村级求助已登记，进度以实际响应记录为准。' : '遇急危重症请直接拨打 120。'}
    </div>

    ${ev ? `<button type="button" class="btn btn-ghost btn-block" ${villageAction('emergencyDetail', { id: ev.eventId })}>查看求助进度</button>` :
      `<button type="button" class="btn btn-ghost btn-block" data-act="rescue-start" ${st.loading ? 'disabled' : ''}>发起村级求助</button>`}
    <button class="btn btn-ghost btn-block" data-act="tab" data-tab="home">回首页</button>
  </div>`;
  };

  async function startRescue() {
    if (S.rescueState?.loading) return;
    const request = { loading: true };
    S.rescueState = request;
    go('rescue');
    const current = route;
    refreshPageContent();
    try {
      if (!API.getV2Token()) throw new Error('未连接办理服务');
      const event = await API.createEmergency('urgent');
      if (S.rescueState === request) S.rescueState = { event };
    } catch (e) {
      if (S.rescueState === request) S.rescueState = { error: e.message || '未知错误' };
    }
    if (route === current) refreshPageContent();
  }

  function typeLabel(x) {
    return x === 'family' ? '家属' : x === 'doctor' ? '值班村医' : x === 'village' ? '值班村委' : x === 'manager' ? '紧急责任人' : '联系人';
  }

  // ---------------- 视频通话 ----------------
  callState = Object.assign(CALL_IDLE(), { type: 'family' });

  PAGES.call = () => {
    if (callState.status==='idle' || (!callState.sessionId && !callState.peer)) return '<div class="page"><h2 class="page-h2">当前没有通话</h2><p>请从服务入口选择联系人。</p></div>';

    const p = (callState && callState.peer) || { name: '对方', role: '联系人', scene: '通话' };
    return `<div class="call-page">
      <div class="call-bg">
        <video id="callLocal" playsinline muted class="call-local"></video>
        <div class="call-local-ph" id="callLocalPh">本机摄像头<br>未授权</div>
        <div class="call-remote">
          <div class="cr-avatar" id="crAvatar">${big(ICON.person, 92)}</div>
          <div class="cr-name">${esc(p.name)}</div>
          <div class="cr-role">${esc(p.role)}</div>
          <div class="cr-status" id="callStatus" aria-live="polite">正在呼叫…</div>
        </div>
        <div class="call-caption" id="callCaption" aria-live="polite">对方：能听见吗？</div>
      </div>
      <div class="call-controls">
        <button class="cc" data-act="call-cam"><span>${ICON.family}</span><i>摄像头</i></button>
        <button class="cc" data-act="call-mute"><span>${ICON.mic}</span><i>麦克风</i></button>
        <button class="cc" data-act="call-caption"><span>${ICON.list}</span><i>字幕</i></button>
        <button class="cc hangup" data-act="call-hangup"><span>${ICON.phone}</span><i>挂断</i></button>
      </div>
      <div class="call-tip">演示环境：视频画面来自本机摄像头，对方为模拟接听</div>
    </div>`;
  };

  MOUNT.call = async () => {
    if (!callState || callState.status === 'idle' || (!callState.sessionId && !callState.peer)) {
      return;
    }
    if (callState.mounted) return;
    callState.mounted = true;
    const v = $('#callLocal');
    const ph = $('#callLocalPh');
    const okCam = await startCamera(v);
    if (!okCam) {
      if (v) v.style.display = 'none';
      if (ph) ph.style.display = 'flex';
    } else if (ph) {
      ph.style.display = 'none';
    }
    const p = callState.peer;
    // 只有接入真实 RTC 且对方已接听，才显示"通话中"并计时
    later(1200, () => {
      const st = $('#callStatus');
      if (callState && callState.gateway !== 'configured') {
        if (st) { st.textContent = '模拟视频 · 未接通真实音视频'; st.classList.remove('ok'); }
        if (callState) callState.connected = false;
        return;
      }
      if (st) { st.textContent = '已发出邀请，等待对方接听…'; }
    });
  };

  // ---------------- 政策 ----------------
  const policySources = [
    { title: '2027 年度陕西居民医保政策解读', meta: '杨陵区人民政府 · 2026-11-05', url: 'https://www.ylq.gov.cn/zfxxgk/zdlygk/ylws/ybxx/2119606680464191489.html' },
    { title: '城乡居民社保缴费渠道', meta: '国家税务总局 · 办理指南', url: 'https://www.chinatax.gov.cn/chinatax/n810351/n810906/c5168155/content.html' },
    { title: '养老金待遇资格认证', meta: '人社政务服务平台 · 办理指南', url: 'https://www.12333.gov.cn/rsbggfwwt/api/itemLibrary/category/getBasicInfosKstb?basicInfosId=179f53fd37e0f4ef776d88d4199848d9' },
    { title: '国家医保局最新动态', meta: '国家医保局 · 官方更新栏目', url: 'https://www.nhsa.gov.cn/col/col14/index.html' },
    { title: '陕西省人社厅政策发布', meta: '陕西省人社厅 · 官方网站', url: 'https://rst.shaanxi.gov.cn/' },
    { title: '延安本地公告', meta: '延安市人民政府 · 官方网站', url: 'https://www.yanan.gov.cn/' },
  ];

  function policyLink(p) {
    return `<a class="care-link" href="${esc(p.url)}" target="_blank" rel="noopener">
      <span class="care-link-icon">${ICON.list}</span><span><b>${esc(p.title)}</b><small>${esc(p.meta)}</small></span>${ICON.chevron}
    </a>`;
  }

  PAGES.policyList = () => `<div class="page care-page">
    ${careHero('医保与社保', '政策查询', ICON.policy)}
    <div class="care-links">${policySources.map(policyLink).join('')}</div>
    ${careLink('村级政策通知','查看本村发给您或家人的通知',ICON.policy,'policyOutreach')}
    <div class="sec-head"><h3>国家医保局最新政策</h3></div>
    ${S.officialPolicies?.items?.length ? `<div class="care-links">${S.officialPolicies.items.map(p => policyLink({ ...p, meta: p.date })).join('')}</div>` : ''}
    <p class="care-hint" role="status">${!S.officialPolicies ? '正在查询官方栏目…' :
      S.officialPolicies.stale ? (S.officialPolicies.items?.length ? '暂时无法更新，已显示上次读取的政策。' : '暂时无法读取最新政策，可以打开上方官网。') :
      '最近检查 ' + ymd(S.officialPolicies.updatedAt) + ' ' + hhmm(S.officialPolicies.updatedAt)}</p>
    ${careLink('医保、社保与生活缴费', '查看微信办理入口', ICON.policy, 'powerHelp')}
  </div>`;
  MOUNT.policyList = () => loadCareView('officialPolicies', async () => {
    try {
      const response = await fetch('/api/official-policies', { signal: AbortSignal.timeout(7000) });
      if (response.ok) return await response.json();
    } catch { /* 保留官网入口 */ }
    return { stale: true };
  });

  PAGES.checkinRecord = () => careState(S.checkinRecord, row=>wbShell(`
    ${careHero('报平安',row.elderName,ICON.cert,row.day+' '+hhmm(row.recordedAt))}
    <section class="vg-panel pad"><h3>本人已报平安</h3>${row.note?`<p>${esc(row.note)}</p>`:''}</section>
  `));
  MOUNT.checkinRecord = () => loadCareView('checkinRecord',({id})=>API.checkin(id));

  PAGES.policyOutreach = () => careState(S.policyOutreach, ({items,choices,catalog,elderId,elderName}) => wbShell(`
    ${careHero(S.role==='village'?'村委工作台':'村级通知','政策送达',ICON.policy)}
    ${S.role==='village' && !elderId ? careLink('选择村民后发送通知','在本村档案中选择通知对象',ICON.person,'villageResidents') : ''}
    ${S.role==='village' && elderId ? `<form class="care-form card" data-care-form="policy-send">
      <h3>发送给 ${esc(elderName || '所选村民')}</h3>
      ${choices.length?`<label>选用已登记的政策<select name="policyId">${villageOptions([['','手动登记政策来源'],...choices.map(p=>[p.id,p.title])])}</select></label>`:''}
      <details ${choices.length?'':'open'}><summary>填写政策出处</summary>
        <label>政策标题<input name="title" maxlength="120"></label>
        <label>发布机构<input name="sourceOrg" maxlength="80"></label>
        <label>政策正文链接<input name="sourceUrl" type="url" maxlength="1000" placeholder="HTTPS 政府网站链接"></label>
      </details>
      <label>村委送达说明<textarea name="note" rows="3" maxlength="1000" required></textarea></label>
      <label>关联可办事项<select name="itemCode">${villageOptions([['','仅通知'],...catalog.map(item=>[item.code,item.name])])}</select></label>
      <button type="submit" class="btn btn-primary btn-block">发送站内通知</button>
    </form>` : ''}
    <div class="care-links">${items.map(row=>`<button class="care-link" type="button" ${villageAction('policyNotice',{id:row.id})}>
      <span class="care-link-icon">${ICON.policy}</span><span><b>${esc(row.title)}</b><small>${esc(row.elderName)} · ${row.readAt?'已查看':'未查看'}</small></span>${ICON.chevron}
    </button>`).join('') || '<p class="vg-empty">暂无政策送达记录。</p>'}</div>
  `));
  MOUNT.policyOutreach = () => loadCareView('policyOutreach',async ({elderId,elderName})=>{
    const [outreach,catalog] = await Promise.all([API.policyOutreach(),elderId && S.role==='village' ? API.catalog() : {items:[]}]);
    return {...outreach,catalog:catalog.items,elderId,elderName};
  });

  PAGES.policyNotice = () => careState(S.policyNotice, row=>wbShell(`
    ${careHero('村级政策通知',row.title,ICON.policy,row.elderName+' · '+ymd(row.createdAt))}
    <section class="vg-panel pad">
      <h3>村委送达说明</h3><p>${esc(row.body)}</p>
      <p>登记人 ${esc(row.sender)} · 发布机构 ${esc(row.sourceOrg)}</p>
      ${/^https:\/\//i.test(row.sourceUrl||'') ? `<a class="btn btn-ghost btn-block" href="${esc(row.sourceUrl)}" target="_blank" rel="noopener noreferrer">核对政策原文</a>`:''}
    </section>
    ${S.role==='village' ? `<section class="vg-panel pad"><h3>本人查看状态</h3><p>${row.readAt?ymd(row.readAt)+' '+hhmm(row.readAt)+' 已查看':'尚未查看'}</p>
      ${row.followedAt?`<p>${ymd(row.followedAt)} ${hhmm(row.followedAt)} · ${esc(row.followupNote)}</p>`:''}</section>
      <form class="care-form card" data-care-form="policy-followup"><label>实际回访情况<textarea name="note" maxlength="300" rows="2" required></textarea></label>
      <button class="btn btn-ghost btn-block" type="submit">登记回访</button></form>` :
      `${!row.readAt?'<form class="care-form" data-care-form="policy-read"><button class="btn btn-ghost btn-block" type="submit">确认已查看</button></form>':''}
      ${row.itemCode?`<button type="button" class="btn btn-primary btn-block" ${villageAction('itemDetail',{code:row.itemCode,elderId:row.elderId})}>查看关联办理事项</button>`:''}`}
  `));
  MOUNT.policyNotice = () => loadCareView('policyNotice',({id})=>API.policyOutreachDetail(id));

  PAGES.policyDetail = () => {
    const p = D.policies.find((x) => x.id === route.params.id) || D.policies[0];
    return `<div class="page">
      <div class="sec pad-top">
        <span class="pr-tag">${esc(p.tag)}</span>
        <h2 class="page-h2">${esc(p.title)}</h2>
        <p class="pd-meta">${esc(p.source)} · 发布 ${esc(p.date)}${p.deadline ? ' · 截止 ' + esc(p.deadline) : ''}</p>
      </div>
      <div class="card pad">
        ${p.body.map((t) => `<p class="pd-p">${esc(t)}</p>`).join('')}
      </div>
      ${p.steps && p.steps.length ? `
        <div class="sec">
          <div class="sec-head"><h3>怎么办</h3></div>
          <div class="card pad">
            ${p.steps.map((s, i) => `<div class="pd-step"><i>${i + 1}</i><span>${esc(s)}</span></div>`).join('')}
          </div>
        </div>` : ''}
      ${p.need && p.need.length ? `
        <div class="sec">
          <div class="sec-head"><h3>需要带什么</h3></div>
          <div class="card pad"><div class="chips">${p.need.map((n) => `<span class="chip">${esc(n)}</span>`).join('')}</div></div>
        </div>` : ''}
      <div class="sec">
        <div class="card pad">
          <div class="kv"><span>咨询</span><b>${esc(p.phone)}</b></div>
          <div class="kv"><span>办理方式</span><b>语音办理 / 村委代办 / 窗口办理</b></div>
        </div>
      </div>
      <div class="sec">
        <button class="btn btn-primary btn-block" data-act="speak-policy" data-id="${p.id}">用延安话播一遍</button>
        <button class="btn btn-ghost btn-block" data-act="voice">我要办这个</button>
      </div>
      <div class="page-foot">政策内容为演示文本，以正式文件为准</div>
    </div>`;
  };

  // ---------------- 无障碍：震动 / 朗读 ----------------
  function buzz(pattern) {
    try { if (navigator.vibrate) navigator.vibrate(pattern || 16); } catch (e) { /* ignore */ }
  }

  function speakPage() {
    try {
      if (!window.speechSynthesis) { toast('这台设备不支持朗读'); return; }
      const body = document.querySelector('.m-body');
      const title = (document.querySelector('.m-nav-title') || {}).textContent || '';
      const raw = body ? body.innerText : '';
      const text = (title + '。' + raw.replace(/\s+/g, ' ').slice(0, 320)).trim();
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'zh-CN';
      u.rate = 0.92;
      window.speechSynthesis.speak(u);
    } catch (e) { /* ignore */ }
  }

  // ---------------- 手语视频 ----------------
  PAGES.sign = () => {
    const items = [
      ['养老金认证', 'pension', '#17724F'],
      ['紧急救助', 'rescue', '#BE4A3F'],
      ['远程问诊', 'rescue', '#2F6FA8'],
      ['亲情连线', 'family', '#C2703D'],
    ];
    return `<div class="page">
      <div class="sec pad-top"><h2 class="page-h2">手语视频教程</h2></div>
      <div class="sign-grid">
        ${items.map(([n, key, c]) => `
          <button type="button" class="sign-card" data-act="sign-play" data-video="${key}">
            <span class="sign-poster" style="--sc:${c}">
              <span class="sign-play">▶</span>
            </span>
            <span class="sign-t">${esc(n)}</span>
            ${n === '远程问诊' ? '<span class="sign-d">播放紧急救助手语教程</span>' : ''}
          </button>`).join('')}
        <div class="sign-card"><span class="sign-t">政策播报</span><span class="sign-d">暂无视频</span></div>
        <div class="sign-card"><span class="sign-t">找人代办</span><span class="sign-d">暂无视频</span></div>
      </div>
    </div>`;
  };
  PAGES.signVideo = () => {
    const key = route.params.video;
    const titles = { pension: '养老金认证', rescue: '紧急救助', family: '亲情连线' };
    if (!Object.hasOwn(titles, key)) return '<div class="page">找不到这个视频。</div>';
    const src = '/tutorial-video/' + key;
    return `<div class="page"><h2 class="page-h2">${titles[key]}</h2>
      <video class="sign-player" controls playsinline preload="metadata">
        <source src="${src}.webm" type="video/webm">
        <source src="${src}.mp4" type="video/mp4">
      </video>
      <p id="videoError" role="status"></p>
      <div class="care-options">
        <button type="button" class="mini-btn" data-act="video-retry">重新加载</button>
        <a class="mini-btn" href="${src}.mp4" target="_blank" rel="noopener">打开原视频</a>
        <a class="mini-btn" href="${src}.mp4" download>下载视频</a>
      </div></div>`;
  };
  MOUNT.signVideo = () => {
    const video = $('.m-body video');
    if (video) {
      const message = $('#videoError');
      const fail = () => { message.textContent = '当前页面未能加载视频，可打开或下载原视频。'; };
      video.addEventListener('error', fail);
      video.querySelector('source:last-child').addEventListener('error', fail);
      video.addEventListener('loadedmetadata', () => { message.textContent = ''; });
      video.play().catch(() => {});
    }
  };

  const emergencyStates = { waiting: '待响应', handling: '处理中', followup: '待跟进', closed: '已结案' };
  const emergencyLevels = { normal: '一般', urgent: '紧急', critical: '危急' };
  const emergencyOrigins = { elder: '老人自助求助', family: '家属代为求助', village: '村委登记', agent: '代办员登记' };
  const emergencyActions = { ack: '确认响应', close: '回访结案', escalate: '升级处理', notify: '发起协调', note: '处理记录' };

  PAGES.villageEmergency = () => careState(S.villageEmergency, ({ items, legacy }) => {
    const filter = route.params.state;
    const visible = filter ? items.filter(e => e.responseState === filter) : items.filter(e => e.responseState !== 'closed');
    return `<div class="vg-dashboard">
      <div class="vg-metrics-light">${Object.entries(emergencyStates).map(([key, name]) => `<button type="button" aria-current="${filter === key}" ${villageAction('villageEmergency', { state: key })}><strong>${items.filter(e => e.responseState === key).length}</strong><small>${name}</small></button>`).join('')}</div>
      <header class="vg-heading"><h3>${emergencyStates[filter] || '当前事件'}</h3><button type="button" data-act="village-refresh">刷新</button></header>
      <div class="vg-list">${visible.map(e => `<button type="button" class="vg-order vg-order-urgent" ${villageAction('emergencyDetail', { id: e.id })}>
        <span class="vg-order-top"><span>${esc(e.id)}</span><span class="vg-state vg-urgent">${e.overdue ? '响应超时 · ' : ''}${esc(emergencyStates[e.responseState])}</span></span>
        <span class="vg-order-main"><span class="vg-icon vg-icon-urgent">${ICON.rescue}</span><span><strong>${esc(e.elderName)} · ${esc(emergencyLevels[e.level])}求助</strong><small>${esc(e.group)} · ${esc(emergencyOrigins[e.source] || '已登记')}</small></span>${ICON.chevron}</span>
        <span class="vg-order-foot"><span>${esc(e.responder || '等待响应')}</span><time>${ymd(e.createdAt)} ${hhmm(e.createdAt)}</time></span>
      </button>`).join('') || '<p class="vg-empty">这一栏暂无事件。</p>'}</div>
      ${legacy.length ? `<details class="vg-panel" style="padding:12px"><summary>历史救助工单（${legacy.length}）</summary><p class="vg-note" style="margin:8px 0">早期记录按原工单编号查询。</p>
        <div class="vg-rows">${legacy.map(e => villageRow(e.elderName + ' · 历史救助', e.no, ICON.list, `data-act="order-detail" data-no="${esc(e.no)}"`)).join('')}</div></details>` : ''}
      <div class="vg-alarm"><span class="vg-icon vg-icon-urgent">${ICON.rescue}</span><span><strong>急危重症请直接拨打 120</strong><small>平台通知成功不等于救援已到达</small></span><a class="mini-btn" href="tel:120">拨打 120</a></div>
    </div>`;
  });
  MOUNT.villageEmergency = () => loadCareView('villageEmergency', API.villageEmergencies);

  PAGES.emergencyDetail = () => careState(S.emergencyView, ({ event: e, timeline, recipients, contactPhone }) => {
    const operator = S.role === 'village';
    return `<div class="vg-dashboard">
      <section class="vg-profile-card">
        <p>${esc(emergencyStates[e.responseState])} · ${esc(e.id)}</p>
        <h2>${esc(e.elderName)} · 紧急求助</h2>
        <p>${esc(e.group || '')} · ${esc(emergencyOrigins[e.source] || '已登记')}</p>
      </section>
      <div class="vg-kv">
        <div class="kv"><span>级别</span><b>${esc(emergencyLevels[e.level])}</b></div>
        <div class="kv"><span>发起时间</span><b>${ymd(e.createdAt)} ${hhmm(e.createdAt)}</b></div>
        <div class="kv"><span>响应人员</span><b>${esc(e.responder || '待响应')}</b></div>
        ${e.ackAt ? `<div class="kv"><span>响应时间</span><b>${ymd(e.ackAt)} ${hhmm(e.ackAt)}</b></div>` : ''}
      </div>
      <div class="vg-alarm"><span class="vg-icon vg-icon-urgent">${ICON.rescue}</span><span><strong>急危重症请直接拨打 120</strong><small>不能等待线上审批</small></span><a class="mini-btn" href="tel:120">拨打 120</a></div>
      ${operator && contactPhone ? `<a class="btn btn-ghost btn-block" href="tel:${esc(contactPhone)}">联系老人</a>` : ''}
      ${(operator || S.role==='doctor') && e.responseState === 'waiting' ? '<button type="button" class="btn btn-primary btn-block" data-act="emergency-ack">确认响应</button>' : ''}
      ${operator && e.status !== 'closed' && e.ackAt ? `<form class="vg-panel care-form" data-care-form="emergency-coordinate">
        <label>协作对象<select name="recipientId"><option value="">仅登记处理记录</option>${(recipients || []).map(r => `<option value="${esc(r.id)}">${esc(r.name)} · ${esc(ROLES[r.role]?.name || r.role)}</option>`).join('')}</select></label>
        <label>协调或处理内容<textarea name="note" maxlength="500" rows="2" required></textarea></label>
        <button type="submit" class="btn btn-ghost btn-block">保存协调记录</button>
      </form>
      <form class="vg-panel care-form" data-care-form="emergency-close">
        <label>回访情况<textarea name="note" maxlength="500" rows="2" placeholder="记录联系结果和后续安排" required></textarea></label>
        <button type="submit" class="btn btn-ghost btn-block">回访结案</button>
      </form>` : ''}
      ${timeline.length ? `<section><header class="vg-heading"><h3>响应记录</h3></header>
        <div class="vg-panel">${timeline.map(entry => `<div class="vg-row" style="grid-template-columns:minmax(0,1fr)">
          <span><b>${esc(emergencyActions[entry.action] || entry.action)}</b>
          <small>${esc(entry.actor || '系统')} · ${ymd(entry.at)} ${hhmm(entry.at)}</small>
          ${entry.note ? `<small>${esc(entry.note)}</small>` : ''}</span></div>`).join('')}</div></section>` : ''}
      <button type="button" class="mini-btn" data-act="village-refresh">刷新响应进度</button>
    </div>`;
  });
  MOUNT.emergencyDetail = () => loadCareView('emergencyView', ({ id }) => API.emergencyDetail(id));

  const MSG_META = {
    family_link_request: { title:'家属关系待确认', to:'familyLinks', key:'id' },
    family_link_decided: { title:'家属关系确认结果', to:'familyLinks', key:'id' },
    emergency_notify: { title: '紧急求助通知', to: 'emergencyDetail', key: 'id' },
    emergency_coordination: { title: '紧急协作', to: 'emergencyDetail', key: 'id' },
    order_need_materials: { title: '请补充办事材料', to: 'orderDetail', key: 'no' },
    order_accepted: { title: '村委已受理申请', to: 'orderDetail', key: 'no' },
    order_done: { title: '办理结果已更新', to: 'orderDetail', key: 'no' },
    order_handoff: { title: '工单已转交，等待签收', to: 'orderDetail', key: 'no' },
    consult_confirmed: { title: '村医已确认预约', to: 'consultDetail', key: 'no' },
    consult_requested: { title: '新问诊预约', to: 'consultDetail', key: 'no' },
    consult_completed: { title: '接诊记录已更新', to: 'consultDetail', key: 'no' },
    consult_cancelled: { title: '问诊预约已取消', to: 'consultDetail', key: 'no' },
    consult_rescheduled: { title: '问诊已改约，待确认', to: 'consultDetail', key: 'no' },
    followup_created: { title: '村医安排了随访', to:'followupDetail', key:'id' },
    followup_done: { title: '村医已记录随访结果', to:'followupDetail', key:'id' },
    auth_request: { title: '家属授权申请', to: 'authRequests' },
    auth_granted: { title: '授权已生效', to: 'familyHome' },
    auth_approved: { title: '授权已生效', to: 'familyHome' },
    auth_rejected: { title: '授权申请未通过', to: 'familyMe' },
    auth_revoked: { title: '授权已变更', to: 'familyMe' },
    care_task: { title:'村医交接了护理任务', to:'careTask', key:'id' },
    care_scheduled: { title:'护理服务已安排', to:'careTask', key:'id' },
    care_done: { title:'护理记录已更新', to:'careTask', key:'id' },
    care_exception: { title:'护理异常待村医处理', to:'careTask', key:'id' },
    care_reviewed: { title:'村医已登记处置意见', to:'careTask', key:'id' },
    care_checkin: { title:'收到一条报平安记录', to:'checkinRecord', key:'id' },
    policy_outreach: { title:'收到村级政策通知', to:'policyNotice', key:'id' },
  };
  PAGES.workMessages = () => careState(S.workMessages, ({ items }) => `<div class="vg-dashboard">
    <section class="vg-identity"><div><h2>消息与通知</h2><p>办事、健康、家庭与紧急通知</p></div><span class="vg-icon">${ICON.rescue}</span></section>
    <div class="vg-list">${(items || []).map((m) => {
      const meta = MSG_META[m.template] || { title: '系统通知' };
      return `<button type="button" class="vg-order" ${villageAction('messageDetail', { id:m.id })}>
        <span class="vg-order-top"><span>${m.readAt ? '已读' : '未读'}</span><time>${ymd(m.createdAt)} ${hhmm(m.createdAt)}</time></span>
        <span class="vg-order-main"><span class="vg-icon">${ICON.list}</span><span><strong>${esc(meta.title)}</strong><small>${esc(m.ref || '')}</small></span>${ICON.chevron}</span>
      </button>`;
    }).join('') || '<p class="vg-empty">暂时没有新消息。</p>'}</div>
  </div>`);
  MOUNT.workMessages = () => loadCareView('workMessages', API.myNotifications);
  PAGES.messageDetail = () => careState(S.messageDetail, message => {
    const meta = MSG_META[message.template];
    return wbShell(`${careHero('站内通知', meta?.title || '系统通知', ICON.list, ymd(message.createdAt) + ' ' + hhmm(message.createdAt))}
      ${message.ref ? `<p class="care-hint">业务编号 ${esc(message.ref)}</p>` : ''}
      ${meta?.to ? `<button type="button" class="btn btn-primary btn-block" ${villageAction(meta.to, meta.key ? { [meta.key]:message.ref } : {})}>查看相关业务</button>` : ''}`);
  });
  MOUNT.messageDetail = () => loadCareView('messageDetail', async ({ id }) => {
    const message = await API.notificationDetail(id);
    if (!message.readAt) await API.markNotificationRead(id);
    return message;
  });

  const cnDate = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format();
  const consultStates = { pending: '待确认', confirmed: '已确认', completed: '已完成', cancelled: '已取消' };

  PAGES.certHelp = () => {
    const family = S.role === 'family';
    const elderId = route.params.elderId || S.familyElderId || '';
    const grant = (S.familyView?.items || []).find((g) => g.elderId === elderId);
    const actor = API.getV2User();
    if (family) {
      return wbShell(`
        <section class="vg-identity"><div><h2>养老金认证协助</h2><p>为已授权的老人申请村级协助</p></div><span class="vg-icon">${ICON.cert}</span></section>
        <section class="vg-panel">
          <div class="vg-kv">
            <div class="kv"><span>服务对象</span><b>${esc(grant?.elderName || '已选老人')}</b></div>
            <div class="kv"><span>申请人</span><b>${esc(actor?.name || '家属')}${grant?.relation ? '（' + esc(grant.relation) + '）' : ''}</b></div>
            <div class="kv"><span>办理方式</span><b>家属协助</b></div>
          </div>
          <p class="vg-note">服务对象与申请人由当前登录身份和授权关系确定，提交后由后端再次校验。</p>
          <button type="button" class="btn btn-primary btn-block" data-act="elder-service" data-to="catalog" data-category="social" data-elder-id="${esc(elderId)}">继续填写协助申请</button>
          <a class="btn btn-ghost btn-block" href="https://www.12333.gov.cn/rsbggfwwt/api/itemLibrary/category/getBasicInfosKstb?basicInfosId=179f53fd37e0f4ef776d88d4199848d9" target="_blank" rel="noopener">查看官方认证指南</a>
        </section>
      `);
    }
    return `<div class="page">
      <h2 class="page-h2">养老金资格认证</h2>
      <p class="page-p">请在官方渠道查询认证状态和时间。通过微信搜索「12333」或「电子社保卡」，选择待遇资格认证。本人完成身份核验后，可查看官方结果。</p>
      <a class="btn btn-ghost btn-block" href="https://www.12333.gov.cn/rsbggfwwt/api/itemLibrary/category/getBasicInfosKstb?basicInfosId=179f53fd37e0f4ef776d88d4199848d9" target="_blank" rel="noopener">查看人社部办理指南</a>
      <button type="button" class="btn btn-primary btn-block" data-act="go" data-to="catalog" data-category="social">申请村级认证协助</button>
    </div>`;
  };

  const paymentChannels = [
    ['medical', '城乡居民医保', '微信搜索并关注「陕西税务」，进入「缴社保」，选择城乡居民医疗保险。'],
    ['social', '城乡居民养老保险', '打开参保地税务部门的官方微信服务，选择城乡居民养老保险，核对缴费年度和档次。'],
    ['power', '电费', '微信 → 我 → 服务 → 生活缴费 → 电费。选择供电单位，核对户号和账单。', 'https://95598.cn/a/'],
    ['water', '水费', '微信 → 我 → 服务 → 生活缴费 → 水费。选择当地供水单位，核对户号；是否开通以当地供水单位为准。'],
    ['phone', '手机话费', '微信 → 我 → 服务 → 手机充值。核对手机号码和金额。'],
  ];
  PAGES.powerHelp = () => `<div class="page care-page">
    ${careHero('便民服务', '生活缴费', ICON.policy)}
    <div class="care-links">${paymentChannels.map(([key, title, instructions, official]) => `<details class="payment-channel">
      <summary>${esc(title)}</summary><p>${esc(instructions)}</p>
      ${S.paymentLinks?.[key] ? `<a class="mini-btn" href="${esc(S.paymentLinks[key])}" rel="noopener" target="_blank">打开微信服务</a>` : ''}
      ${official ? `<a class="mini-btn" href="${esc(official)}" rel="noopener" target="_blank">网上国网</a>` : ''}
    </details>`).join('')}</div>
    ${careLink('查看医保和社保政策', '', ICON.list, 'policyList')}
    <p class="care-hint">缴费凭证请在实际支付渠道查看。</p>
  </div>`;

  MOUNT.powerHelp = async () => {
    const current = route;
    const links = await fetch('/api/payment-links').then(response => response.ok ? response.json() : {}).catch(() => ({}));
    if (route !== current) return;
    S.paymentLinks = links;
    for (const details of $$('.payment-channel')) if (details.open) return;
    refreshPageContent();
  };

  PAGES.weather = () => {
    const view = S.weather;
    return `<div class="page"><h2 class="page-h2">延安城区参考预报</h2>
      ${!view ? '<p>正在读取预报…</p>' : view.error ? `<p role="status">${esc(view.error)}</p><button class="btn btn-ghost btn-block" data-act="retry-weather">重试</button>` :
         `<div class="card pad">${view.time.map((day, i) => `<div class="kv"><span>${esc(day)}</span><b>${esc(view.temperature_2m_min[i])}～${esc(view.temperature_2m_max[i])} °C${Number.isFinite(view.precipitation_probability_max?.[i]) ? ' · 降水概率 ' + view.precipitation_probability_max[i] + '%' : ''}</b></div>`).join('')}</div>
         <p class="page-p">每日打开更新。数据来源 <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>。</p>`}
    </div>`;
  };
  let dailyForecast = null;
  let pendingForecast = null;
  async function readDailyForecast() {
    const today = cnDate();
    if (dailyForecast?.time[0] === today) return dailyForecast;
    if (pendingForecast) return pendingForecast;
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=36.585&longitude=109.490&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FShanghai&forecast_days=3';
    pendingForecast = fetch(url, { signal: AbortSignal.timeout(6000) }).then(async (res) => {
      const { daily } = await res.json();
      if (!res.ok || !Array.isArray(daily?.time) || !daily.time.length ||
          !daily.time.every((_, i) => Number.isFinite(daily.temperature_2m_min?.[i]) && Number.isFinite(daily.temperature_2m_max?.[i]))) {
        throw new Error('invalid forecast');
      }
      dailyForecast = daily;
      return daily;
    }).catch(() => { throw new Error('暂时无法获取天气预报，请稍后重试。'); })
      .finally(() => { pendingForecast = null; });
    return pendingForecast;
  }
  MOUNT.weather = () => loadCareView('weather', readDailyForecast);

  function careState(view, onReady) {
    if (!view) return '<div class="page"><p role="status">正在读取…</p></div>';
    if (!view.error) return `<div class="page">${onReady(view)}</div>`;
    const authorization = view.denied && S.role==='family' && route.name!=='authRequests';
    return `<div class="page"><section class="card pad">
      <p role="status">${esc(view.error)}</p>
      ${authorization ? `<p>如需查看，请先联系老人确认授权范围。</p>
        <button type="button" class="btn btn-ghost btn-block" data-act="go" data-to="authRequests">查看授权申请</button>` : ''}
      <button type="button" class="btn btn-primary btn-block" data-act="village-refresh">重新读取</button>
    </section></div>`;
  }

  async function loadCareView(key, read) {
    const current = route;
    S[key] = null;
    refreshPageContent();
    try {
      const value = await read(current.params);
      if (route !== current) return;
      S[key] = value;
    } catch (e) {
      if (route !== current) return;
      const status = e.status || e.code;
      S[key] = { error: status >= 500 ? '服务暂时无法读取，请稍后重试。' : e.message || '无法读取，请稍后重试。', denied:status===403 };
    }
    refreshPageContent();
  }

  PAGES.consult = () => careState(S.consultView, ({ doctors, slots, topics }) => {
    const open = slots?.filter(s => s.status === 'open' && s.remaining > 0) || [];
    return `<header class="care-hero"><div><p>远程问诊 · ${slots ? '第 2 步' : '第 1 步'}</p><h2>预约村医</h2></div>${ICON.clinic}</header>
      <div class="care-toolbar">
        <span>${slots ? esc(route.params.date) : '选择村医和日期'}</span>
        <button type="button" class="mini-btn" data-act="go" data-to="consultList">预约记录</button>
      </div>
      ${slots ? (open.length ? `<form class="care-form card" data-care-form="consult-create">
        <label>接诊时段<select name="slotId" required><option value="">选择可预约时段</option>${open.map(s => `<option value="${esc(s.id)}">${esc(s.startTime)}–${esc(s.endTime)}</option>`).join('')}</select></label>
        <div><p class="care-label">常用问题</p><div class="care-options">${topics.map(topic => `<button type="button" class="filter" aria-pressed="false" data-act="consult-topic" data-topic="${esc(topic)}">${esc(topic)}</button>`).join('')}</div></div>
        <input type="hidden" name="topic">
        <label>需要咨询的问题<textarea name="symptom" rows="4" minlength="2" maxlength="1000" placeholder="选一个常用问题，或说说想问的事" required></textarea></label>
        <div class="care-options"><button type="button" class="filter" data-act="consult-speech">${ICON.mic || ''} 语音输入</button><label class="filter care-file">导入照片<input type="file" name="photo" accept="image/jpeg,image/png" aria-label="导入照片"></label></div>
        <p class="care-hint" data-photo-note>可添加一张 JPG 或 PNG，上传前会自动缩小。</p>
        <p class="care-hint" data-speech-note role="status"></p>
        <label>联系电话（选填）<input type="tel" name="phone" autocomplete="tel-national" inputmode="tel" pattern="1[3-9][0-9]{9}" placeholder="填写村医可以联系到的手机号"></label>
        <button type="submit" class="btn btn-primary btn-block">提交预约</button>
      </form>` : '<p class="card pad">该日期暂无可预约时段，请换一天查看。</p>')
        : `<form class="care-form card" data-care-form="consult-slots">
          <label>村医<select name="doctorId" required><option value="">选择村医</option>${doctors.map(doctor => `<option value="${esc(doctor.id)}">${esc(doctor.name)}</option>`).join('')}</select></label>
          <label>预约日期<input name="date" type="date" min="${cnDate()}" value="${cnDate()}" required></label>
          <button type="submit" class="btn btn-primary btn-block">查看可约时段</button>
        </form><div class="care-links">${doctors.map(doctor=>`<button type="button" class="care-link" ${villageAction('doctorProfile',{id:doctor.id,elderId:route.params.elderId || ''})}>
          <span class="care-link-icon">${ICON.clinic}</span><span><b>${esc(doctor.name)}</b><small>${esc(doctor.org)}</small></span>${ICON.chevron}</button>`).join('')}</div>`}
      ${slots ? '<button type="button" class="mini-btn" data-act="consult-change">更换村医或日期</button>' : ''}`;
  });

  MOUNT.consult = () => loadCareView('consultView', async (params) => {
    if (!API.getV2Token()) throw new Error('请先连接办理账号');
    if (S.role === 'family') {
      const { items } = await API.authorizations();
      const grant = items.find((x) => x.elderId === params.elderId);
      const scoped = grant?.scopes.filter(s => s.startsWith('ITEM:')) || [];
      if (!grant?.scopes.includes('CONSULT_ASSIST') || (scoped.length && !scoped.includes('ITEM:TEL_CONSULT'))) {
        go('authNeed', { elderId: params.elderId, scope: 'CONSULT_ASSIST' });
        throw new Error('需要老人授权问诊预约协助');
      }
    }
    if (S.role === 'village' && !params.elderId) throw new Error('请从村民档案选择预约对象');
    if (!params.doctorId || !params.date) return { doctors: (await API.consultDoctors(params.elderId)).items };
    const [slots, topics] = await Promise.all([API.consultSlots(params.doctorId, params.date), API.consultTopics()]);
    return { slots: slots.items, topics: topics.items };
  });

  function consultQueue(mode) {
    const titles = { active: '问诊待办', pending: '待确认预约', history: '问诊历史', all: '问诊预约' };
    return careState(S.consultList, ({ items }) => {
      const visible = items.filter(a => {
        if (mode === 'active') return ['pending', 'confirmed'].includes(a.status);
        if (mode === 'pending') return a.status === 'pending';
        if (mode === 'history') return ['completed', 'cancelled'].includes(a.status);
        return true;
      });
      const workbench = ['doctor', 'village', 'family', 'nurse'].includes(S.role);
      const rows = visible.map(a => {
        const state = S.role === 'doctor' && a.status === 'confirmed' ? '待接诊' : (consultStates[a.status] || a.status);
        if (!workbench) {
          return `<button type="button" class="rc" data-act="consult-detail" data-no="${esc(a.appointmentNo)}">
            <span class="rc-t"><b>${esc(a.elderName || a.appointmentNo)}</b><span>${esc(a.date || ymd(a.createdAt))} · ${esc(a.doctorName || '村医')}</span></span>
            <span class="rc-s ${a.status === 'completed' ? 'ok' : 'run'}">${esc(state)}</span></button>`;
        }
        return `<button type="button" class="vg-order" data-act="consult-detail" data-no="${esc(a.appointmentNo)}">
          <span class="vg-order-top"><span>${esc(a.appointmentNo)}</span><span class="vg-state ${a.status === 'completed' ? 'vg-ok' : ''}">${esc(state)}</span></span>
          <span class="vg-order-main"><span class="vg-icon">${ICON.clinic}</span><span><strong>${esc(a.elderName || '预约')}</strong><small>${esc(a.date || ymd(a.createdAt))} · ${esc(a.doctorName || '村医')}</small></span>${ICON.chevron}</span>
        </button>`;
      }).join('');
      if (!workbench) {
        return `${careHero('远程问诊', titles[mode] || titles.all, ICON.clinic)}
          <div class="recent">${rows || '<p class="pad">这一栏暂无预约。</p>'}</div>`;
      }
      return wbShell(`
        <section class="vg-identity"><div><h2>${esc(titles[mode] || titles.all)}</h2><p>远程问诊 · 数据来自预约接口</p></div><span class="vg-icon">${ICON.clinic}</span></section>
        <nav class="vg-filters" aria-label="预约筛选">
          <button type="button" aria-pressed="${mode === 'active' || mode === 'all'}" data-act="${S.role === 'doctor' ? 'tab' : 'go'}" data-tab="staffTasks" data-to="consultList">待办</button>
          <button type="button" aria-pressed="${mode === 'history'}" data-act="consult-history" data-to="consultList">历史</button>
          <button type="button" aria-pressed="${mode === 'all'}" data-act="go" data-to="consultList">全部</button>
        </nav>
        <div class="vg-list">${rows || '<p class="vg-empty">这一栏暂无预约。</p>'}</div>
        ${S.role === 'village' && mode === 'pending' ? `<div class="vg-panel vg-rows">${careLink('全部本村预约', '', ICON.list, 'consultList')}</div>` : ''}
      `);
    });
  }
  PAGES.consultList = () => consultQueue(route.params.view || 'all');
  MOUNT.consultList = () => loadCareView('consultList', () => API.consultList());

  const nursingStates = {offered:'待接收',accepted:'待开始',in_service:'服务中',exception:'待村医处置',completed:'已完成'};
  const nursingLogLabels = {assigned:'村医分派',accept:'护理员接收',start:'开始服务',report:'登记异常',resolve:'村医处置',complete:'完成服务'};

  function nursingPlanForm(nurses) {
    const options = nurses.filter(n => n.responsible).map(n => [n.id,n.name]);
    if (!options.length) return '<p class="vg-empty">请联系村委配置责任护理员，再安排护理任务。</p>';
    return `<form class="care-form card" data-care-form="nursing-plan">
      <h3>交接护理计划</h3>
      <label>责任护理员<select name="nurseId" required>${villageOptions(options)}</select></label>
      <label>服务日期<input name="dates" type="date" min="${cnDate()}" required></label>
      <label>另一个服务日（选填）<input name="dates" type="date" min="${cnDate()}"></label>
      <label>护理建议<textarea name="suggestion" rows="2" maxlength="1000" required></textarea></label>
      <label>执行清单（每行一项）<textarea name="checklist" rows="3" maxlength="1200" required></textarea></label>
      <button type="submit" class="btn btn-primary btn-block">分派护理任务</button>
    </form>`;
  }

  PAGES.careTasks = () => careState(S.careTasks, ({items,elderId,view,needsAuth}) => {
    const options = [['open','未完成'],['today','今日安排'],['history','已完成']];
    const visible = items.filter(t => view==='today' ? t.dueDate===cnDate() : (t.state==='completed')===(view==='history'));
    return wbShell(`
      ${careHero('护理服务','护理任务',ICON.list)}
      ${needsAuth ? careLink('申请查看关怀记录','需要老人授权',ICON.family,'authRequests') : `
        <nav class="vg-filters" aria-label="任务范围">${options.map(([key,label]) => `<button type="button" aria-pressed="${key===view}" ${villageAction('careTasks',{elderId,view:key},true)}>${label}</button>`).join('')}</nav>
        <div class="care-links">${visible.map(t => `<button class="care-link" type="button" ${villageAction('careTask',{id:t.id,elderId:t.elderId})}>
          <span class="care-link-icon">${ICON.list}</span>
          <span><b>${esc(t.elderName)} · ${esc(nursingStates[t.state])}</b><small>${esc(t.dueDate)} · 护理员 ${esc(t.nurseName)}</small></span>${ICON.chevron}
        </button>`).join('') || '<p class="vg-empty">当前暂无护理任务。</p>'}</div>`}
    `);
  });
  MOUNT.careTasks = () => loadCareView('careTasks', async ({elderId,view='open'}) => {
    const focus = elderId || (S.role==='family' ? S.familyElderId : '');
    if (S.role==='family' && !focus) return {items:[],view,needsAuth:true};
    try { return {...await API.careTasks(focus),elderId:focus,view}; }
    catch (error) {
      if (S.role==='family' && (error.status===403 || error.code===403)) return {items:[],view,needsAuth:true};
      throw error;
    }
  });

  function nursingTransitionForm(action,label,noteLabel,steps=[]) {
    return `<form class="care-form card" data-care-form="nursing-transition">
      <input type="hidden" name="action" value="${action}">
      ${steps.length ? `<fieldset><legend>确认已执行</legend>${steps.map((step,index)=>`<label><span><input type="checkbox" name="checked" value="${index}" required> ${esc(step)}</span></label>`).join('')}</fieldset>` : ''}
      ${noteLabel ? `<label>${noteLabel}<textarea name="note" maxlength="1000" rows="2" required></textarea></label>` : ''}
      <button class="btn ${action==='report'?'btn-ghost':'btn-primary'} btn-block" type="submit">${label}</button>
    </form>`;
  }

  PAGES.careTask = () => careState(S.careTask, (task) => wbShell(`
    ${careHero('护理任务',task.elderName,ICON.list,nursingStates[task.state] + ' · ' + task.dueDate)}
    <div class="vg-kv">
      <div class="kv"><span>任务编号</span><b>${esc(task.id)}</b></div>
      <div class="kv"><span>责任护理员</span><b>${esc(task.nurseName)}</b></div>
      <div class="kv"><span>交接村医</span><b>${esc(task.doctorName)}</b></div>
    </div>
    ${task.suggestion ? `<section class="vg-panel pad"><h3>护理建议与执行清单</h3><p>${esc(task.suggestion)}</p><ul>
      ${task.checklist.map((step,index)=>`<li>${esc(step)}${task.checked.includes(index)?'（已执行）':''}</li>`).join('')}
      </ul>${task.outcome?`<h3>服务记录</h3><p>${esc(task.outcome)}</p>`:''}</section>` : ''}
    ${S.role==='nurse' && task.state==='offered' ? nursingTransitionForm('accept','接收任务') : ''}
    ${S.role==='nurse' && task.state==='accepted' ? nursingTransitionForm('start','开始服务') : ''}
    ${S.role==='nurse' && task.state==='in_service' ? nursingTransitionForm('complete','登记完成','实际服务记录',task.checklist) + nursingTransitionForm('report','上报异常','异常情况') : ''}
    ${S.role==='doctor' && task.state==='exception' ? nursingTransitionForm('resolve','回交护理员','处置意见与后续安排') : ''}
    <section class="vg-panel pad"><h3>操作记录</h3><ul>
      ${task.events.map(e=>`<li><b>${esc(nursingLogLabels[e.action])}</b> · ${esc(e.actor)} · ${ymd(e.at)} ${hhmm(e.at)}${e.note?`<p>${esc(e.note)}</p>`:''}</li>`).join('')}
    </ul></section>
  `));
  MOUNT.careTask = () => loadCareView('careTask', ({id})=>API.careTask(id));

  PAGES.consultDetail = () => careState(S.consultDetail, ({ a, nurses }) => {
    const body = `
      <section class="vg-profile-card">
        <p>${esc(a.appointmentNo)} · ${esc(consultStates[a.status])}</p>
        <h2>${esc(a.doctorName || '村医')}</h2>
        <p>${esc(a.date)} ${esc(a.startTime)}–${esc(a.endTime)}</p>
      </section>
      <div class="vg-kv">
        ${a.elderName ? `<div class="kv"><span>申请人</span><b>${esc(a.elderName)}</b></div>` : ''}
        ${a.symptom ? `<div class="kv"><span>咨询问题</span><b>${esc(a.symptom)}</b></div>` : ''}
        ${a.phone ? `<div class="kv"><span>联系电话</span><b><a href="tel:${esc(a.phone)}">${esc(a.phone)}</a></b></div>` : ''}
      </div>
      ${a.photo ? `<figure class="care-photo"><img src="${esc(a.photo)}" alt="预约人上传的咨询照片"><figcaption>咨询照片</figcaption></figure>` : ''}
      ${a.followup?.note ? `<div class="vg-panel" style="padding:12px"><h3>村医接诊反馈</h3><p>${esc(a.followup.note)}</p></div>` : ''}
      ${['doctor','village'].includes(S.role) && a.status === 'pending' ? '<button class="btn btn-primary btn-block" data-act="confirm-consult">确认预约</button>' : ''}
      ${S.role === 'village' && ['pending','confirmed'].includes(a.status) ? `<div class="vg-filters">
        <button type="button" class="mini-btn" ${villageAction('consultReschedule', { no: a.appointmentNo })}>协调改约</button>
      </div>` : ''}
      ${a.canCancel && ['pending','confirmed'].includes(a.status) ? '<button type="button" class="mini-btn" data-act="village-cancel-consult">取消预约</button>' : ''}
      ${S.role === 'doctor' && a.status === 'confirmed' ? `<form class="vg-panel care-form" data-care-form="consult-complete">
        <label>接诊反馈<textarea name="note" maxlength="1000" rows="3" required></textarea></label>
        <fieldset><legend>需要护理员提醒时填写</legend>
          <label>已有处方编号<input name="prescriptionRef" maxlength="100"></label>
          <label>提醒截止日期<input name="prescriptionUntil" type="date" min="${cnDate()}"></label>
          <label>处方医嘱原文<textarea name="instructions" rows="2" maxlength="1000"></textarea></label>
          <label>交接护理员<select name="nurseId"><option value="">不安排</option>${nurses.map(n => `<option value="${esc(n.id)}">${esc(n.name)}</option>`).join('')}</select></label>
        </fieldset><button type="submit" class="btn btn-primary btn-block">保存接诊反馈</button>
      </form>` : ''}
      ${S.role === 'doctor' && a.status === 'completed' ? `<form class="care-form card" data-care-form="health-followup-plan">
        <label>随访日期<input type="date" name="dueDate" min="${cnDate()}" required></label>
        <label>随访安排<textarea name="purpose" maxlength="500" rows="2" required></textarea></label>
        <button type="submit" class="btn btn-ghost btn-block">登记健康随访</button>
      </form>` : ''}
      ${S.role === 'doctor' && a.status === 'completed' ? nursingPlanForm(nurses) : ''}
      ${(a.timeline || []).length ? `<div class="vg-kv">${(a.timeline || []).map(e => `<div class="kv"><span>${ymd(e.at)} ${hhmm(e.at)}</span><b>${esc(e.note || consultStates[e.to])}</b></div>`).join('')}</div>` : ''}
    `;
    return ['doctor', 'village', 'family', 'nurse'].includes(S.role) ? wbShell(body) : body;
  });
  MOUNT.consultDetail = () => loadCareView('consultDetail', async ({ no }) => {
    const a = await API.consultDetail(no);
    const nurses = S.role === 'doctor' && ['confirmed','completed'].includes(a.status) ? (await API.consultNurses(no)).items : [];
    return { a, nurses };
  });

  PAGES.consultReschedule = () => careState(S.consultReschedule, ({ date, slots }) => wbShell(`
    <form class="vg-panel care-form" data-care-form="consult-reschedule-date">
      <label>查询新日期<input type="date" name="date" min="${cnDate()}" value="${esc(date)}" required></label>
      <button type="submit" class="btn btn-ghost btn-block">查看可约时段</button>
    </form>
    ${slots.length ? `<form class="vg-panel care-form" data-care-form="consult-reschedule">
      <label>新时段<select name="slotId" required><option value="">请选择</option>
        ${villageOptions(slots.map(slot => [slot.id, slot.startTime + '–' + slot.endTime]))}</select></label>
      <label>改约原因<input name="note" maxlength="300" required></label>
      <button type="submit" class="btn btn-primary btn-block">提交改约，等待确认</button>
    </form>` : '<p class="vg-empty">这一天暂无其他可预约时段。</p>'}
  `));
  MOUNT.consultReschedule = () => loadCareView('consultReschedule', async ({ no, date = cnDate() }) => {
    const appointment = await API.consultDetail(no);
    if (!['pending','confirmed'].includes(appointment.status)) throw new Error('该预约已结束');
    const { items } = await API.consultSlots(appointment.doctorId, date);
    return { date, slots: items.filter(slot => slot.id !== appointment.slotId && slot.status === 'open' &&
      slot.remaining > 0 && Date.parse(date + 'T' + slot.endTime + ':00+08:00') > Date.now()) };
  });

  PAGES.doctorProfile = () => careState(S.doctorProfile, doctor => wbShell(`
    ${careHero('村级医疗服务', doctor.name, ICON.clinic, doctor.org)}
    <form class="care-form card" data-care-form="consult-slots">
      <input type="hidden" name="doctorId" value="${esc(doctor.id)}">
      <label>预约日期<input type="date" name="date" min="${cnDate()}" value="${cnDate()}" required></label>
      <button type="submit" class="btn btn-primary btn-block">查看这位村医的时段</button>
    </form>
  `));
  MOUNT.doctorProfile = () => loadCareView('doctorProfile', ({id,elderId}) => API.doctorProfile(id,elderId));

  PAGES.doctorSlots = () => careState(S.doctorSlots, ({ date,slots }) => wbShell(`
    <form class="care-form card" data-care-form="doctor-slot-date">
      <label>查看日期<input type="date" name="date" min="${cnDate()}" value="${esc(date)}" required></label>
      <button type="submit" class="btn btn-ghost btn-block">查看名额</button>
    </form>
    <div class="card pad">${slots.map(s=>`<div class="kv"><span>${esc(s.startTime)}–${esc(s.endTime)}</span><b>已约 ${s.booked} / ${s.capacity}</b></div>`).join('') || '<p>该日期暂无接诊时段。</p>'}</div>
    <form class="care-form card" data-care-form="doctor-slot-publish">
      <input type="hidden" name="date" value="${esc(date)}">
      <label>接诊时段<select name="period"><option value="am">上午 08:00–12:00</option><option value="pm">下午 14:00–17:00</option></select></label>
      <label>预约名额<input type="number" name="capacity" min="1" max="30" step="1" required></label>
      <button type="submit" class="btn btn-primary btn-block">保存接诊时段</button>
    </form>
  `));
  MOUNT.doctorSlots = () => loadCareView('doctorSlots', async ({date=cnDate()}) => {
    const {items} = await API.consultSlots(API.getV2User().id,date);
    return {date,slots:items};
  });

  PAGES.followupList = () => careState(S.followupList,({items})=>wbShell(`
    <div class="care-links">${items.map(item=>`<button type="button" class="care-link" ${villageAction('followupDetail',{id:item.id})}>
      <span class="care-link-icon">${ICON.clinic}</span><span><b>${esc(item.elderName)}</b><small>${esc(item.dueDate)} · ${item.state==='completed'?'已记录':'待随访'}</small></span>${ICON.chevron}</button>`).join('') || '<p class="pad">暂无健康随访。</p>'}</div>
  `));
  MOUNT.followupList = () => loadCareView('followupList', ({elderId})=>API.healthFollowups(elderId||S.familyElderId));
  PAGES.followupDetail = () => careState(S.followupDetail, record => wbShell(`
    ${careHero(record.state==='completed'?'随访已记录':'待随访', record.elderName, ICON.clinic, record.dueDate+' · '+record.doctorName)}
    <section class="card pad"><h3>随访安排</h3><p>${esc(record.purpose)}</p></section>
    ${record.outcome ? `<section class="card pad"><h3>实际随访结果</h3><p>${esc(record.outcome)}</p></section>` : ''}
    ${S.role==='doctor' && record.state==='pending' ? `<form class="care-form card" data-care-form="health-followup-complete">
      <label>实际随访情况<textarea name="outcome" maxlength="1000" rows="4" required></textarea></label>
      <button type="submit" class="btn btn-primary btn-block">保存实际随访</button>
    </form>` : ''}
  `));
  MOUNT.followupDetail = () => loadCareView('followupDetail',({id})=>API.healthFollowup(id));

  PAGES.medication = () => careState(S.medicationView, ({ items }) => {
    const nurse = S.role === 'nurse';
    const history = route.params.view === 'history';
    let list = items;
    if (nurse) list = items.filter(m => (m.reminded_day === cnDate()) === history);
    const title = nurse ? (history ? '今日已提醒' : '今日用药待办') : '用药提醒';
    const cards = list.map(m => `<article class="vg-order">
      <span class="vg-order-top"><span>处方 ${esc(m.prescription_ref)}</span><span class="vg-state ${m.reminded_day === cnDate() ? 'vg-ok' : ''}">${m.reminded_day === cnDate() ? '今日已提醒' : (m.reminder_time ? '待提醒' : '待排时')}</span></span>
      <span class="vg-order-main"><span class="vg-icon">${ICON.clinic}</span><span><strong>${esc(nurse ? m.elder_name : m.doctor_name)}</strong><small>${esc(m.instructions)}</small></span></span>
      <span class="vg-order-foot"><span>${m.reminder_time ? '每日 ' + esc(m.reminder_time) : '等待护理员安排'}</span><span>截止 ${esc(m.prescription_until)}</span></span>
      ${nurse && !history ? `<form class="care-form" style="padding:8px 0 0;border-top:1px solid #e7eee8;margin-top:8px" data-care-form="medication-time" data-no="${esc(m.appointment_no)}">
        <label>每日提醒时间<input name="time" type="time" value="${esc(m.reminder_time)}" required></label>
        <button type="submit" class="btn btn-ghost btn-block">保存时间</button></form>
        ${m.reminder_time && m.reminded_day !== cnDate() ? `<button class="btn btn-primary btn-block" data-act="medication-done" data-no="${esc(m.appointment_no)}">登记今日已提醒</button>` : ''}` : ''}
    </article>`).join('') || '<p class="vg-empty">这一栏暂无处方提醒。</p>';
    return wbShell(`
      <section class="vg-identity"><div><h2>${esc(title)}</h2><p>来自村医登记的处方医嘱，护理员登记提醒结果</p></div><span class="vg-icon">${ICON.list}</span></section>
      ${nurse ? `<nav class="vg-filters">
        <button type="button" aria-pressed="${!history}" data-act="go" data-to="medication">待提醒</button>
        <button type="button" aria-pressed="${history}" data-act="nurse-history" data-to="medication">已提醒</button>
      </nav>` : ''}
      <div class="vg-list">${cards}</div>
    `);
  });
  MOUNT.medication = () => loadCareView('medicationView', ({ elderId }) => API.medicationReminders(elderId));

  PAGES.avatarEdit = () => careState(S.avatarView, ({ avatar }) => `<h2 class="page-h2">更换本人头像</h2>
    <div class="id-avatar">${avatar ? `<img src="${esc(avatar)}" alt="当前头像">` : AVATAR_SVG}</div>
    <form class="card pad" data-care-form="avatar"><label class="field">照片（PNG 或 JPEG，250KB 以内）<input type="file" name="file" accept="image/png,image/jpeg" required></label>
      <button type="submit" class="btn btn-primary btn-block">保存头像</button>
    </form>`);
  MOUNT.avatarEdit = () => loadCareView('avatarView', () => API.elderAvatar());

  // ---------------- 联系与帮助（公开号码 + 待核实） ----------------
  PAGES.contact = () => {
    const loc = (CFG.contacts && CFG.contacts.local) || D.contacts.local;
    const row = (c) => c.tel
      ? `<a class="cc-row" href="tel:${esc(c.tel)}">
           <span class="cc-k">${esc(c.k)}</span>
           <span class="cc-n">${esc(c.n)}</span>
           <span class="cc-tel">${esc(c.tel)}</span>
           <span class="cc-call">拨打</span>
         </a>`
      : `<div class="cc-row pending">
           <span class="cc-k">${esc(c.k)}</span>
           <span class="cc-n">${esc(c.n)}</span>
           <span class="cc-tel">待核实</span>
         </div>`;
    return `<div class="page">
      <div class="sec pad-top"><h2 class="page-h2">联系与帮助</h2><p class="page-p">急事打 120，政策问 12345，村里的事找村委</p></div>

      <div class="sec">
        <div class="sec-head"><h3>紧急号码</h3><span class="sec-tip">全国通用</span></div>
        <div class="card pad">${D.contacts.emergency.map(row).join('')}</div>
      </div>

      <div class="sec">
        <div class="sec-head"><h3>政务热线</h3><span class="sec-tip">免长途</span></div>
        <div class="card pad">${D.contacts.hotline.map(row).join('')}</div>
      </div>

      <div class="sec">
        <div class="sec-head"><h3>村里的人</h3><span class="sec-tip">电话待村委核实</span></div>
        <div class="card pad">${loc.map(row).join('')}</div>
        <div class="tips">这三行是占位：真实号码请由村委在「后台配置 → 联系方式」里填，填完这里就能直接拨。</div>
      </div>

      <div class="sec">
        <button class="btn btn-primary btn-block" data-act="speak-page">朗读这一页</button>
      </div>
    </div>`;
  };

  // ---------------- 档案 / 家人 / 帮助 / 设置 ----------------
  PAGES.profile = () => {
    const e = S.elder;
    return `<div class="page">
      <div class="sec pad-top"><h2 class="page-h2">一户一档</h2><p class="page-p">${esc(V.name)} · 档案号 ${e.id}</p></div>
      <div class="card pad">
        <div class="kv"><span>姓名</span><b>${esc(e.name)}（${e.gender}，${e.age} 岁）</b></div>
        <div class="kv"><span>身份证</span><b class="mono">${esc(e.maskedId)}</b></div>
        <div class="kv"><span>住址</span><b>${esc(e.address)} ${esc(e.house)}</b></div>
        <div class="kv"><span>居住情况</span><b>${esc(e.living)}</b></div>
        <div class="kv"><span>文化程度</span><b>${esc(e.literate)}</b></div>
        <div class="kv"><span>方言</span><b>${esc(e.dialect)}</b></div>
        <div class="kv"><span>入户设备</span><b>${esc(e.device)}</b></div>
        <div class="kv"><span>安装时间</span><b class="mono">${esc(e.installedAt)}</b></div>
        <div class="kv"><span>认证状态</span><b>${certText(e)}（到期 ${esc(e.nextCertAt)}）</b></div>
        <div class="kv"><span>紧急联系人</span><b>${esc(e.child.name)} ${esc(e.child.phone)}</b></div>
        ${e.note ? `<div class="kv"><span>备注</span><b style="color:#a35a00">${esc(e.note)}</b></div>` : ''}
      </div>
      <div class="tips">档案由村委入户登记，身份证号已脱敏展示；如需修改请联系村委。</div>
    </div>`;
  };

  PAGES.family = () => {
    const e = S.elder;
    return `<div class="page">
      <div class="sec pad-top"><h2 class="page-h2">我的家人</h2><p class="page-p">说一句“给女子打个电话”就能视频接通</p></div>
      <div class="card list">
        ${(S.familyList && S.familyList.length ? S.familyList : [{ name: e.child.name, relation: '女儿', phone: e.child.phone, type: 'family' }]).map((c) => `
          <div class="list-row" data-act="call" data-type="family">
            <span class="lr-ico" style="color:#ef6c00;background:#ef6c0012">${ICON.family}</span>
            <span class="lr-main"><b>${esc(c.name)} <em>${esc(c.relation || '亲属')}</em></b><i>${esc(c.phoneMask || c.phone || '')}</i></span>
            <span class="lr-right"><button class="mini-btn">视频</button></span>
          </div>`).join('')}
      </div>
      <div class="tips">这里只显示您已绑定的家属；村委、村医请在「服务」里按事项联系。</div>
      <div class="sec">
        <button class="btn btn-ghost btn-block" data-act="go" data-to="contact">联系村委 / 村医</button>
        <button type="button" class="btn btn-ghost btn-block" data-act="go" data-to="familyPermissions">管理家属授权</button>
        <button type="button" class="btn btn-ghost btn-block" data-act="go" data-to="familyLinks">邀请家属并确认关系</button>
        <button type="button" class="btn btn-ghost btn-block" data-act="go" data-to="familyCare">今日关怀</button>
      </div>
    </div>`;
  };

  PAGES.familyPermissions = () => {
    const view = S.permissionsView || {};
    const labels = view.labels || {};
    return `<div class="page">
      <div class="sec pad-top"><h2 class="page-h2">家属办理授权</h2><p class="page-p">选择已核验关系的家属，设置代办范围和有效期。</p></div>
      ${view.loading ? '<div class="loading-card">读取授权记录…</div>' : ''}
      ${view.error ? `<div class="card pad">${esc(view.error)}</div>` : ''}
      ${(view.items || []).map(grant => `<form class="card pad grant-form" data-grant-id="${esc(grant.id)}">
        <h3>${esc(grant.familyName)} · ${esc(grant.relation)}</h3>
        <p class="page-p">${grant.status === 'active' ? '有效至 ' + ymd(grant.validTo) : '当前未授权'}</p>
        <fieldset><legend>操作和事项范围</legend>
          ${Object.entries(labels).map(([code, name]) => `<label class="field"><span class="f-label"><input type="checkbox" name="scopes" value="${esc(code)}" ${grant.scopes.includes(code) ? 'checked' : ''}> ${esc(name)}</span></label>`).join('')}
          <p class="page-p">选定具体事项后，代办、查看和补件均限于所选事项及已勾选的业务类别。</p>
        </fieldset>
        <label class="field">有效期（天，从保存时起）<input name="days" type="number" min="1" max="365" value="30" required></label>
        ${grant.canEdit ? '<button type="submit" class="btn btn-primary btn-block">保存授权</button>' : '<p class="page-p">当前联系人关系未处于已核验状态。</p>'}
        ${grant.status === 'active' ? `<button type="button" class="btn btn-ghost btn-block" data-act="revoke-authorization" data-id="${esc(grant.id)}">撤销授权</button>` : ''}
      </form>`).join('')}
      ${view.items?.length === 0 ? '<div class="card pad">还没有已核验的家属关系。</div>' : ''}
    </div>`;
  };

  MOUNT.familyPermissions = async () => {
    const current = route;
    S.permissionsView = { loading: true };
    refreshPageContent();
    try {
      const [result, catalog] = await Promise.all([API.authorizations(), API.catalog()]);
      if (route !== current) return;
      const labels = {
        ELDER_PROFILE: '查看老人基本资料和头像', HEALTH_VIEW: '查看问诊与用药提醒', ORDER_VIEW: '查看办理记录', ORDER_CREATE: '发起代办', ORDER_MATERIAL: '补交材料',
        ORDER_CONFIRM: '代为确认办理结果', SOCIAL_ASSIST: '社保协助', MEDICAL_ASSIST: '医保协助', AGRI_ASSIST: '惠农协助',
        CIVIL_ASSIST: '养老协助', CONSULT_ASSIST: '问诊预约协助', INDUSTRY_ASSIST: '产业协助',
      };
      for (const item of catalog.items) labels['ITEM:' + item.code] = '限定事项 · ' + item.name;
      const eligible = new Map((result.eligible || []).map((entry) => [entry.userId, entry]));
      const items = result.items.map((grant) => ({ ...grant, canEdit: eligible.delete(grant.userId) }));
      for (const candidate of eligible.values()) items.push({ ...candidate, id: 'new:' + candidate.userId, status: 'ungranted', scopes: [], canEdit: true });
      S.permissionsView = { items, labels };
    } catch (e) {
      if (route !== current) return;
      S.permissionsView = { error: e.message };
    }
    refreshPageContent();
  };

  PAGES.help = () => `<div class="page">
    <div class="sec pad-top"><h2 class="page-h2">帮助中心</h2><p class="page-p">不会用？照着下面做就行</p></div>
    <div class="card pad">
      <div class="help-q"><b>养老金认证怎么弄？</b><i>对着手机说“我要办养老认证”，按提示眨眨眼、张张嘴、向右转头，听到“认证完成”就好了。</i></div>
      <div class="help-q"><b>我说的话它听不懂？</b><i>慢慢说，一次说一件事；也可以让家里人点页面上的服务按钮代办。</i></div>
      <div class="help-q"><b>认证会不会影响发钱？</b><i>不会。认证通过后按原标准发放；万一忘了认证被暂停，补认证后会补发。</i></div>
      <div class="help-q"><b>不会用手机怎么办？</b><i>打村委电话 138****0000，或让代办员上门。行动不便的老人由村里统一安排入户。</i></div>
      <div class="help-q"><b>担心被骗？</b><i>乡亲办不会让您转账、不会要银行卡密码，凡是让您打钱的都是骗子。</i></div>
    </div>
    <div class="sec">
      <button class="btn btn-primary btn-block" data-act="call" data-type="village">联系村委</button>
    </div>
  </div>`;

  PAGES.settings = () => `<div class="page">
    <div class="sec pad-top"><h2 class="page-h2">设置</h2></div>
    <div class="card list">
      <div class="cell"><span class="cell-label">语音播报</span><span class="cell-value">已开启</span><span class="cell-arrow">${ICON.chevron}</span></div>
      <div class="cell"><span class="cell-label">方言</span><span class="cell-value">延安话</span><span class="cell-arrow">${ICON.chevron}</span></div>
      <div class="cell" data-act="toggle-big">
        <span class="cell-label">大字模式</span>
        <span class="cell-value">${S.big ? '已开启（推荐）' : '已关闭'}</span>
        <span class="switch ${S.big ? 'on' : ''}"><i></i></span>
      </div>
      <div class="cell" data-act="toggle-big">
        <span class="cell-label">字体大小</span>
        <span class="cell-value">${['标准', '大', '特大'][S.fs || 0]}</span>
        <span class="cell-arrow">${ICON.chevron}</span>
      </div>
      <div class="cell"><span class="cell-label">隐私与授权</span><span class="cell-arrow">${ICON.chevron}</span></div>
      <div class="cell"><span class="cell-label">清除本机演示数据</span><span class="cell-arrow">${ICON.chevron}</span></div>
    </div>
    <div class="sec">
      <button class="btn btn-ghost btn-block" data-act="reset-demo">重置演示数据</button>
    </div>
    <div class="page-foot">演示版，设置项仅作展示</div>
  </div>`;

  PAGES.about = () => `<div class="page">
    <div class="about-head">
      <img src="assets/logo.jpg" class="about-logo" alt="">
      <div class="about-name">乡亲办</div>
      <div class="about-ver">R17 演示版</div>
    </div>
    <div class="card pad">
      <p class="pd-p">乡亲办提供村级协助申请、问诊预约、照护记录、紧急求助登记和政策通知。</p>
      <p class="pd-p">本站演示 ${esc(V.fullName)} 的村级服务场景。正式认证、缴费和紧急救援请通过对应机构渠道办理。</p>
    </div>
    <div class="card pad">
      <div class="kv"><span>技术栈</span><b>原生网页 · V2 Node.js 与 SQLite</b></div>
      <div class="kv"><span>语音</span><b>延安方言识别引擎（演示）</b></div>
      <div class="kv"><span>数据</span><b>全部虚构，仅用于产品演示</b></div>
    </div>
    <div class="page-foot">© 2026 乡亲办演示版</div>
  </div>`;

  // ---------------- 事项目录（六入口） ----------------
  const CAT_TEXT = { health: '远程问诊', social: '社保服务', medical: '医保服务', civil: '养老服务', life: '惠农服务', general: '产业服务' };
  const applicationDrafts = new Map();
  const applicationRequests = new Map();

  function recentVisitPlaces() {
    return 'xqban.visitPlaces.' + (API.getV2User()?.id || S.role);
  }

  function readVisitPlaces() {
    try {
      const values = JSON.parse(sessionStorage.getItem(recentVisitPlaces()));
      return Array.isArray(values) ? values.filter(value => typeof value === 'string') : [];
    } catch { return []; }
  }

  function applicationKey() {
    return JSON.stringify([S.role, applicationElderId(), route.params.code]);
  }

  function applicationElderId() {
    return ['family','village'].includes(S.role) ? route.params.elderId : API.getV2User()?.elderId || S.elder.id;
  }

  function saveApplicationDraft() {
    const form = $('#itemApplication');
    if (form) applicationDrafts.set(form.dataset.draftKey, Object.fromEntries(new FormData(form)));
  }

  function refreshPageContent() {
    const body = $('#phone > .m-body');
    if (body) body.innerHTML = PAGES[route.name]();
  }

  PAGES.catalog = () => {
    const st = S.catalog || {};
    const cat = route.params.category || '';
    const items = st.items || [];
    return `<div class="page">
      <div class="sec pad-top">
        <h2 class="page-h2">${esc(CAT_TEXT[cat] || '服务大厅')}</h2>
        <p class="page-p">选择要办的事，看清找谁办、要带什么</p>
      </div>
      ${st.error ? `<div class="card pad" style="color:#B3261E">加载失败：${esc(st.error)}</div>` : ''}
      ${st.loading ? '<div class="loading-card">正在加载事项…</div>' : ''}
      ${!st.loading && !items.length && !st.error ? '<div class="loading-card">暂无事项</div>' : ''}
      <div class="card list">
        ${items.map((it) => `
          <button type="button" class="list-row catalog-item" data-act="catalog-item" data-code="${esc(it.code)}">
            <span class="lr-ico" style="color:#17724F;background:#E8F1EC">${ICON.list}</span>
            <span class="lr-main">
              <b>${esc(it.name)}</b>
              <i>${esc(it.channel)} · ${it.post ? esc(it.post.title) : '待分派'}</i>
            </span>
            <span class="lr-right"><span class="mini-btn">${it.assignable ? '可办理' : '待分派'}</span></span>
          </button>`).join('')}
      </div>
      ${['medical', 'social'].includes(cat) && ['elder', 'family'].includes(S.role)
        ? careLink('微信缴费指南', '查看医保和社保官方办理渠道', ICON.policy, 'powerHelp') : ''}
      <div class="tips">事项材料与依据以当地现行规定为准；村委负责协助与转交，不代表官方审批结果。</div>
    </div>`;
  };

  MOUNT.catalog = () => {
    const current = route;
    const cat = current.params.category || '';
    S.catalog = { loading: true, items: [] };
    refreshPageContent();
    (async () => {
      let catalog;
      try {
        if (!API.getV2Token()) throw new Error('未连接办理服务');
        const r = await API.catalog(cat);
        let items = r.items || [];
        if (S.role === 'family') {
          const grants = await API.authorizations();
          const grant = grants.items.find((entry) => entry.elderId === current.params.elderId);
          const categories = { social: 'SOCIAL_ASSIST', medical: 'MEDICAL_ASSIST', life: 'AGRI_ASSIST' };
          if (!grant?.scopes.includes('ORDER_CREATE') || !grant.scopes.includes(categories[cat])) {
            throw new Error('当前授权不包含此类代办');
          }
          const specific = grant.scopes.filter((scope) => scope.startsWith('ITEM:'));
          if (specific.length) items = items.filter((entry) => specific.includes('ITEM:' + entry.code));
        }
        catalog = { items };
      } catch (e) {
        catalog = { items: [], error: e.message || '未知错误' };
      }
      if (route !== current) return;
      S.catalog = catalog;
      refreshPageContent();
    })();
  };

  PAGES.itemDetail = () => {
    return renderItemDetail(false);
  };

  PAGES.itemApply = () => {
    return renderItemDetail(true);
  };

  function renderItemDetail(applying) {
    const it = S.itemDetail || {};
    if (it.error) return `<div class="page"><div class="card pad" style="color:#B3261E">加载失败：${esc(it.error)}</div></div>`;
    if (it.loading || it.code !== route.params.code) return '<div class="page"><div class="loading-card">正在加载事项…</div></div>';
    const forms = window.XQB_SERVICE_FORMS;
    const hasApplication = forms?.has(it.code);
    const applicationReady = Boolean(it.workflow?.length);
    const category = route.params.category || it.category || '';
    if (applying) {
      if (!hasApplication) {
        return S.role === 'village' ? wbShell(`
          ${careHero('村级代办', it.name, ICON.list)}
          <form class="care-form card" data-care-form="village-simple-apply">
            <label>村民确认方式及申请说明<textarea name="note" rows="3" maxlength="300" required></textarea></label>
            <button type="submit" class="btn btn-primary btn-block">确认登记代办</button>
          </form>`) : '<div class="page"><div class="empty">此事项暂未开放申请表。</div></div>';
      }
      if (!applicationReady) return '<div class="page"><div class="empty">办理接口暂未提供此事项的专属申请，请联系村委。</div></div>';
      const draft = applicationDrafts.get(applicationKey());
      return `<div class="page">
        <div class="sec pad-top"><h2 class="page-h2">${esc(it.name)}</h2><p class="page-p">填写信息后，由村委受理这笔协助申请。</p></div>
        <form id="itemApplication" data-draft-key="${esc(applicationKey())}">
          ${forms.render(it.code, draft || (S.role === 'elder' ? { applicantName: S.elder.name } : {}), readVisitPlaces())}
          ${S.role === 'village' ? '<label class="care-form">村民确认方式<input name="assistanceConsent" maxlength="300" placeholder="填写村民确认本次代办的方式" required></label>' : ''}
          <button type="submit" class="btn btn-primary btn-block" ${applicationRequests.get(applicationKey())?.pending ? 'disabled' : ''}>提交协助申请</button>
        </form>
      </div>`;
    }
    return `<div class="page">
      <div class="sec pad-top">
        <h2 class="page-h2">${esc(it.name || '事项')}</h2>
        <p class="page-p">${esc(it.channel || '')}</p>
      </div>
      <div class="card pad">
        <div class="kv"><span>责任岗位</span><b>${it.post ? esc(it.post.title) : '待分派'}</b></div>
        <div class="kv"><span>响应时限</span><b>${it.slaHours ? it.slaHours + ' 小时内' : '以村里通知为准'}</b></div>
        <div class="kv"><span>办理依据</span><b>${esc(it.source || '以当地现行规定为准')}</b></div>
      </div>
      ${policyReference(it.policy)}
      <div class="sec">
        <div class="sec-head"><h3>${hasApplication ? '村级协助材料说明' : '需要带什么'}</h3></div>
        <div class="card pad">
          ${(it.materials || []).length
            ? (it.materials || []).map((m) => `<span class="tag-chip">${esc(m)}</span>`).join('')
            : it.materialsNote ? '' : '<div class="empty">材料以村委现场告知为准</div>'}
          ${it.materialsNote ? `<p class="page-p">${esc(it.materialsNote)}</p>` : ''}
        </div>
      </div>
      ${it.assignable === false ? '<div class="tips">该事项暂无对应岗位负责人，提交后将转村委待分派。</div>' : ''}
      <div class="sec">
        ${hasApplication
          ? applicationReady
            ? `<button type="button" class="btn btn-primary btn-block" data-act="item-apply" data-code="${esc(it.code)}" data-category="${esc(category)}">填写协助申请</button>`
            : '<div class="tips">办理接口暂未提供专属申请，请联系村委。</div>'
          : `<button type="button" class="btn btn-primary btn-block" data-act="item-submit" data-code="${esc(it.code)}">让村里帮我办</button>`}
      </div>
      <div class="tips">提交后可在「我的办理」查看协助工单和处理结果。</div>
    </div>`;
  }

  MOUNT.itemApply = MOUNT.itemDetail = () => {
    const current = route;
    S.itemDetail = { loading: true };
    refreshPageContent();
    (async () => {
      let detail;
      try {
        detail = await API.catalogItem(current.params.code);
      } catch (e) {
        detail = { error: e.message || '未知错误' };
      }
      if (route !== current) return;
      if (detail.code && detail.code !== current.params.code) {
        go(current.name, { ...current.params, code: detail.code, category: detail.category }, { replace: true });
        return;
      }
      S.itemDetail = detail;
      refreshPageContent();
    })();
  };

  MOUNT.ssPensionCert = () => {
    if (API.getV2Token()) go('itemDetail', { code: 'SS_PENSION_CERT', category: 'social' }, { replace: true });
  };

  function policyReference(policy) {
    if (!policy) return '';
    const href = policy.url || policy.sourceUrl || '';
    if (!href.startsWith('https://')) return '';
    return `<div class="sec"><div class="sec-head"><h3>政策与办事参考</h3></div>
      <div class="card pad"><a href="${esc(href)}" target="_blank" rel="noopener">${esc(policy.title)}</a>
      <p class="page-p">${esc(policy.publisher || '')} ${esc(policy.scope || '')}</p></div></div>`;
  }

  function orderWorkflow(order) {
    if (!order?.workflow?.length) return '';
    return `<div class="sec"><div class="sec-head"><h3>事项办理流程</h3></div>
      <div class="card pad"><div class="kv"><span>当前环节</span><b>${esc(order.currentStep || orderStateText(order))}</b></div>
      <p class="page-p">流程参考：${order.workflow.map(({ label }) => esc(label)).join(' → ')}</p></div></div>`;
  }

  function villageCanHandle(view) {
    return !['DEMO_RESCUE','EMERGENCY','RESCUE'].includes(view.order.itemCode) &&
      ['pending_accept','processing','need_materials','awaiting_external'].includes(view.order.platformState) &&
      (!view.order.assigneeId || view.order.assigneeId === API.getV2User()?.id) && !['pending','accepted'].includes(view.handoff?.status);
  }

  const receiptTexts = { success: '通过', failed: '未通过', need_materials: '要求补件' };

  function villageOrderHeader(view) {
    const order = view.order;
    return careHero((villageCategories[order.category] || '村级办理') + ' · ' + orderStateText(order), order.itemName || '工单详情', ICON.list, order.no);
  }

  function villageOrderDetail() {
    return careState(S.progress, view => {
      const o = view.order;
      const fields = o.application || {};
      const canAct = villageCanHandle(view);
      const material = view.evidence.filter(e => e.type === 'material');
      const needVerification = material.filter(e => e.file && !e.verified).length;
      const phone = String(fields.contactPhone || '').replace(/^(\d{3})\d{4}(\d{4})$/, '$1****$2');
      return `<div class="vg-dashboard">
        ${villageOrderHeader(view)}
        <section class="card pad"><h3>申请人信息</h3>
          <div class="kv"><span>申请人</span><b>${esc(fields.applicantName || o.elderName || '未登记')}</b></div>
          ${phone ? `<div class="kv"><span>联系电话</span><b>${esc(phone)}</b></div>` : ''}
          <div class="kv"><span>提交时间</span><b>${ymd(o.createdAt)} ${hhmm(o.createdAt)}</b></div>
          <div class="kv"><span>当前负责人</span><b>${esc(o.assignee || '待分派')}</b></div>
        </section>
        ${orderWorkflow(o)}
        <section class="care-links">
          <button type="button" class="care-link" ${villageAction('materialReview', { no: o.no })}><span class="care-link-icon">${ICON.cert}</span><span><b>材料清单与核验</b><small>${material.length} 份材料 · ${needVerification} 份待核验</small></span>${ICON.chevron}</button>
          <button type="button" class="care-link" ${villageAction('receiptRegister', { no: o.no })}><span class="care-link-icon">${ICON.list}</span><span><b>回执与结果</b><small>${view.receipts?.length || 0} 份回执</small></span>${ICON.chevron}</button>
          <button type="button" class="care-link" ${villageAction('villageAudit', { no: o.no })}><span class="care-link-icon">${ICON.list}</span><b>办理记录</b>${ICON.chevron}</button>
        </section>
        ${view.handoff ? `<section class="card pad"><h3>转交记录</h3><div class="kv"><span>${esc(view.handoff.toOrg)}</span><b>${esc({pending:'待签收',accepted:'已签收',returned:'已退回'}[view.handoff.status])}</b></div></section>` : ''}
        ${canAct && o.platformState === 'pending_accept' ? `<button type="button" class="btn btn-primary btn-block" data-act="accept-village-order" data-no="${esc(o.no)}">受理并指派给我</button>` : ''}
        ${o.platformState === 'pending_accept' && view.candidates?.length && o.assigneeId !== API.getV2User()?.id ? `<form class="card care-form" data-care-form="village-assign">
          <label>分派给<select name="userId" required><option value="">选择在岗人员</option>${view.candidates.map(u => `<option value="${esc(u.userId)}">${esc(u.name)} · ${esc(u.title)}</option>`).join('')}</select></label>
          <label>分派说明<input name="reason" maxlength="300" required></label><button type="submit" class="btn btn-ghost btn-block">确认分派</button></form>` : ''}
        ${canAct && o.assigneeId && o.platformState === 'processing' && view.targets?.length ? `<form class="card care-form" data-care-form="order-handoff">
          <label>转交至<select name="toOrg" required><option value="">选择签收机构</option>${view.targets.map(t => `<option value="${esc(t.org)}">${esc(t.org)}</option>`).join('')}</select></label>
          <label>转交说明<textarea name="note" rows="2" maxlength="500" required></textarea></label>
          <button type="submit" class="btn btn-ghost btn-block">提交转交，等待签收</button>
        </form>` : ''}
        <p class="care-hint">${esc(view.nextAction?.label || '')}</p>
      </div>`;
    });
  }

  function evidenceButton(id) {
    return `<button type="button" class="mini-btn" data-act="open-order-evidence" data-id="${esc(id)}">查看原件</button>`;
  }

  PAGES.materialReview = () => careState(S.progress, view => {
    const canAct = villageCanHandle(view) && ['processing','need_materials'].includes(view.order.platformState);
    const requests = view.checklist?.items || [];
    return `<div class="vg-dashboard">${villageOrderHeader(view)}
      <section class="card pad"><h3>事项材料清单</h3>
        ${requests.map(row => `<div class="kv"><span>${esc(row.name)}</span><b>${esc({missing:'待补充',pending:'待核验',verified:'已核验'}[row.status] || row.status)}</b></div>`).join('') || '<p class="care-hint">该事项暂无材料配置。</p>'}
      </section>
      <section><header class="vg-heading"><h3>已登记材料</h3></header><div class="vg-list">
        ${view.evidence.filter(e => e.type === 'material').map(e => `<article class="card pad">
          <h3>${esc(e.name || '申请材料')}</h3><p class="care-hint">${e.verified ? '已核验' : e.file ? '待核验' : '未关联原件'}</p>
          <div class="care-options">${e.file ? evidenceButton(e.id) : ''}
          ${canAct && e.file && !e.verified ? `<button type="button" class="mini-btn" data-act="village-verify-material" data-id="${esc(e.id)}">登记已核验</button>` : ''}</div>
        </article>`).join('') || '<p class="vg-empty">暂无上传材料。</p>'}
      </div></section>
      ${canAct ? `<form class="card care-form" data-care-form="village-material-upload">
        <label>材料名称<input name="material" maxlength="80" required></label>
        ${requests.some(r=>r.id && r.status === 'missing') ? `<label>关联补件要求<select name="requestItemId">${villageOptions([['','普通材料'], ...requests.filter(r=>r.id && r.status==='missing').map(r=>[r.id,r.name])])}</select></label>` : ''}
        <label>材料原件<input type="file" name="file" accept="image/jpeg,image/png,image/webp,application/pdf" required></label>
        <button type="submit" class="btn btn-ghost btn-block">登记原件</button>
      </form>` : ''}
      ${canAct && view.order.platformState === 'processing' ? `<form class="card care-form" data-care-form="request-materials">
        <label>需要补交的材料<textarea name="missing" rows="2" maxlength="1000" placeholder="每行填写一项材料" required></textarea></label>
        <button type="submit" class="btn btn-ghost btn-block">提交补件要求</button>
      </form>` : ''}
      ${canAct && view.order.platformState === 'need_materials' && requests.some(r => r.id) && requests.filter(r => r.id).every(r => r.status === 'verified') ?
        '<button type="button" class="btn btn-primary btn-block" data-act="village-finish-materials">完成补件核验</button>' : ''}
    </div>`;
  });

  PAGES.receiptRegister = () => careState(S.progress, view => {
    const o = view.order;
    const currentWorker = S.role==='town' ? o.assigneeId===API.getV2User()?.id && view.handoff?.status==='accepted' : villageCanHandle(view);
    const canAct = currentWorker && ['processing','awaiting_external'].includes(o.platformState);
    const verified = (view.receipts || []).findLast(r => r.verified && ['success','failed'].includes(r.result));
    return `<div class="vg-dashboard">${villageOrderHeader(view)}
      <section><header class="vg-heading"><h3>主管部门回执</h3></header><div class="vg-list">
        ${(view.receipts || []).map(r => `<article class="card pad">
          <h3>${esc(r.source)}</h3><p class="care-hint">${esc(r.bizNo)} · ${esc(receiptTexts[r.result])} · ${r.verified ? '已核验' : '待核验'}</p>
          ${evidenceButton(r.evidenceId)}
          ${canAct && !r.verified ? `<form class="care-form" data-care-form="village-verify-receipt" data-id="${esc(r.id)}">
            <label>核验依据<input name="note" maxlength="500" required></label>
            <button type="submit" class="btn btn-ghost btn-block">登记人工核验</button>
          </form>` : ''}
        </article>`).join('') || '<p class="vg-empty">暂无主管部门回执。</p>'}
      </div></section>
      ${canAct ? `<form class="card care-form" data-care-form="village-register-receipt">
        <label>出具部门<input name="source" maxlength="80" required></label>
        <label>官方业务编号<input name="bizNo" maxlength="80" required></label>
        <label>回执结论<select name="result" required>${villageOptions(Object.entries(receiptTexts))}</select></label>
        <label>回执原件<input type="file" name="file" accept="image/jpeg,image/png,image/webp,application/pdf" required></label>
        <button type="submit" class="btn btn-primary btn-block">登记回执，等待核验</button>
      </form>` : ''}
      ${canAct && verified ? '<button type="button" class="btn btn-ghost btn-block" data-act="village-close-order">依据已核验回执结束工单</button>' : ''}
      <p class="care-hint">登记结果以主管部门出具的回执为依据。</p>
    </div>`;
  });

  PAGES.villageAudit = () => careState(S.villageAudit, ({ events }) => `<div class="vg-dashboard">
    <div class="vg-list">${events.map(e => `<article class="card pad">
      <h3>${esc(e.action)}</h3><p class="care-hint">${esc(e.actorName || e.actor || '系统')} · ${ymd(e.at)} ${hhmm(e.at)}</p>
      ${e.note ? `<p>${esc(typeof e.note === 'string' ? e.note : JSON.stringify(e.note))}</p>` : ''}
    </article>`).join('') || '<p class="vg-empty">暂无办理流水。</p>'}</div>
  </div>`);
  MOUNT.villageAudit = () => loadCareView('villageAudit', ({ no }) => API.orderAudit(no));
  MOUNT.materialReview = MOUNT.receiptRegister = () => MOUNT.progress();

  PAGES.progress = () => {
    if (S.role === 'village') return villageOrderDetail();
    const p = S.progress;
    if (!p) return '<div class="page"><div class="loading-card">正在加载办理进度…</div></div>';
    if (p.error) return `<div class="page"><div class="card pad" style="color:#B3261E">${esc(p.error)}</div></div>`;
    const o = p.order || {};
    const canUpload = ['elder', 'family'].includes(S.role);
    const materials = S.checklist?.items || [];
    const handoff = p.handoff;
    const villageCanAct = S.role === 'village' && (!o.assigneeId || o.assigneeId === API.getV2User()?.id) &&
      !['pending', 'accepted'].includes(handoff?.status);
    const handoffTargets = S.handoffTargets || [];
    return `<div class="page">
      <div class="sec pad-top">
        <h2 class="page-h2">${esc(p.item ? p.item.name : o.itemName || '办理进度')}</h2>
        <p class="page-p">工单 ${esc(o.no || '')} · ${esc(orderStateText(o))}</p>
      </div>
      ${orderWorkflow(o)}
      ${villageCanAct && o.platformState === 'pending_accept' ?
        `<button type="button" class="btn btn-primary btn-block" data-act="accept-village-order" data-no="${esc(o.no)}">受理并指派给我</button>` : ''}
      ${villageCanAct && o.platformState === 'processing' ? `<form class="card care-form" data-care-form="request-materials">
        <label>需要补交的材料<textarea name="missing" rows="2" placeholder="每行填写一项材料" maxlength="1000" required></textarea></label>
        <button type="submit" class="btn btn-ghost btn-block">提交补件要求</button>
      </form>` : ''}
      <div class="card pad">
        <div class="kv"><span>当前负责人</span><b>${esc(o.assignee || '待分派')}</b></div>
        <div class="kv"><span>办理渠道</span><b>${esc(p.item ? p.item.channel : '—')}</b></div>
        <div class="kv"><span>能否办结</span><b>${p.completion && p.completion.canClose ? '可以' : '还不能'}</b></div>
        ${p.completion && !p.completion.canClose ? `<div class="kv"><span>原因</span><b>${esc(p.completion.blockedReason || '')}</b></div>` : ''}
      </div>
      <div class="sec">
        <div class="sec-head"><h3>办理过程</h3></div>
        <div class="card pad timeline">
          ${(p.timeline || []).map((e, i) => `<div class="tl ${i === (p.timeline || []).length - 1 ? 'on' : ''}"><span class="tl-dot"></span><div><i>${ymd(e.at)} ${hhmmss(e.at)}</i><b>${esc(ORDER_STATUS_TEXT[e.to] || e.to || '')}${e.note ? ' · ' + esc(e.note) : ''}</b></div></div>`).join('') || '<div class="empty">暂无进度</div>'}
        </div>
      </div>
      <div class="sec">
        <div class="sec-head"><h3>01 还缺什么材料</h3></div>
        <div class="card pad">
          ${materials.length
            ? materials.map((m) => `<div class="kv"><span>${esc(m.name)}</span><b><i class="ev-state ${m.status === 'verified' ? 'ok' : 'wait'}">${{ verified: '已核验', pending: '待核验', missing: '待补交' }[m.status] || '待补交'}</i></b></div>
              ${m.id && m.status === 'missing' && canUpload ? `<form class="supplement-form" data-id="${esc(m.id)}" data-material="${esc(m.name)}">
                <label class="field">选择${esc(m.name)}<input type="file" name="file" accept="image/png,image/jpeg,image/webp,application/pdf" required></label>
                <button type="submit" class="btn btn-ghost btn-block">上传到本工单</button>
              </form>` : ''}`).join('')
            : '<div class="empty">该事项未配置材料清单</div>'}
        </div>
      </div>

      <div class="sec">
        <div class="sec-head"><h3>转交与签收</h3></div>
        <div class="card pad">
          ${handoff ? `<div class="kv"><span>${esc(handoff.toOrg)}</span><b>${{ pending: '待镇级签收', accepted: '镇级已签收', returned: '已退回' }[handoff.status] || ''}</b></div>` : ''}
          ${(p.assignments || []).filter((a) => /转交/.test(a.reason || '')).length
            ? (p.assignments || []).filter((a) => /转交/.test(a.reason || '')).map((a) => `<div class="kv"><span>${hhmm(a.at)}</span><b>${esc(a.reason)}</b></div>`).join('')
            : '<div class="empty">尚未转交；转交后会显示接收单位与说明</div>'}
          <div class="tips">“已登记转交”不等于对方已确认接收；未收到回执前不显示“部门已受理”。</div>
        </div>
      </div>

      <div class="sec">
        <div class="sec-head"><h3>下一步</h3></div>
        <div class="card pad"><div class="kv"><span>下一步</span><b>${esc(p.nextAction?.label || S.checklist?.nextStep || '等待处理')}</b></div></div>
      </div>

      ${villageCanAct && o.platformState === 'processing' && o.assigneeId && handoffTargets.length ? `
        <form class="card care-form" data-care-form="order-handoff">
          <label>转交至<select name="toOrg" required><option value="">选择签收机构</option>${handoffTargets.map(org => `<option value="${esc(org.org)}">${esc(org.org)}</option>`).join('')}</select></label>
          <label>转交说明<textarea name="note" rows="2" maxlength="500" required></textarea></label>
          <button type="submit" class="btn btn-ghost btn-block">提交转交，等待签收</button>
        </form>` : ''}
      <div class="tips">村委协助办理不等于官方审批结果；以主管部门回执为准。</div>
    </div>`;
  };

  MOUNT.progress = () => {
    const current = route;
    const no = current.params.no;
    S.progress = null;
    S.handoffTargets = [];
    refreshPageContent();
    if (S.role === 'village' || S.role==='town' && route.name==='receiptRegister') {
      return loadCareView('progress', async () => {
        const [view, checklist, candidateList, targetList, receiptList] = await Promise.all([
          API.orderProgress(no), API.checklist(no), API.orderCandidates(no).catch(() => null),
          API.handoffTargets(no).catch(() => null), API.listReceipts(no),
        ]);
        return { ...view, checklist, candidates: candidateList?.items, targets: targetList?.items, receipts: receiptList.items };
      });
    }
    (async () => {
      try {
        const [prog, chk, targets] = await Promise.all([
          API.orderProgress(no),
          API.checklist(no).catch(() => null),
          S.role === 'village' ? API.handoffTargets(no).catch(() => null) : null,
        ]);
        if (route !== current) return;
        S.progress = prog;
        S.checklist = chk;
        S.handoffTargets = targets?.items || [];
      } catch (e) {
        if (route !== current) return;
        S.progress = { error: e.message || '加载失败' };
      }
      refreshPageContent();
    })();
  };

  PAGES.orderDetail = () => {
    if (S.role === 'village') return villageOrderDetail();
    const view = S.orderDetailView;
    if (view?.error) return `<div class="page"><div class="card pad">${esc(view.error)}</div></div>`;
    if (view?.no !== route.params.no || view?.loading) return '<div class="page"><div class="loading-card">正在读取工单…</div></div>';
    const o = view.summary;
    if (!o) return '<div class="page"><div class="empty">未找到该工单</div></div>';
    const server = view.order;
    const ev = view.timeline?.length
      ? view.timeline.map((event) => ({ t: event.at, text: event.reason || ORDER_STATUS_TEXT[event.to] || event.to }))
      : (o.events?.length ? o.events : [{ t: o.createdAt, text: '工单创建' }]);
    const evList = (view.evidence || o.evidence || []).map((x) => ({
      type: x.type === 'material' ? '材料' : x.type === 'receipt' ? '回执' : x.type === 'service_photo' ? '服务照片' : x.type || '材料',
      desc: x.name || x.id || '已上传',
      verified: !!x.verified,
    }));
    const evCount = evList.length;
    const stateText = orderStateText(o);
    const bizText = o.businessConclusion === 'na' ? '无需办理' : o.businessConclusion === 'success' ? '业务成功' : o.businessConclusion === 'failed' ? '未通过' : o.businessConclusion === 'pending' ? '待机构确认' : '结果未知';
    const sourceText = server?.officialReceipt ? '已核验官方回执' : o.resultSource === 'manual' ? '人工登记' : '暂无已核验官方回执';
    const doneText = o.resultSource === 'mock' ? '模拟结果，不能作为办结依据' : o.platformState === 'done' ? '工单已办结' : '尚无办结结果';
    const forms = window.XQB_SERVICE_FORMS;
    const fields = server?.application && forms ? forms.entries(server.itemCode, server.application) : [];
    const orderTab = { family: 'familyOrders', village: 'villageOrders', town:'officeHome', agent:'officeHome' }[S.role] || 'orders';
    return `<div class="page">
      <div class="sec pad-top">
        <h2 class="page-h2">${esc(o.type)}</h2>
        <p class="page-p">${esc(stateText)} · ${ymd(o.updatedAt || o.createdAt)} ${hhmm(o.updatedAt || o.createdAt)}</p>
      </div>
      <div class="card pad">
        <div class="kv"><span>办事编号</span><b class="mono">${esc(o.no)}</b></div>
        <div class="kv"><span>申请人</span><b>${esc(server?.application?.applicantName || o.elderName)}</b></div>
        <div class="kv"><span>办理渠道</span><b>${esc(o.channel)}</b></div>
        <div class="kv"><span>经办人</span><b>${esc(o.operator)}</b></div>
      </div>
      ${fields.length ? `<div class="sec"><div class="sec-head"><h3>已提交的申请</h3></div><div class="card pad">
        ${fields.map(([label, value]) => `<div class="kv"><span>${esc(label)}</span><b>${esc(value)}</b></div>`).join('')}
      </div></div>` : ''}
      ${orderWorkflow(server)}
      ${policyReference(server?.policy)}
      <div class="sec">
        <div class="sec-head"><h3>办理过程</h3><span class="sec-tip">全程留痕</span></div>
        <div class="card pad timeline">
          ${ev.map((e, i) => `<div class="tl ${i === ev.length - 1 ? 'on' : ''}"><span class="tl-dot"></span><div><i>${ymd(e.t)} ${hhmmss(e.t)}</i><b>${esc(e.text)}</b></div></div>`).join('')}
        </div>
      </div>

      <div class="sec">
        <div class="sec-head"><h3>材料与证据</h3><span class="sec-tip">${evCount} 项</span></div>
        <div class="card pad">
          ${evList.length ? evList.map((x) => `
            <div class="kv"><span>${esc(x.type)}</span><b>${esc(x.desc)} <i class="ev-state ${x.verified ? 'ok' : 'wait'}">${x.verified ? '已核验' : '待核验'}</i></b></div>`).join('')
            : '<div class="empty">还没有上传材料</div>'}
        </div>
      </div>

      <div class="sec">
        <div class="sec-head"><h3>结果来源</h3></div>
        <div class="card pad">
          <div class="kv"><span>平台状态</span><b>${esc(stateText)}</b></div>
          <div class="kv"><span>业务结论</span><b>${esc(bizText)}</b></div>
          <div class="kv"><span>来源</span><b>${esc(sourceText)}</b></div>
          ${server?.officialReceipt
            ? `<div class="kv"><span>已核验回执</span><b>${esc(server.officialReceipt.id)} · ${esc(server.officialReceipt.result)}</b></div>`
            : server ? '<div class="kv"><span>官方回执</span><b>暂无已核验回执</b></div>' : ''}
          <div class="kv"><span>能否算办结</span><b>${esc(doneText)}</b></div>
        </div>
      </div>

      <div class="sec">
        ${S.role==='town' && server ? `<button type="button" class="btn btn-primary btn-block" ${villageAction('receiptRegister',{no:o.no})}>登记或查看办理回执</button>`:''}
        ${server ? `<button type="button" class="btn btn-primary btn-block" data-act="go" data-to="progress" data-no="${esc(o.no)}">${S.role === 'village' ? '查看并处理工单' : '查看办理进度'}</button>` : ''}
        ${server?.confirmation ? `<p class="page-p">申请人于 ${ymd(server.confirmation.at)} 确认收到结果</p>` : ''}
        ${S.role === 'elder' && ['done','terminated'].includes(o.platformState) && server?.officialReceipt && !server.confirmation
          ? `<button type="button" class="btn btn-ghost btn-block" data-act="confirm-order-result" data-no="${esc(o.no)}">确认已收到核验结果</button>` : ''}
        <button type="button" class="btn btn-ghost btn-block" data-act="tab" data-tab="${orderTab}">查看我的办理</button>
      </div>
      <div class="tips">${server ? '村级协助工单和官方审批分别记录。官方结果以主管部门回执为准。' : '本地演示记录。'}</div>
    </div>`;
  };

  MOUNT.orderDetail = async () => {
    if (S.role === 'village') return MOUNT.progress();
    const current = route;
    const no = current.params.no;
    S.orderDetailView = { no, loading: true };
    refreshPageContent();
    const local = S.orders.find((order) => order.no === no && order.__source !== 'v2');
    try {
      let view;
      if (local && !API.getV2Token()) view = { summary: local };
      else if (no && API.getV2Token()) view = await API.orderDetail(no);
      else view = { error: no ? '未连接办理服务，暂时无法查阅这笔工单' : '缺少工单编号' };
      if (route !== current) return;
      S.orderDetailView = { no, ...view };
    } catch (e) {
      if (route !== current) return;
      S.orderDetailView = local && e.status === 404 ? { no, summary: local } : { no, error: e.message || '工单读取失败' };
    }
    refreshPageContent();
  };

  // ---------------- 纯语音导航模式 ----------------
  let navState = { running: false, listening: false, heard: '', hint: '', queue: 0, note: '' };

  const NAV_CMDS = [
    { say: '我要办养老金认证', reply: '好，马上给您办养老金认证，先核对一下姓名。', run: () => { serviceEntry('cert'); } },
    { say: '给女儿打个电话', reply: '好，正在给您女儿拨视频电话。', run: () => { startCall('family'); } },
    { say: '我不舒服', reply: '正在登记村级求助。如需紧急医疗救助，请直接拨打 120。', run: () => { startCall('rescue'); } },
    { say: '查我的补贴', reply: '好，给您念一下今年的补贴。', run: () => { go('policyList'); } },
  ];

  PAGES.voiceNav = () => `
    <div class="vn">
      <div class="vn-top">
        <span class="vn-mode">语音直达</span>
        <button class="vn-exit" data-act="vn-exit">退出</button>
      </div>

      <div class="vn-orb ${navState.listening ? 'on' : ''}">
        <span class="vn-mic">${ICON.mic}</span>
        <i class="vn-ring"></i><i class="vn-ring r2"></i>
      </div>

      <div class="vn-status">${navState.listening ? '我在听…' : '请说话'}</div>
      <div class="vn-heard">${navState.heard ? '“' + esc(navState.heard) + '”' : ''}</div>
      <div class="vn-hint">${esc(navState.hint || CFG.voiceHint)}</div>

      <div class="vn-cmds">
        <span>“我要办认证”</span><span>“我不舒服”</span><span>“给女儿打电话”</span><span>“返回”</span>
      </div>

      <div class="vn-note">${esc(navState.note)}</div>
    </div>`;

  MOUNT.voiceNav = () => {
    if (navState.running) return;
    navState.running = true;
    navState.note = ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window)
      ? '已尝试调用浏览器语音识别；离线环境会自动降级为演示。'
      : '演示模式：当前环境没有语音识别能力，自动模拟一句话。';
    speakNav(CFG.voiceHint);
    later(4200, () => { if (route.name === 'voiceNav') listenOnce(); });
  };

  function speakNav(text) {
    navState.hint = text;
    speak(text);
    render();
  }

  function listenOnce() {
    if (route.name !== 'voiceNav') return;
    navState.listening = true;
    navState.heard = '';
    render();
    later(2400, () => {
      if (route.name !== 'voiceNav') return;
      navState.listening = false;
      const cmd = NAV_CMDS[navState.queue % NAV_CMDS.length];
      navState.queue += 1;
      navState.heard = cmd.say;
      navState.hint = cmd.reply;
      render();
      speak(cmd.reply);
      later(2000, () => {
        if (route.name !== 'voiceNav') return;
        navState.running = false;
        cmd.run();
      });
    });
  }

  function exitVoiceNav() {
    navState.running = false;
    navState.listening = false;
    navState.heard = '';
    stopVoice();
    switchTab('home');
  }

  // ---------------- 图文使用教程 ----------------
  const TUTORIAL = [
    { img: 'screenshots/tut-1.png', t: '一、打开乡亲办，登录', d: '输入手机号，点“获取验证码”，验证码是 123456，再点“登录”。下次打开就不用再登了。' },
    { img: 'screenshots/tut-2.png', t: '二、按住大话筒说话', d: '首页最上面那个绿色大话筒，按住它说一句土话，比如“我要办养老认证”。不会说就点下面的“打字办事”。' },
    { img: 'screenshots/tut-3.png', t: '三、看一眼是不是本人', d: '屏幕上会显示姓名、身份证后四位、村组，对就点“是本人，开始认证”。' },
    { img: 'screenshots/tut-4.png', t: '四、按提示做三个动作', d: '眨眨眼、张张嘴、向右转头。手机拿稳，脸放进圈里，听到“好”就说明过了。' },
    { img: 'screenshots/tut-5.png', t: '五、办好了，能再听一遍', d: '屏幕上出现“认证完成”，点“再听一遍”会用普通话念给您听。办完村里也能看到。' },
  ];

  PAGES.tutorial = () => `<div class="page">
    <div class="sec pad-top">
      <h2 class="page-h2">图文教程</h2>
      <p class="page-p">一步一步照着做，不会就点“念给我听”。</p>
    </div>
    <button class="huge-voice small" data-act="tut-speak" data-i="0">
      <span class="hv-mic">${ICON.mic}</span>
      <span class="hv-text"><b>念给我听</b><i>从第一步开始念</i></span>
    </button>

    ${TUTORIAL.map((s, i) => `
      <div class="tut-item">
        <img class="tut-img" src="${s.img}" alt="${esc(s.t)}">
        <div class="tut-body">
          <div class="tut-t">${esc(s.t)}</div>
          <div class="tut-d">${esc(s.d)}</div>
          <button class="tut-play" data-act="tut-speak" data-i="${i}">念这一步</button>
        </div>
      </div>`).join('')}

    <div class="page-foot">截图取自本机演示，内容为虚构数据</div>
  </div>`;

  // ---------------- 设备自检 ----------------
  PAGES.check = () => `<div class="page">
    <div class="sec pad-top">
      <h2 class="page-h2">设备自检</h2>
      <p class="page-p">看看这台手机能不能用摄像头、麦克风和语音播报。</p>
    </div>
    <div class="card list" id="checkList">
      ${[
        ['ckSec', '访问方式'],
        ['ckCam', '摄像头（人脸核验 / 视频通话）'],
        ['ckMic', '麦克风（说话办事）'],
        ['ckTts', '语音播报（念结果给您听）'],
        ['ckAsr', '语音识别（把话变成字）'],
      ].map(([id, name]) => `
        <div class="check-row" id="${id}">
          <span class="ck-name">${name}</span>
          <span class="ck-val">检测中…</span>
        </div>`).join('')}
    </div>
    <div class="tips" id="checkTip">正在检测，请允许浏览器弹出的摄像头/麦克风授权。</div>
    <div class="sec">
      <button class="btn btn-primary btn-block big" data-act="check-again">重新检测</button>
    </div>
  </div>`;

  MOUNT.check = () => { runChecks(); };

  function setCheck(id, ok, text, detail) {
    const el = document.getElementById(id);
    if (!el) return;
    el.className = 'check-row ' + (ok === null ? '' : ok ? 'ok' : 'bad');
    el.querySelector('.ck-val').textContent = text;
    if (detail) el.setAttribute('data-detail', detail);
  }

  async function runChecks() {
    const secure = location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname);
    setCheck('ckSec', secure, secure ? '正常（https / localhost）' : '受限（file:// 可能用不了摄像头）');

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCheck('ckCam', false, '不支持');
      setCheck('ckMic', false, '不支持');
    } else {
      const guard = (pr) => Promise.race([pr, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 2500))]);
      try {
        const s = await guard(navigator.mediaDevices.getUserMedia({ video: true }));
        s.getTracks().forEach((t) => t.stop());
        setCheck('ckCam', true, '可用');
      } catch (e) {
        setCheck('ckCam', false, e.message === 'timeout' ? '未响应（可能被浏览器拦住）' : '不可用（未授权或没有摄像头）');
      }
      try {
        const s2 = await guard(navigator.mediaDevices.getUserMedia({ audio: true }));
        s2.getTracks().forEach((t) => t.stop());
        setCheck('ckMic', true, '可用');
      } catch (e) {
        setCheck('ckMic', false, e.message === 'timeout' ? '未响应（可能被浏览器拦住）' : '不可用（未授权或没有麦克风）');
      }
    }

    const hasTts = !!(window.speechSynthesis && window.SpeechSynthesisUtterance);
    let zhVoice = false;
    if (hasTts) {
      const vs = window.speechSynthesis.getVoices() || [];
      zhVoice = vs.some((v) => /zh|Chinese/i.test(v.lang));
    }
    setCheck('ckTts', hasTts, hasTts ? (zhVoice ? '可用（有中文音色）' : '可用（未装中文音色）') : '不支持');

    const hasAsr = !!('webkitSpeechRecognition' in window || 'SpeechRecognition' in window);
    setCheck('ckAsr', hasAsr, hasAsr ? '浏览器自带（需联网，离线会降级）' : '不支持，使用演示识别');

    const tip = document.getElementById('checkTip');
    if (tip) {
      const camOk = (document.getElementById('ckCam') || {}).className.indexOf('ok') >= 0;
      const micOk = (document.getElementById('ckMic') || {}).className.indexOf('ok') >= 0;
      if (!secure) {
        tip.textContent = '结论：用 file:// 打开时浏览器会禁用摄像头，请用 http://localhost:8011 或 https 地址打开。';
      } else if (camOk && micOk) {
        tip.textContent = '结论：摄像头和麦克风都可用。语音识别需要联网，离线时用演示语料代替；语音播报用本机音色。';
      } else {
        tip.textContent = '结论：' + (!camOk ? '摄像头被浏览器拦住（人脸核验会改用模拟画面）；' : '') +
          (!micOk ? '麦克风被拦住（仍可用打字办事）；' : '') +
          '点地址栏的权限图标允许后，再点“重新检测”。';
      }
    }
  }

  // ---------------- 业务动作 ----------------
  // ---------------- 业务动作 ----------------
  // 事项 → V2.2 服务编码
  const SVC_CODE = { clinic: 'CLINIC', family: 'FAMILY', cert: 'CERT', policy: 'POLICY', rescue: 'RESCUE' };
  // 高龄补贴（task）单独走 SUBSIDY
  const CODE_OF_SVC = { clinic: 'CLINIC', family: 'FAMILY', cert: 'CERT', policy: 'POLICY', rescue: 'RESCUE', subsidy: 'SUBSIDY' };

  // 六类服务 → 事项分类编码
  const CATEGORY_OF_ENTRY = { clinic: 'health', cert: 'social', medical: 'medical', subsidy: 'civil', agri: 'life', industry: 'general' };

  async function serviceEntry(svc) {
    if (svc === 'policy') return go('policyList');
    if (svc === 'rescue') return go('rescue');

    // 有真实后端时：六类入口统一走事项目录
    if (CATEGORY_OF_ENTRY[svc] && API.getV2Token()) {
      return go('catalog', { category: CATEGORY_OF_ENTRY[svc] });
    }
    if (svc === 'cert' && !API.getV2Token()) return go('certIdentity');

    const code = SVC_CODE[svc];
    if (!code || !API.getV2Token()) {
      // 未接真实后端时回落到原交互（仅演示）
      if (svc === 'clinic' || svc === 'family') return go('pick', { kind: svc });
      return go('certIdentity');
    }

    const source = route;
    loading(true, '正在找对应的人…');
    try {
      const r = await API.resolveContacts(code);
      if (route !== source) return;
      loading(false);
      if (r && r.mode === 'broadcast' && r.hotline) return go('rescue');

      const list = (r && r.candidates) || [];
      if (!list.length) {
        const msg = r.fallback === 'queue' ? '医生都在忙，已为您排候诊'
          : r.fallback === 'dispatch_queue' ? '暂无对应负责人，已转村委待分派'
            : '暂时没有可联系的人';
        toast(msg);
        if (r.fallback === 'queue') {
          try { const q = await API.queueConsult(); toast('候诊号 ' + q.position + '，请稍等'); } catch (e) { /* ignore */ }
        }
        return;
      }

      S.pick = { svc, code, list, note: r.note || '' };
      go('pick', { kind: svc, mode: 'v2' });
    } catch (e) {
      if (route !== source) return;
      loading(false);
      toast('连接办理服务失败：' + ((e && e.message) || '未知错误'));
    }
  }

  /** 统一创建工单：真实业务失败必须显式报错，绝不落本地假订单 */
  async function createOrderSafe(payload) {
    try {
      const r = await API.call('orderCreate', payload);
      if (r && r.code === 0 && r.data && r.data.no) return r;
      throw new Error('后端未返回工单号');
    } catch (e) {
      const why = e && e.kind === 'NET' ? '连不上办理服务' : (e && e.message) || '办理失败';
      toast('工单未创建：' + why);
      return null;
    }
  }

  async function startCall(type, peer) {
    if (!type || type === 'undefined') type = 'family';
    if (type === 'rescue' && S.role === 'elder') return startRescue();
    if (type === 'clinic' && API.getV2Token()) {
      if (S.role === 'elder') go('consult');
      else if (S.role === 'family') go('familyHome');
      else if (['doctor','village'].includes(S.role)) go('consultList');
      else toast('请从医生交接的护理任务查看处方提醒');
      return;
    }
    if (startingCall) return;              // 防重入：连点不会产生多条会话
    startingCall = true;
    // 上一通还没结束，先结束它，避免遗留 calling 会话
    if (callState && callState.sessionId && callState.status !== 'idle') {
      const old = callState.sessionId;
      callState = CALL_IDLE();
      try { await API.endCall(old); } catch (e) { /* ignore */ }
    }
    loading(true, '正在发出邀请…');

    // 联系人只能来自"该服务的匹配结果"，不能取数组第一个元素或上一次的对象
    let picked = peer || null;
    let sessionId = null;
    let gateway = 'not_configured';

    if (API.getV2Token() && SVC_OF_CALL[type]) {
      try {
        const r = await API.resolveContacts(SVC_OF_CALL[type]);
        const list = (r && r.candidates) || [];
        if (!picked) picked = list[0] || null;
        if (!picked) {
          loading(false);
          toast(type === 'clinic' ? '医生都在忙，已为您排候诊' : '暂时没有可联系的人');
          if (type === 'clinic') { try { await API.queueConsult(); } catch (e) { /* ignore */ } }
          return;
        }
        const callRes = await API.startCall(picked.type || 'family', picked.id);
        sessionId = callRes.sessionId;
        gateway = callRes.gateway;
      } catch (e) {
        loading(false);
        toast('发起失败：' + ((e && e.message) || '未知错误'));
        startingCall = false;
          startingCall = false;
        return;
      }
    } else {
      if (!picked) {
        const base = (CONTACTS[type] || CONTACTS.family)[0];
        picked = { name: base.name, role: base.role, scene: base.scene };
      }
    }

    loading(false);
    callState = {
      type, peer: picked, sessionId, gateway,
      started: 0, muted: false, camOn: true,
      connected: false,          // 只有对方接听后才置 true
      status: 'calling',
    };
    go('call');
    startingCall = false;
    const svc = type === 'clinic' ? 'clinic' : type === 'rescue' ? 'rescue' : type === 'village' ? 'cert' : 'family';
    const o = await createOrderSafe({ elderId: S.elder.id, svc, channel: '小程序 · 语音' });
    if (o && o.data) syncOrder(o.data);
  }

  // ---------------- 办事清单执行 ----------------
  const QUERY_ROWS = {
    record: [['今年认证', '已认证（2026-04-11）'], ['下次到期', '2027-04-11'], ['认证机构', '宝塔区人社局']],
    reimburse: [['最近一次报销', '2026-08-12 已到账'], ['报销金额', '1286.40 元'], ['经办机构', '宝塔区医保局']],
    farm: [['耕地地力保护补贴', '2026-08-28 已发放 642.00 元'], ['苹果产业奖补', '审核中'], ['发放账户', '一卡通 ****8821']],
  };

  async function runTask(id) {
    const item = D.tasks.find((x) => x.id === id);
    if (!item) return;

    if (item.type === 'query') {
      loading(true, '正在查…');
      await new Promise((r) => setTimeout(r, 800));
      loading(false);
      const rows = QUERY_ROWS[item.id] || [['查询结果', '暂时没有记录，村里会帮您核实']];
      taskResult = { kind: 'query', item, rows };
      go('taskResult');
      speakTask(taskResult);
      return;
    }

    loading(true, '正在提交给村里…');
    const o = await createOrderSafe({
      elderId: S.elder.id,
      svc: 'task',
      type: item.name,
      channel: '小程序 · 办事清单',
    });
    loading(false);
    if (!o) return;
    syncOrder(o.data);
    taskResult = { kind: 'apply', item, no: o.data.no, operator: '村委 · 王会计', when: '2 小时内联系您' };
    go('taskResult');
    speakTask(taskResult);
  }

  function speakTask(r) {
    if (!r) return;
    if (r.kind === 'query') {
      speak(r.item.name + '。' + r.rows.map((x) => x[0] + '，' + x[1]).join('。'));
    } else {
      speak('您要办的' + r.item.name + '，村里已经收到了，办事编号' + r.no + '，办好了会打电话告诉您。');
    }
  }

  function readPhotoBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',', 2)[1]);
      reader.onerror = () => reject(new Error('无法读取照片'));
      reader.readAsDataURL(file);
    });
  }

  async function openOrderEvidence(id, current) {
    const blob = await API.evidenceFile(id);
    if (route !== current) return;
    const url = URL.createObjectURL(blob);
    const dialog = document.createElement('dialog');
    dialog.className = 'vg-file-dialog';
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '关闭原件';
    close.className = 'mini-btn';
    close.onclick = () => dialog.close();
    dialog.append(close);
    if (['image/jpeg','image/png','image/webp'].includes(blob.type)) {
      const preview = document.createElement('img');
      preview.src = url;
      preview.alt = '工单材料原件';
      dialog.append(preview);
    } else {
      const link = document.createElement('a');
      link.textContent = '下载原件';
      link.href = url;
      link.download = '工单原件.pdf';
      dialog.append(link);
    }
    dialog.addEventListener('close', () => { dialog.remove(); URL.revokeObjectURL(url); }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
  }

  const consultPhotoTypes = ['image/jpeg', 'image/png'];
  function canImportConsultPhoto(file) {
    return consultPhotoTypes.includes(file.type) && file.size <= 12 * 1024 * 1024;
  }

  async function prepareConsultPhoto(file) {
    if (!canImportConsultPhoto(file)) throw new Error('请选择 12 MB 以内的 JPG 或 PNG 照片');
    if (file.size <= 768 * 1024) return { mime: file.type, dataBase64: await readPhotoBase64(file) };
    let bitmap;
    try { bitmap = await createImageBitmap(file); }
    catch { throw new Error('无法读取这张照片，请重新选择'); }
    try {
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 1100 / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      context.fillStyle = 'white';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const photo = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.82));
      if (!photo || photo.size > 768 * 1024) throw new Error('照片缩小后仍太大，请裁剪后再上传');
      return { mime: photo.type, dataBase64: await readPhotoBase64(photo) };
    } finally {
      bitmap.close();
    }
  }

  function dictateConsultQuestion(button) {
    const form = button.form;
    const message = form.querySelector('[data-speech-note]');
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      message.textContent = '当前浏览器不支持语音识别，可用手机键盘的语音输入或直接填写。';
      return;
    }
    const speech = new Recognition();
    speech.lang = 'zh-CN';
    speech.onresult = (event) => {
      const field = form.elements.symptom;
      field.value = [field.value.trim(), event.results[0][0].transcript].filter(Boolean).join('，').slice(0, 1000);
      message.textContent = '已写入问题，请检查识别结果。';
    };
    speech.onerror = () => { message.textContent = '语音识别未成功，请检查麦克风权限，或直接填写。'; };
    const listening = '正在听。浏览器语音识别可能联网。';
    speech.onend = () => {
      button.disabled = false;
      if (message.textContent === listening) message.textContent = '未识别到文字，可重试或直接填写。';
    };
    try {
      speech.start();
      button.disabled = true;
      message.textContent = listening;
    } catch {
      message.textContent = '暂时无法启动语音识别，可直接填写。';
    }
  }

  document.addEventListener('change', (event) => {
    const input = event.target;
    if (!input.matches('[data-care-form="consult-create"] input[name="photo"]')) return;
    const file = input.files[0];
    const note = input.form.querySelector('[data-photo-note]');
    note.textContent = file ? '已选择 ' + file.name : '可添加一张 JPG 或 PNG，上传前会自动缩小。';
    if (file && !canImportConsultPhoto(file)) {
      input.value = '';
      note.textContent = '请选择 12 MB 以内的 JPG 或 PNG 照片。';
    }
  });

  document.addEventListener('submit', async (event) => {
    const form = event.target;
    if (form.dataset.villageForm) {
      event.preventDefault();
      const params = Object.fromEntries([...new FormData(form)].filter(([, value]) => String(value).trim()));
      if (params.since && params.until && params.since > params.until) { toast('开始日期不能晚于结束日期'); return; }
      if (routeHash(route) === routeHash({ name: route.name, params })) MOUNT[route.name]();
      else go(route.name, params, { replace: true });
      return;
    }
    if (form.dataset.careForm) {
      event.preventDefault();
      const current = route;
      const fields = new FormData(form);
      const button = form.querySelector('[type="submit"]');
      button.disabled = true;
      try {
        switch (form.dataset.careForm) {
          case 'office-handoff': {
            const decision = fields.get('decision');
            const reason = String(fields.get('reason') || '').trim();
            if (decision==='return' && !reason) throw new Error('请填写退回理由');
            if (!window.confirm(decision==='accept'?'确认接收这张工单？':'确认退回这张工单？')) break;
            await API.decideHandoff(form.dataset.no,form.dataset.id,decision,reason);
            if (route===current) {
              if (decision==='accept') go('orderDetail',{no:form.dataset.no});
              else MOUNT.officeHome();
              toast(decision==='accept'?'已签收':'已退回');
            }
            break;
          }
          case 'care-checkin': {
            const result = await API.recordCheckin(fields.get('note'));
            if (route===current) go('checkinRecord',{id:result.id});
            break;
          }
          case 'policy-send': {
            if (!window.confirm('确认已核对政策出处，并发送给所选村民？')) break;
            form.dataset.requestKey ||= crypto.randomUUID();
            const result = await API.sendPolicy({ ...Object.fromEntries(fields),elderId:current.params.elderId,requestKey:form.dataset.requestKey });
            if (route===current) go('policyNotice',{id:result.id});
            break;
          }
          case 'policy-read':
            await API.markPolicyRead(current.params.id);
            if (route===current) { MOUNT.policyNotice(); toast('已登记查看'); }
            break;
          case 'policy-followup':
            await API.followUpPolicy(current.params.id,fields.get('note'));
            if (route===current) { MOUNT.policyNotice(); toast('已登记回访'); }
            break;
          case 'nursing-plan': {
            const created = await API.createCarePlan({
              appointmentNo:current.params.no, nurseId:fields.get('nurseId'), suggestion:fields.get('suggestion'),
              dates:fields.getAll('dates').filter(Boolean), checklist:String(fields.get('checklist')).split(/\r?\n/),
            });
            if (route === current) go('careTask',{id:created.tasks[0]});
            break;
          }
          case 'nursing-transition':
            await API.transitionCareTask(current.params.id,{
              action:fields.get('action'), note:fields.get('note'), checked:fields.getAll('checked').map(Number),
            });
            if (route === current) { MOUNT.careTask(); toast('护理记录已更新'); }
            break;
          case 'doctor-slot-date':
            go('doctorSlots',{date:fields.get('date')},{replace:true});
            break;
          case 'doctor-slot-publish':
            await API.publishConsultSlot(Object.fromEntries(fields));
            if (route===current) { MOUNT.doctorSlots(); toast('时段已保存'); }
            break;
          case 'health-followup-plan': {
            const record = await API.scheduleHealthFollowup({appointmentNo:current.params.no,...Object.fromEntries(fields)});
            if (route===current) go('followupDetail',{id:record.id});
            break;
          }
          case 'health-followup-complete':
            await API.completeHealthFollowup(current.params.id,Object.fromEntries(fields));
            if (route===current) { MOUNT.followupDetail(); toast('随访结果已保存'); }
            break;
          case 'family-link-issue': {
            const invite = await API.createFamilyInvite(fields.get('relation'));
            if (route === current) { S.familyInviteCode = invite.code; MOUNT.familyLinks(); }
            break;
          }
          case 'family-link-claim':
            await API.claimFamilyInvite(fields.get('code'));
            if (route === current) { MOUNT.familyLinks(); toast('已提交，请等待老人确认关系'); }
            break;
          case 'family-auth-apply':
            await API.requestAuthorization({ elderId:fields.get('elderId'), scopes:[fields.get('scope')], note:fields.get('note') });
            if (route === current) { go('authRequests'); toast('已提交授权申请'); }
            break;
          case 'village-simple-apply': {
            const elderId = applicationElderId();
            const note = String(fields.get('note') || '').trim();
            if (!elderId || !note) throw new Error('请先选择村民并登记确认方式');
            const key = applicationKey();
            const signature = note;
            let saved = applicationRequests.get(key);
            if (!saved || saved.signature !== signature) {
              saved = { signature, key: crypto.randomUUID() };
              applicationRequests.set(key,saved);
            }
            const item = await API.catalogItem(current.params.code);
            if (route !== current) return;
            const created = await API.submitItem(item,elderId,saved.key,undefined,note);
            if (route === current) go('orderDetail',{no:created.orderNo},{replace:true});
            applicationRequests.delete(key);
            break;
          }
          case 'village-material-upload': {
            const file = fields.get('file');
            if (!file?.size || file.size > 1024 * 1024) throw new Error('请选择 1 MB 以内的材料原件');
            const data = await readPhotoBase64(file);
            if (route !== current) return;
            await API.uploadEvidence(current.params.no,fields.get('material'),file.type,data,fields.get('requestItemId') || undefined);
            if (route === current) { MOUNT.materialReview(); toast('已登记材料，等待核验'); }
            break;
          }
          case 'emergency-coordinate': {
            const result = await API.coordinateEmergency(current.params.id, Object.fromEntries(fields));
            if (route === current) { MOUNT.emergencyDetail(); toast(result.queued ? '已登记，并加入站内协作队列' : '已保存处理记录'); }
            break;
          }
          case 'emergency-close':
            if (!window.confirm('确认已记录实际回访情况，并结案？')) break;
            await API.followUpEmergency(current.params.id, fields.get('note'));
            if (route === current) { MOUNT.emergencyDetail(); toast('已登记回访并结案'); }
            break;
          case 'village-assign':
            await API.assignOrder(current.params.no, Object.fromEntries(fields));
            if (route === current) { MOUNT.progress(); toast('已登记分派'); }
            break;
          case 'village-register-receipt': {
            const { file, ...receipt } = Object.fromEntries(fields);
            if (!file.size || file.size > 1024 * 1024) throw new Error('请选择不超过 1 MB 的回执原件');
            const encoded = await readPhotoBase64(file);
            if (route !== current) return;
            const uploaded = await API.uploadEvidence(current.params.no, '主管部门回执', file.type, encoded, undefined, 'receipt');
            await API.addReceipt(current.params.no, { ...receipt, evidenceId: uploaded.id || uploaded.evidenceId });
            if (route === current) { MOUNT.progress(); toast('已登记回执，等待核验'); }
            break;
          }
          case 'village-verify-receipt':
            await API.verifyReceipt(form.dataset.id, fields.get('note'));
            if (route === current) { MOUNT.progress(); toast('已记录回执核验'); }
            break;
          case 'consult-reschedule-date':
            go('consultReschedule', { no: current.params.no, date: fields.get('date') }, { replace: true });
            break;
          case 'consult-reschedule':
            await API.consultReschedule(current.params.no, Object.fromEntries(fields));
            if (route === current) { back(); toast('已更换时段，等待确认'); }
            break;
          case 'request-materials': {
            const missing = fields.get('missing').split(/\r?\n/).map(name => name.trim()).filter(Boolean);
            await API.requestOrderMaterials(current.params.no, { missing });
            if (route === current) { MOUNT.progress(); toast('已登记补件要求'); }
            break;
          }
          case 'order-handoff': {
            await API.createHandoff(current.params.no, { toOrg: fields.get('toOrg'), note: fields.get('note') });
            if (route === current) { MOUNT.progress(); toast('已转交，等待接收机构签收'); }
            break;
          }
          case 'demo-filter':
            go('demoConsole', Object.fromEntries(fields), { replace: true });
            break;
          case 'care-team-assign': {
            const [serviceRole, staffId] = String(fields.get('member')).split(':');
            await API.assignCareTeam(current.params.id, { serviceRole, staffId, reason: fields.get('reason') });
            if (route === current) { await MOUNT.residentDetail(); toast('责任团队已更新'); }
            break;
          }
          case 'consult-slots': go('consult', { ...current.params, doctorId: fields.get('doctorId'), date: fields.get('date') }); break;
          case 'consult-create': {
            const { photo: file, ...payload } = Object.fromEntries(fields);
            if (file?.size) payload.photo = await prepareConsultPhoto(file);
            if (route !== current) return;
            const result = await API.consultCreate({ ...payload, elderId: current.params.elderId });
            if (route === current) go('consultDetail', { no: result.appointmentNo }, { replace: true });
            break;
          }
          case 'consult-complete':
            await API.consultComplete(current.params.no, Object.fromEntries(fields));
            if (route === current) await MOUNT.consultDetail();
            break;
          case 'medication-time':
            await API.setMedicationReminder(form.dataset.no, { time: fields.get('time') });
            if (route === current) await MOUNT.medication();
            break;
          case 'avatar': {
            const file = fields.get('file');
            if (!file?.size || file.size > 250 * 1024) throw new Error('请选择 250KB 以内的照片');
            const dataBase64 = await readPhotoBase64(file);
            if (route !== current) return;
            await API.saveElderAvatar({ mime: file.type, dataBase64 });
            if (route === current) { await MOUNT.avatarEdit(); toast('头像已保存'); }
            break;
          }
        }
      } catch (e) { if (route === current) toast(e.message); }
      finally { button.disabled = false; }
      return;
    }
    if (route.name === 'progress' && form.matches('.supplement-form')) {
      event.preventDefault();
      const current = route;
      const file = form.elements.file.files[0];
      if (!file || file.size > 1024 * 1024) { toast('请选择不超过 1MB 的材料文件'); return; }
      const button = form.querySelector('[type="submit"]');
      button.disabled = true;
      try {
        const encoded = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(',', 2)[1]);
          reader.onerror = () => reject(new Error('无法读取材料文件'));
          reader.readAsDataURL(file);
        });
        if (route !== current) return;
        await API.uploadEvidence(current.params.no, form.dataset.material, file.type, encoded, form.dataset.id);
        if (route !== current) return;
        await MOUNT.progress();
        toast('已补交材料，等待核验');
      } catch (e) {
        if (route === current) toast(e.message);
      } finally {
        button.disabled = false;
      }
      return;
    }
    if (route.name === 'familyPermissions' && form.matches('.grant-form')) {
      event.preventDefault();
      const current = route;
      const grant = S.permissionsView?.items?.find((item) => item.id === form.dataset.grantId);
      if (!grant?.canEdit) return;
      const fields = new FormData(form);
      const button = form.querySelector('[type="submit"]');
      button.disabled = true;
      try {
        const scopes = [...fields.getAll('scopes'), ...grant.scopes.filter((scope) => !Object.hasOwn(S.permissionsView.labels, scope))];
        if (!scopes.length) throw new Error('请选择允许办理的范围');
        await API.saveAuthorization({ elderId: grant.elderId, userId: grant.userId, scopes, days: Number(fields.get('days')) });
        if (route !== current) return;
        await MOUNT.familyPermissions();
        toast('已保存授权');
      } catch (e) {
        if (route === current) toast(e.message);
      } finally {
        button.disabled = false;
      }
      return;
    }
    if (form.id !== 'itemApplication' || route.name !== 'itemApply') return;
    event.preventDefault();
    const current = route;
    const draftKey = applicationKey();
    const item = S.itemDetail;
    if (item?.code !== current.params.code || !item.workflow?.length || !API.getV2Token()) {
      toast('事项未加载，请返回详情页重试');
      return;
    }
    let application;
    try {
      application = window.XQB_SERVICE_FORMS.read(item.code, form);
    } catch (e) {
      toast(e.message);
      return;
    }
    saveApplicationDraft();
    const fingerprint = JSON.stringify(application);
    let request = applicationRequests.get(draftKey);
    if (request?.pending) return;
    if (!request || request.fingerprint !== fingerprint) {
      const random = Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16).padStart(8, '0')).join('');
      request = { key: 'WEB-' + random, fingerprint };
      applicationRequests.set(draftKey, request);
    }
    request.pending = true;
    form.querySelector('[type="submit"]').disabled = true;
    loading(true, '正在提交申请…');
    try {
      const elderId = applicationElderId();
      if (!elderId) throw new Error('请从家属授权页选择要代办的老人');
      const consent = form.elements.assistanceConsent?.value.trim();
      if (S.role === 'village' && !consent) throw new Error('请登记村民确认方式');
      const created = await API.submitItem(item, elderId, request.key, application, consent);
      if (!created?.orderNo) throw new Error('未收到工单编号，请重试');
      if (route === current) {
        go('orderDetail', { no: created.orderNo }, { replace: true });
        toast('申请已登记，可在我的办理查看');
      }
      applicationDrafts.delete(draftKey);
      applicationRequests.delete(draftKey);
    } catch (e) {
      if (route === current) toast('提交失败：' + (e.message || '请稍后重试'));
    } finally {
      request.pending = false;
      if (route.name === 'itemApply' && applicationKey() === draftKey) {
        const button = $('#itemApplication [type="submit"]');
        if (button) button.disabled = false;
        loading(false);
      }
    }
  });

  // ---------------- 事件 ----------------
  document.addEventListener('click', async (ev) => {
    const t = ev.target.closest('[data-act]');
    if (!t) return;
    const act = t.dataset.act;

    switch (act) {
      case 'back': back(); return;
      case 'tab': switchTab(t.dataset.tab); return;
      case 'village-nav': go(t.dataset.to, Object.fromEntries(new URLSearchParams(t.dataset.vquery))); return;
      case 'village-refresh': MOUNT[route.name]?.(); return;
      case 'rescue-start': await startRescue(); return;
      case 'emergency-ack': {
        const current = route;
        t.disabled = true;
        try {
          await API.ackEmergency(current.params.id);
          if (route === current) { MOUNT.emergencyDetail(); toast('已登记响应'); }
        } catch (error) { if (route === current) toast(error.message); }
        finally { t.disabled = false; }
        return;
      }
      case 'open-order-evidence':
      case 'village-verify-material':
      case 'village-finish-materials':
      case 'village-close-order':
      case 'village-cancel-consult': {
        const current = route;
        const action = t.dataset.act;
        t.disabled = true;
        try {
          if (action === 'open-order-evidence') { await openOrderEvidence(t.dataset.id, current); return; }
          if (action === 'village-verify-material') {
            if (!window.confirm('确认已核对这份材料原件？')) return;
            await API.verifyEvidence(t.dataset.id);
          } else if (action === 'village-finish-materials') {
            await API.finishOrderMaterials(current.params.no);
          } else if (action === 'village-close-order') {
            if (!window.confirm('确认按照已核验的主管部门回执结束该工单？')) return;
            const receipt = S.progress.receipts.findLast(r => r.verified && ['success','failed'].includes(r.result));
            await API.completeOrder(current.params.no, { businessConclusion: receipt.result, evidenceId: receipt.evidenceId, resultSource: 'official' });
          } else {
            if (!window.confirm('确认取消这次预约？原时段将释放给其他村民。')) return;
            await API.consultCancel(current.params.no);
          }
          if (route === current) { MOUNT[current.name](); toast('已保存办理结果'); }
        } catch (error) { if (route === current) toast(error.message); }
        finally { t.disabled = false; }
        return;
      }
      case 'village-font': {
        S.fs = Number(t.dataset.size);
        S.big = S.fs > 0;
        localStorage.setItem('xqban.fs', String(S.fs));
        render({ mountPage: false });
        return;
      }
      case 'go': {
        if (t.dataset.to === 'rescue') buzz([30, 60, 30]);
        go(t.dataset.to, t.dataset.no ? { no: t.dataset.no } : {});
        return;
      }
      case 'role': setRole(t.dataset.role); return;
      case 'elder-service': {
        const params = {};
        if (t.dataset.elderId) params.elderId = t.dataset.elderId;
        if (t.dataset.category) params.category = t.dataset.category;
        go(t.dataset.to, params);
        return;
      }
      case 'consult-detail': go('consultDetail', { no: t.dataset.no }); return;
      case 'accept-village-order': {
        const current = route;
        t.disabled = true;
        try {
          await API.acceptOrder(t.dataset.no);
          if (route === current) { MOUNT.progress(); toast('已受理并指派给您'); }
        } catch (e) { if (route === current) toast(e.message); }
        finally { t.disabled = false; }
        return;
      }
      case 'consult-history': go('consultList', { view: 'history' }); return;
      case 'consult-pending': go('consultList', { view: 'pending' }); return;
      case 'nurse-history': go('medication', { view: 'history' }); return;
      case 'care-order-filter': go(route.name, { filter: t.dataset.filter }, { replace: true }); return;
      case 'care-order-page': go(route.name, { ...route.params, page: t.dataset.page }, { replace: true }); return;
      case 'family-focus':
        S.familyElderId = t.dataset.elderId;
        go('familyHome', { elderId: t.dataset.elderId }, { replace: true });
        return;
      case 'auth-need':
        go('authNeed', { elderId: t.dataset.elderId || S.familyElderId, scope: t.dataset.scope || 'CONSULT_ASSIST' });
        return;
      case 'auth-request': {
        t.disabled = true;
        try {
          await API.requestAuthorization({
            elderId: t.dataset.elderId || S.familyElderId,
            scopes: [t.dataset.scope || 'CONSULT_ASSIST'],
            note: '家属通过乡亲办申请代办授权',
          });
          toast('已向老人发送授权申请');
          go('workMessages');
        } catch (e) { toast(e.message); }
        finally { t.disabled = false; }
        return;
      }
      case 'auth-decide': {
        t.disabled = true;
        try {
          await API.decideAuthorizationRequest(t.dataset.id, t.dataset.decision);
          toast(t.dataset.decision === 'reject' ? '已拒绝该申请' : '已同意授权');
          await MOUNT.authRequests();
        } catch (e) { toast(e.message); }
        finally { t.disabled = false; }
        return;
      }
      case 'demo-switch': {
        if (!S.demoEnabled) return;
        t.disabled = true;
        try {
          const user = await API.switchDemoUser(t.dataset.userId);
          if (!user || !Object.hasOwn(ROLES, user.role)) return;
          S.role = user.role;
          S.elder = D.elders.find(e => e.id === user.elderId) || D.hero;
          S.rescueState = null;
          S.ownOrders = null;
          S.familyView = null;
          S.familyElderId = null;
          S.familyInviteCode = null;
          S.familyList = [];
          applicationDrafts.clear();
          applicationRequests.clear();
          sessionStorage.setItem('xqban.role', user.role);
          session = { token: 'demo', user: { name: user.name, role: user.role, elderId: user.elderId, accountId: user.id } };
          localStorage.setItem(LS_SESSION, JSON.stringify(session));
          const pageUrl = new URL(location.href);
          for (const key of ['demo','role','p','id','no']) pageUrl.searchParams.delete(key);
          history.replaceState({}, '', pageUrl);
          if (rolePick) rolePick.value = user.role;
          go(defaultRoute().name, {}, { resetHistory: true });
          toast('已切换为 ' + user.name);
        } catch (e) { toast(e.message); }
        finally { t.disabled = false; }
        return;
      }
      case 'save-visit-place': {
        const input = t.form.elements.visitPlace;
        const name = input.value.trim();
        if (!name || name.length > 100) { input.focus(); toast('请填写就医机构名称'); return; }
        try {
          const places = readVisitPlaces();
          sessionStorage.setItem(recentVisitPlaces(), JSON.stringify([name, ...places.filter(value => value !== name)].slice(0, 8)));
          const options = t.form.querySelector('datalist');
          if (![...options.options].some(option => option.value === name)) options.append(new Option(name, name));
          toast('已添加到本次会话的常用机构');
        } catch { toast('浏览器暂时无法保存常用机构'); }
        return;
      }
      case 'family-link-decide': {
        const current = route;
        t.disabled = true;
        try {
          await API.decideFamilyLink(t.dataset.id,t.dataset.choice);
          if (route === current) { MOUNT.familyLinks(); toast('已保存关系决定'); }
        } catch (error) { if (route === current) toast(error.message); }
        finally { t.disabled = false; }
        return;
      }
      case 'retry-weather': await MOUNT.weather(); return;
      case 'confirm-consult':
      case 'medication-done': {
        const current = route;
        t.disabled = true;
        try {
          if (act === 'confirm-consult') await API.consultConfirm(current.params.no);
          else await API.setMedicationReminder(t.dataset.no, { reminded: true });
          if (route === current) await MOUNT[current.name]();
        } catch (e) { if (route === current) toast(e.message); }
        finally { t.disabled = false; }
        return;
      }
      case 'login-tab': S.loginTab = t.dataset.tab; render(); return;
      case 'ss-submit': {
        const name = (($('#ssName') || {}).value || '').trim();
        const phone = (($('#ssPhone') || {}).value || '').trim();
        const way = (($('#ssWay') || {}).value) || 'self';
        const note = (($('#ssNote') || {}).value || '').trim();
        if (!name) { toast('请填写申请人姓名'); return; }
        if (!/^1[3-9]\d{9}$/.test(phone)) { toast('请填写正确的联系电话'); return; }
        loading(true, '提交中…');
        (async () => {
          try {
            const r = await API.call('orderCreate', { elderId: (S.elder && S.elder.id) || 'SQ1001', svc: 'cert' });
            const o = (r && r.data) || {};
            S.ssSub = { order: { no: o.no || o.orderNo || '', state: o.state || o.platformState || 'pending_accept' }, way, note, phone };
            loading(false);
            toast('已提交，等待村委受理');
            render();
          } catch (e) {
            loading(false);
            toast('提交失败：' + ((e && e.message) || '请稍后重试'));
          }
        })();
        return;
      }
      case 'item': dispatchItem(t.dataset.code); return;
      case 'service': serviceEntry(t.dataset.svc); return;
      case 'family-service': {
        go('catalog', { category: CATEGORY_OF_ENTRY[t.dataset.svc], elderId: t.dataset.elderId });
        return;
      }
      case 'revoke-authorization': {
        const current = route;
        t.disabled = true;
        try {
          await API.revokeAuthorization(t.dataset.id);
          if (route === current) await MOUNT.familyPermissions();
        } catch (e) { if (route === current) toast(e.message); }
        finally { t.disabled = false; }
        return;
      }
      case 'confirm-order-result': {
        const current = route;
        t.disabled = true;
        try {
          await API.confirmOrderResult(t.dataset.no);
          if (route === current) await MOUNT.orderDetail();
        } catch (e) { if (route === current) toast(e.message); }
        finally { t.disabled = false; }
        return;
      }
      case 'voice': voiceState = { phase: 'listen', result: null, mode: 'voice', typed: '' }; go('voice'); return;
      case 'voice-text': voiceState = { phase: 'text', result: null, mode: 'text', typed: voiceState.typed || '' }; render(); return;
      case 'fill-text': {
        const ta = $('#voiceText');
        if (ta) { ta.value = t.dataset.t; ta.focus(); }
        return;
      }
      case 'text-submit': {
        const ta = $('#voiceText');
        const txt = ta ? ta.value.trim() : '';
        if (!txt) { toast('写两个字也行，比如“认证”'); return; }
        voiceState.typed = txt;
        runAsr(null, txt);
        return;
      }
      case 'task': go('task', { id: t.dataset.id }); return;
      case 'task-run': runTask(t.dataset.id); return;
      case 'speak-task': if (taskResult) speakTask(taskResult); return;
      case 'vn-exit': exitVoiceNav(); return;
      case 'voice-nav': navState = { running: false, listening: false, heard: '', hint: '', queue: 0, note: '' }; go('voiceNav'); return;
      case 'tut-speak': {
        const s = TUTORIAL[Number(t.dataset.i) || 0];
        if (s) speak(s.t + '。' + s.d);
        return;
      }
      case 'check-again': runChecks(); return;
      case 'open-more': $('#phoneMore')?.showModal(); return;
      case 'close-more': $('#phoneMore')?.close(); return;
      case 'more-go': {
        $('#phoneMore')?.close();
        go(t.dataset.to);
        return;
      }
      case 'minimize-phone': {
        setView('console');
        $('.seg [data-view="elder"]')?.focus();
        return;
      }
      case 'phone-home': {
        const { name } = defaultRoute();
        go(name);
        return;
      }
      case 'toggle-big': {
        buzz(14);
        S.fs = ((S.fs || 0) + 1) % 3;
        S.big = S.fs >= 1;
        localStorage.setItem('xqban.fs', String(S.fs));
        if (route.name === 'itemApply') saveApplicationDraft();
        render({ mountPage: false });
        $('.m-bigbtn')?.focus({ preventScroll: true });
        toast(['标准字号', '大字模式', '特大字号'][S.fs]);
        return;
      }
      case 'say': {
        runAsr(t.dataset.svc);
        return;
      }
      case 'voice-go': {
        const r = voiceState.result;
        if (!r) return;
        voiceState.result = null;
        serviceEntry(r.svc);
        return;
      }
      case 'call': startCall(t.dataset.type || 'family'); return;
      case 'transfer': {
        const no = t.dataset.no;
        const toOrg = (($('#tfOrg') || {}).value || '').trim();
        const note = (($('#tfNote') || {}).value || '').trim();
        if (!toOrg) { toast('请填写接收部门'); return; }
        if (!note) { toast('请填写转交说明'); return; }
        loading(true, '正在登记转交…');
        try {
          await API.transferOrder(no, toOrg, note);
          loading(false);
          toast('已登记转交，等待外部确认');
          go('progress', { no });
        } catch (e) {
          loading(false);
          toast('转交失败：' + ((e && e.message) || '未知错误'));
        }
        return;
      }
      case 'catalog-item': {
        if (t.dataset.code === 'TEL_CONSULT') go('consult', route.params.elderId ? { elderId: route.params.elderId } : {});
        else go('itemDetail', { ...route.params, code: t.dataset.code });
        return;
      }
      case 'item-apply': {
        go('itemApply', { ...route.params, code: t.dataset.code, category: t.dataset.category });
        return;
      }
      case 'item-submit': {
        const code = t.dataset.code;
        if (S.role === 'village') {
          if (!route.params.elderId) { go('villageResidents'); return; }
          go('itemApply',{...route.params,code});
          return;
        }
        loading(true, '正在提交…');
        try {
          if (!API.getV2Token()) throw new Error('未连接办理服务');
          // 以按钮携带的 code 为准，避免依赖可能残留的页面状态
          const cached = S.itemDetail && S.itemDetail.code === code ? S.itemDetail : null;
          const item = cached || (await API.catalogItem(code));
          if (!item || !item.code) throw new Error('事项信息缺失，请返回重选');
          const elderId = applicationElderId();
          if (!elderId) throw new Error('未绑定老人档案');
          const created = await API.submitItem(item, elderId);
          loading(false);
          toast('已提交，工单号 ' + created.orderNo);
          S.lastOrderNo = created.orderNo;
          go('progress', { no: created.orderNo });
        } catch (e) {
          loading(false);
          toast('提交失败：' + ((e && e.message) || '未知错误'));
        }
        return;
      }
      case 'v2-call': {
        const type = t.dataset.type;
        const id = t.dataset.id;
        loading(true, '正在发出邀请…');
        try {
          const r = await API.startCall(type, id);
          loading(false);
          const cand = (S.pick && S.pick.list ? S.pick.list.find((x) => x.id === id) : null) || {};
          const roleText = cand.label
            ? (type === 'family' ? cand.label : '村委 · ' + cand.label)
            : (type === 'family' ? '家属' : type === 'doctor' ? '值班村医' : '村委值班人员');
          callState = Object.assign(CALL_IDLE(), { type, peer: { name: cand.name || '对方', role: roleText },
            sessionId: r.sessionId, gateway: r.gateway, status: 'calling' });
          go('call');
          toast(r.gateway === 'not_configured' ? '已发出邀请（未接音视频网关）' : '已发出邀请');
        } catch (e) {
          loading(false);
          toast('发起失败：' + ((e && e.message) || '未知错误'));
        }
        return;
      }
      case 'call-cid': {
        const kind = t.dataset.kind;
        const c = (CONTACTS[kind] || []).find((x) => x.id === t.dataset.cid);
        if (c) startCall(kind === 'family' ? 'family' : 'clinic', { name: c.name, role: c.role, scene: c.scene });
        return;
      }
      case 'rescue-cancel': toast('已取消呼叫（演示）'); back(); return;
      case 'sign-play': go('signVideo', { video: t.dataset.video }); return;
      case 'video-retry': {
        const video = $('.m-body video');
        $('#videoError').textContent = '';
        video.load();
        video.play().catch(() => {});
        return;
      }
      case 'consult-topic': {
        const form = t.form;
        const field = form.elements.symptom;
        if (!field.value || field.value === form.elements.topic.value) field.value = t.dataset.topic;
        form.elements.topic.value = t.dataset.topic;
        form.querySelectorAll('[data-topic]').forEach(button => {
          button.setAttribute('aria-pressed', String(button === t));
          button.classList.toggle('on', button === t);
        });
        field.focus();
        return;
      }
      case 'consult-speech': dictateConsultQuestion(t); return;
      case 'consult-change': go('consult', { elderId: route.params.elderId }, { replace: true }); return;
      case 'speak-page': speakPage(); return;
      case 'policy-sync': {
        const r = await API.call('policySync', {});
        if (r && r.code === 0) {
          S.synced = r.data.items || [];
          S.policySyncAt = Date.now();
          buzz([12, 30, 12]);
          render();
          toast(`已同步 ${S.synced.length} 条新政策`);
        } else toast('同步失败，请稍后再试');
        return;
      }
      case 'call-caption': {
        const page = document.querySelector('.call-page');
        if (!page) return;
        const on = page.classList.toggle('caption');
        toast(on ? '已开启字幕（听障友好）' : '已关闭字幕');
        if (on) {
          const lines = ['对方：能听见吗？', '老人：能，你说。', '对方：药按时吃了没？', '老人：吃了，早上饭后一片。', '对方：好，有事按铃叫我。'];
          let i = 0;
          const cap = document.getElementById('callCaption');
          if (cap) cap.textContent = lines[0];
          if (!callState) return;
          if (callState.capTimer) clearInterval(callState.capTimer);
          callState.capTimer = setInterval(() => {
            const el = document.getElementById('callCaption');
            if (!el || !document.querySelector('.call-page.caption')) return;
            i = (i + 1) % lines.length;
            el.textContent = lines[i];
          }, 2600);
        } else if (callState && callState.capTimer) {
          clearInterval(callState.capTimer);
          callState.capTimer = null;
        }
        return;
      }
      case 'call-hangup': {
        if (backPending) return;
        toast(callState && callState.connected ? '通话已结束' : '已取消呼叫');
        back();
        return;
      }
      case 'call-mute': t.classList.toggle('off'); toast('麦克风已切换（演示）'); return;
      case 'call-cam': {
        t.classList.toggle('off');
        const v = $('#callLocal');
        if (v) v.classList.toggle('off');
        return;
      }
      case 'order-detail': go('orderDetail', { no: t.dataset.no }); return;
      case 'order-filter': S.orderFilter = t.dataset.f; render({ mountPage: false }); return;
      case 'retry-orders': await MOUNT.orders(); return;
      case 'policy': go('policyDetail', { id: t.dataset.id }); return;
      case 'policy-tag': S.policyTag = t.dataset.tag; render(); return;
      case 'speak-policy': {
        const p = D.policies.find((x) => x.id === t.dataset.id);
        if (p) speak(p.title + '。' + p.summary);
        return;
      }
      case 'send-code': {
        const scope = t.dataset.scope || 'l';
        const phoneEl = $('#fPhone') || $(`#${scope}Phone`);
        const phone = phoneEl ? phoneEl.value.trim() : '';
        if (!/^1[3-9]\d{9}$/.test(phone)) { toast('请填写正确的手机号'); return; }
        try {
          loading(true, '正在发送…');
          if (scope === 'l' && !S.demoEnabled) {
            await API.sendV2LoginCode(phone);
            loading(false);
            toast('验证码已提交发送');
            countdown(t);
            return;
          }
          const r = await API.call('sendCode', { phone });
          loading(false);
          if (r && r.code === 0) {
            const el = $('#fCode') || $(`#${scope}Code`);
            if (el && r.data && r.data.demoCode) el.value = r.data.demoCode;
            toast('验证码已发送并自动填入：' + ((r.data && r.data.demoCode) || '123456'));
            countdown(t);
          } else {
            toast((r && r.message) || '发送失败');
          }
        } catch (e) {
          loading(false);
          toast((e && e.message) || '发送失败，请重试');
        }
        return;
      }
      case 'login': await doLogin(); return;
      case 'wx-login': {
        if (!S.demoEnabled) { toast('请使用实名账号登录'); return; }
        applySession({ token: 'demo', user: { phone: PHONE_OF_ROLE[S.role], name: ROLES[S.role].who, role: ROLES[S.role].name } });
        return;
      }
      case 'register': await doRegister(); return;
      case 'reset': await doReset(); return;
      case 'logout': {
        API.clearV2Token();
        session = null;
        localStorage.removeItem(LS_SESSION);
        API.clearToken();
        S.rescueState = null;
        S.familyInviteCode = null;
        const loginUrl = new URL(location.href);
        for (const key of ['demo','role','p','no','id']) loginUrl.searchParams.delete(key);
        history.replaceState({}, '', loginUrl);
        go('login', {}, { resetHistory: true });
        applicationDrafts.clear();
        applicationRequests.clear();
        S.orderDetailView = null;
        return;
      }
      case 'reset-demo': {
        localStorage.removeItem(LS_STORE);
        S.orders = D.seedOrders.map((o) => ({ ...o }));
        S.cert = {};
        persist();
        toast('演示数据已重置');
        render();
        return;
      }
      default: break;
    }
  });

  function countdown(btn) {
    let n = 60;
    btn.disabled = true;
    const base = btn.textContent;
    const timer = setInterval(() => {
      n -= 1;
      btn.textContent = n + 's';
      if (n <= 0) { clearInterval(timer); btn.disabled = false; btn.textContent = base; }
    }, 1000);
  }

  async function doLogin() {
    const phone = (($('#fPhone') || {}).value || '').trim();
    if (!/^1[3-9]\d{9}$/.test(phone)) { toast('请填写正确的手机号'); return; }
    try {
      loading(true, '登录中…');
      if (!S.demoEnabled) {
        const credentials = S.loginTab === 'code'
          ? { code: ($('#fCode')?.value || '').trim() }
          : { password: ($('#fPwd')?.value || '').trim() };
        if (!Object.values(credentials)[0]) throw new Error('请填写密码或验证码');
        const user = await API.loginV2(phone, null, credentials);
        const profile = await API.restoreV2User();
        if (!user || !profile || !Object.hasOwn(ROLES, profile.role)) throw new Error('该账号暂无可使用的工作台');
        S.role = profile.role;
        S.elder = D.elders.find(e => e.id === profile.elderId) || D.hero;
        session = { token: 'v2', user: { ...profile, phone } };
        localStorage.setItem(LS_SESSION, JSON.stringify(session));
        sessionStorage.setItem('xqban.role', profile.role);
        loading(false);
        go(defaultRoute().name, {}, { resetHistory: true });
        return;
      }
      let r;
      if (S.loginTab === 'code') {
        const code = (($('#fCode') || {}).value || '').trim();
        if (!code) { loading(false); toast('请先点「获取验证码」'); return; }
        r = await API.call('login', { phone, code });
      } else {
        const pwd = (($('#fPwd') || {}).value || '').trim();
        if (!pwd) { loading(false); toast('请填写密码'); return; }
        r = await API.call('loginByPwd', { phone, password: pwd });
      }
      loading(false);
      if (!r || r.code !== 0) return toast((r && r.message) || '登录失败');
      applySession(r.data);
    } catch (e) {
      loading(false);
      toast((e && e.message) || '登录失败，请重试');
    }
  }

  function applySession(data) {
    session = data;
    localStorage.setItem(LS_SESSION, JSON.stringify(session));
    API.setToken(data.token);
    toast('登录成功');
    go(defaultRoute().name, {}, { resetHistory: true });
    const role = S.role;
    API.loginV2(data.user.phone, role).then(user => {
      if (user && S.role === role) render();
    }).catch(e => { if (S.role === role) toast('办理账号登录失败：' + e.message); });
  }

  async function doRegister() {
    const body = {
      phone: (($('#rPhone') || {}).value || '').trim(),
      code: (($('#rCode') || {}).value || '').trim(),
      name: (($('#rName') || {}).value || '').trim(),
      password: (($('#rPwd') || {}).value || '').trim(),
    };
    try {
      loading(true, '注册中…');
      const r = await API.call('register', body);
      loading(false);
      if (!r || r.code !== 0) return toast((r && r.message) || '注册失败');
      applySession(r.data);
    } catch (e) {
      loading(false);
      toast((e && e.message) || '注册失败，请重试');
    }
  }

  async function doReset() {
    const body = {
      phone: (($('#gPhone') || {}).value || '').trim(),
      code: (($('#gCode') || {}).value || '').trim(),
      password: (($('#gPwd') || {}).value || '').trim(),
    };
    try {
      loading(true, '提交中…');
      const r = await API.call('resetPassword', body);
      loading(false);
      if (!r || r.code !== 0) return toast((r && r.message) || '重置失败');
      toast('密码已重置，请重新登录');
      go('login', {}, { replace: true });
    } catch (e) {
      loading(false);
      toast((e && e.message) || '重置失败，请重试');
    }
  }

  // ---------------- 自动演示 ----------------
  let autoStarted = false;
  function autoDrive() { /* 由 runAutoDemo 统一驱动 */ }

  function runAutoDemo() {
    if (autoStarted) return;
    autoStarted = true;
    setTimeout(() => { if (route.name !== 'voice') go('voice'); }, 300);
    setTimeout(() => { runAsr('cert'); }, 1200);
    setTimeout(() => { serviceEntry('cert'); }, 4400);
    setTimeout(() => { if (route.name === 'certIdentity') certStart(); }, 5600);
  }

  // ---------------- 工作台 ----------------

  function kpis() {
    const t0 = new Date(); t0.setHours(0, 0, 0, 0);
    const today = S.orders.filter((o) => o.createdAt >= t0.getTime());
    const done = today.filter((o) => o.status === 'done').length;
    const pending = D.elders.filter((e) => certOf(e) === 'pending').length;
    const overdue = D.elders.filter((e) => certOf(e) === 'overdue').length;
    const doneAll = D.elders.filter((e) => certOf(e) === 'done').length;
    const rate = ((doneAll / D.elders.length) * 100).toFixed(1);
    const avg = today.length ? Math.round(today.reduce((a, o) => a + (o.duration || 45), 0) / today.length) : 0;
    return { today: today.length, done, pending, overdue, rate, avg };
  }

  const NAV_ITEMS = [
    { k: 'overview', n: '总览' },
    { k: 'biz', n: '业务办理', sub: ['社保', '医保', '民政', '卫健', '生活'] },
    { k: 'ledger', n: '台账' },
    { k: 'ops', n: '运营' },
    { k: 'config', n: '配置' },
  ];

  function railHtml() {
    const nav = S.nav || 'overview';
    const item = (k, n, sub) => `
      <button class="rail-item ${nav === k ? 'on' : ''}" data-nav="${k}">${n}</button>
      ${sub ? `<div class="rail-sub">${sub.map((x) => `
        <button class="rail-sub-item ${nav === 'biz:' + x ? 'on' : ''}" data-nav="biz:${x}">${x}</button>`).join('')}</div>` : ''}`;
    return `
      <aside class="rail">
        <div class="rail-brand">
          <img src="assets/logo.jpg" alt="">
          <span>乡亲办后台</span>
        </div>
        <div class="rail-who">${esc(ROLES[S.role] ? ROLES[S.role].who : '')} · ${esc(V.town)}${esc(V.name)}</div>
        <nav class="rail-nav">
          ${NAV_ITEMS.map((it) => item(it.k, it.n, it.sub)).join('')}
        </nav>
        <div class="rail-foot">演示数据・虚构</div>
      </aside>`;
  }

  function renderConsole() {
    const el = $('#console');
    if (!el) return;
    const view = S.consoleView || 'village';
    const titles = { village: '乡亲办工作台', doctor: '村医端', nurse: '护理员端', admin: '管理后台' };
    el.innerHTML = `
      <div class="desk-head">
        <div>
          <h1>${esc(CFG.villageName || V.name)} · ${titles[view] || '乡亲办工作台'}</h1>
          <div class="desk-meta">
            <span>常住 ${V.households} 人</span><i class="sep"></i>
            <span>老人 ${V.elders} 人</span><i class="sep"></i>
            <span>老龄化 <b>${V.agingRate}</b></span><i class="sep"></i>
            <span>一户一档已建 ${D.elders.length} 户</span>
          </div>
        </div>
        <div class="right">
          <div class="role-tabs">
            <button data-cview="village" class="${view === 'village' ? 'on' : ''}">村委工作台</button>
            <button data-cview="doctor" class="${view === 'doctor' ? 'on' : ''}">村医端</button>
            <button data-cview="nurse" class="${view === 'nurse' ? 'on' : ''}">护理员端</button>
            <button data-cview="admin" class="${view === 'admin' ? 'on' : ''}">后台配置</button>
          </div>
          <span class="live"><i></i>${API.getV2Token() ? '真实业务 · V2.1' : (API.online ? '演示后端' : '本地模拟')}</span>
        </div>
      </div>
      <div class="desk-body">
        ${view === 'village' ? railHtml() : ''}
        <div class="desk-main" id="consoleBody"></div>
      </div>`;

    const body = $('#consoleBody');
    if (!body) return;
    if (view === 'doctor') { body.innerHTML = doctorView(); loadDoctor(); return; }
    if (view === 'nurse') { body.innerHTML = nurseView(); loadDoctor(); return; }
    if (view === 'admin') { body.innerHTML = adminView(); loadShare(); return; }
    body.innerHTML = villagePane();
  }

  function villagePane() {
    const nav = S.nav || 'overview';
    if (nav.startsWith('biz:')) return bizPane(nav.slice(4));
    if (nav === 'ledger') return ledgerPane();
    if (nav === 'ops') return opsPane();
    if (nav === 'config') { setTimeout(loadShare, 0); return adminView(); }
    return overviewPane();
  }

  function overviewPane() {
    const k = kpis();
    const spark = (points, color) => `
      <svg class="spark" width="64" height="28" viewBox="0 0 64 28" fill="none">
        <polyline points="${points}" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
        <polyline points="${points} 64,28 0,28" fill="${color}" fill-opacity=".08" stroke="none"/>
      </svg>`;
    return `
      <div class="kpis">
        <div class="kpi">
          <div class="k-lab"><i style="background:var(--brand)"></i>今日受理</div>
          <div class="k-val">${k.today}<small>件</small></div>
          <div class="k-foot"><em style="background:var(--brand)"></em>语音受理占比 86%</div>
          ${spark('1,21 11,17 21,19 31,11 41,13 51,6 61,8', '#17724F')}
        </div>
        <div class="kpi">
          <div class="k-lab"><i style="background:var(--blue)"></i>今日办结</div>
          <div class="k-val">${k.done}<small>件</small></div>
          <div class="k-foot"><em style="background:var(--blue)"></em>平均用时 ${k.avg || '—'} 秒</div>
          ${spark('1,19 11,14 21,16 31,9 41,12 51,7 61,4', '#2F6FA8')}
        </div>
        <div class="kpi">
          <div class="k-lab"><i style="background:var(--orange)"></i>待认证老人</div>
          <div class="k-val" style="color:var(--orange)">${k.pending}<small>人</small></div>
          <div class="k-foot"><em style="background:var(--orange)"></em>${D.elders.filter((e) => certOf(e) === 'pending' && e.bedridden).length} 人行动不便需上门</div>
        </div>
        <div class="kpi">
          <div class="k-lab"><i style="background:var(--red)"></i>认证覆盖率</div>
          <div class="k-val">${k.rate}<small>%</small></div>
          <div class="k-foot"><em style="background:var(--red)"></em>${k.overdue} 人已逾期，本周需提醒</div>
        </div>
        <div class="kpi">
          <div class="k-lab"><i style="background:var(--purple)"></i>方言识别准确率</div>
          <div class="k-val">94.3<small>%</small></div>
          <div class="k-foot"><em style="background:var(--purple)"></em>延安话 · 本周复核 50 条</div>
        </div>
      </div>

      <div class="main-grid">
        <div class="panel">
          <div class="panel-head">
            <h3>办理队列</h3>
            <span class="count">进行中 ${S.orders.filter((o) => o.status !== 'done').length} · 今日 ${k.today}</span>
          </div>
          <div id="consoleInner">${consoleOverview(k)}</div>
        </div>
        <div class="side">${sidePanels()}</div>
      </div>

      <div class="flow-strip">
        <div class="fs-ttl">演示路径</div>
        <div class="fs-line">
          <span class="fs-n">1</span><b>登录（人脸识别 / 代办）</b><i class="fs-link"></i>
          <span class="fs-n">2</span><b>说一句话就要办</b><i class="fs-link"></i>
          <span class="fs-n">3</span><b>完成养老金认证</b><i class="fs-link"></i>
          <span class="fs-n">4</span><b>右侧工作台同步出现工单与办理过程</b>
        </div>
      </div>`;
  }

  function bizPane(line) {
    const list = S.orders.filter((o) => lineOf(o) === line);
    const doing = list.filter((o) => o.status !== 'done').length;
    return `
      <div class="biz-head">
        <div>
          <h2>${line}服务</h2>
          <p>本村${line}条线的代办与查询，全部留痕可追溯。</p>
        </div>
        <div class="biz-stats">
          <span><b>${list.length}</b>总工单</span>
          <span><b>${doing}</b>办理中</span>
          <span><b>${list.length - doing}</b>已办结</span>
        </div>
      </div>
      <div class="panel">
        <div class="panel-head"><h3>${line}工单</h3><span class="count">点击查看办理过程</span></div>
        <div class="panel-body tight">
          ${list.length ? `<div class="scroll-y"><table class="tbl">
            <thead><tr><th>工单号</th><th>老人</th><th>事项</th><th>渠道</th><th>状态</th><th>时间</th><th>经办</th></tr></thead>
            <tbody>${list.slice(0, 40).map((o) => `
              <tr data-act="order-detail" data-no="${o.no}">
                <td class="mono" style="color:#8A968E">${esc(o.no)}</td>
                <td><b>${esc(o.elderName)}</b></td>
                <td>${esc(o.type)}</td>
                <td>${esc(o.channel)}</td>
                <td>${o.status === 'done' ? '<span class="pill done">已办结</span>' : '<span class="pill processing">办理中</span>'}</td>
                <td class="mono">${ymd(o.createdAt).slice(5)} ${hhmm(o.createdAt)}</td>
                <td style="color:#4B5563">${esc(o.operator)}</td>
              </tr>`).join('')}</tbody>
          </table></div>` : '<div class="empty-mini">这条线暂时没有工单</div>'}
        </div>
      </div>
      <div class="note-box" style="margin-top:14px"><b>边界说明</b>${line === '社保' || line === '医保' ? '本村只做受理、代办、留痕与上报，不改动人社/医保系统的原始数据。' : '村里负责受理与代办，结果同步回老人与家属。'}</div>`;
  }

  function ledgerPane() {
    const tab = S.consoleTab;
    return `
      <div class="panel">
        <div class="panel-head">
          <h3>台账</h3>
          <span class="count">工单 ${S.orders.length} · 档案 ${D.elders.length}</span>
          <div class="tabs-mini">
            <button data-ctab="queue" class="${tab !== 'elders' ? 'on' : ''}">工单明细</button>
            <button data-ctab="elders" class="${tab === 'elders' ? 'on' : ''}">老人档案</button>
          </div>
        </div>
        <div class="panel-body ${tab === 'elders' ? 'tight' : 'tight'}" id="consoleInner">
          ${tab === 'elders' ? consoleElders() : consoleQueue()}
        </div>
      </div>`;
  }

  function opsPane() {
    const devices = [
      ['一键呼叫器', 128, 121], ['智能音箱', 76, 69], ['村委终端', 3, 3],
    ];
    const workbench = new URL(location.href);
    workbench.port = '5174';
    workbench.pathname = '/orders';
    workbench.search = '';
    workbench.hash = '';
    return `
      <div class="main-grid">
        <div class="panel">
          <div class="panel-head"><h3>受理、补件与转交</h3></div>
          <div class="panel-body">
            <p>使用村委、代办员或镇便民中心账号，在工单工作台查看实际待办。</p>
            <a href="${esc(workbench.href)}" target="_blank" rel="noopener">打开工单工作台</a>
          </div>
        </div>

        <div class="side">
          <div class="panel">
            <div class="panel-head"><h3>设备在线</h3><span class="count">实时</span></div>
            <div class="panel-body">
              ${devices.map(([n, all, on]) => `
                <div class="bar-row">
                  <span class="bk">${n}</span>
                  <div class="btrack"><i style="width:${(on / all) * 100}%;background:linear-gradient(90deg,#17724F,#2E9B6E)"></i></div>
                  <span class="bv">${on}/${all}</span>
                </div>`).join('')}
            </div>
          </div>
          <div class="panel">
            <div class="panel-head"><h3>公告与政策</h3><span class="count">发布即播报</span></div>
            <div class="panel-body">
              <label class="admin-field wide"><span>公告 1</span><input data-cfg="notice0" value="${esc(CFG.notices[0] || '')}"></label>
              <label class="admin-field wide"><span>公告 2</span><input data-cfg="notice1" value="${esc(CFG.notices[1] || '')}"></label>
              <div class="admin-actions"><button class="btn primary" data-admin-save>发布</button></div>
            </div>
          </div>
        </div>
      </div>`;
  }

  function sidePanels() {
    const dist = {};
    S.orders.forEach((o) => { dist[o.type] = (dist[o.type] || 0) + 1; });
    const max = Math.max(...Object.values(dist), 1);
    const colors = { '社保认证': '#17724F', '紧急救助': '#BE4A3F', '远程问诊': '#2F6FA8', '亲情连线': '#C2703D', '政策播报': '#71579B' };
    const doneN = D.elders.filter((e) => certOf(e) === 'done').length;
    const pendN = D.elders.filter((e) => certOf(e) === 'pending').length;
    const overN = D.elders.filter((e) => certOf(e) === 'overdue').length;
    const total = D.elders.length;
    return `
      <div class="panel">
        <div class="panel-head"><h3>服务事项分布</h3><span class="count">近 7 日</span></div>
        <div class="panel-body">
          ${Object.entries(dist).sort((a, b) => b[1] - a[1]).map(([t, n]) => `
            <div class="bar-row">
              <span class="bk">${esc(t)}</span>
              <div class="btrack"><i style="width:${(n / max) * 100}%;background:${colors[t] || '#17724F'}"></i></div>
              <span class="bv">${n}</span>
            </div>`).join('')}
        </div>
      </div>

      <div class="panel">
        <div class="panel-head"><h3>认证台账</h3><span class="count">共 ${total} 人</span></div>
        <div class="panel-body">
          <div class="stack">
            <i style="width:${(doneN / total) * 100}%;background:linear-gradient(90deg,#17724F,#2E9B6E)"></i>
            <i style="width:${(pendN / total) * 100}%;background:linear-gradient(90deg,#C2703D,#D89463)"></i>
            <i style="width:${(overN / total) * 100}%;background:#BE4A3F"></i>
          </div>
          <div class="legend">
            <span class="it"><i style="background:#17724F"></i>已认证 <b>${doneN}</b></span>
            <span class="it"><i style="background:#C2703D"></i>待认证 <b>${pendN}</b></span>
            <span class="it"><i style="background:#BE4A3F"></i>已逾期 <b>${overN}</b></span>
          </div>
        </div>
      </div>

      <div class="note-box">
        <b>数据说明</b>
        本页老人信息、头像、认证结果均为虚构演示数据，不对接任何真实业务系统。
      </div>`;
  }

  function statusPill(o) {
    return o.status === 'done' ? '<span class="pill done">已办结</span>' : '<span class="pill processing">办理中</span>';
  }

  function consoleOverview(k) {
    const live = S.orders.find((o) => o.status !== 'done');
    const recent = S.orders.slice(0, 6);
    const colorOf = { cert: '#17724F', clinic: '#2F6FA8', family: '#C2703D', rescue: '#BE4A3F', policy: '#71579B' };
    const row = (o) => `
      <div class="row" data-act="order-detail" data-no="${o.no}">
        <div class="rav" style="color:${colorOf[o.svc] || '#3C4B43'};background:${(colorOf[o.svc] || '#3C4B43')}14">${esc(o.elderName.slice(0, 1))}</div>
        <div class="rinfo">
          <div class="rnm">${esc(o.elderName)}<em>·</em>${esc(o.type)}</div>
          <div class="rsub">${esc(o.channel)} · ${esc(o.operator)}</div>
        </div>
        <div class="rtime">${hhmm(o.createdAt)}</div>
        <span class="rbadge ${o.status === 'done' ? 'ok' : 'run'}">${o.status === 'done' ? '已办结' : '办理中'}</span>
      </div>`;

    const steps = ['受理', '核验', '办理', '回执'];
    const pct = live ? Math.max(12, Math.round((live.step / 4) * 100)) : 0;
    return `
      ${live ? `
      <div class="live-card">
        <div class="live-top">
          <div class="lwho">${esc(live.elderName)} · ${esc(live.type)}<em>${esc(live.operator)} · ${hhmm(live.createdAt)}</em></div>
          <span class="rbadge run">办理中</span>
        </div>
        <div class="live-steps">
          ${steps.map((s, i) => `
            <div class="lstep ${i < live.step ? '' : 'pending'}">
              <span class="ln">${i < live.step ? '✓' : i + 1}</span><span>${s}</span>
              ${i < steps.length - 1 ? `<i class="lbar ${i < live.step ? '' : 'off'}"></i>` : ''}
            </div>`).join('')}
          <div class="lprogress"><i style="width:${pct}%"></i></div>
          <div class="lpct">${pct}%</div>
        </div>
      </div>` : ''}

      <div class="sub-head"><h3>最近工单</h3><span class="count">按时间倒序</span></div>
      <div class="rows">${recent.map(row).join('')}</div>`;
  }

  // ---------------- 村医端 ----------------
  function doctorView() {
    const d = S.doctor;
    if (!d) return '<div class="loading-card">正在加载村医待办…</div>';
    const s = d.stats;
    const colorOf = { rescue: '#BE4A3F', clinic: '#2F6FA8', cert: '#17724F', family: '#C2703D', policy: '#71579B' };
    const chronic = {};
    d.followUps.forEach((e) => { chronic[e.chronic] = (chronic[e.chronic] || 0) + 1; });
    const cmax = Math.max(...Object.values(chronic), 1);
    return `
      <div class="kpis four">
        <div class="kpi">
          <div class="k-lab"><i style="background:var(--red)"></i>待处理呼叫</div>
          <div class="k-val" style="color:var(--red)">${s.pending}<small>件</small></div>
          <div class="k-foot"><em style="background:var(--red)"></em>急救 / 问诊 / 上门认证</div>
        </div>
        <div class="kpi">
          <div class="k-lab"><i style="background:var(--brand)"></i>今日已接诊</div>
          <div class="k-val">${s.todayCalls}<small>次</small></div>
          <div class="k-foot"><em style="background:var(--brand)"></em>平均响应 38 秒</div>
        </div>
        <div class="kpi">
          <div class="k-lab"><i style="background:var(--blue)"></i>需随访慢病老人</div>
          <div class="k-val">${s.followUps}<small>人</small></div>
          <div class="k-foot"><em style="background:var(--blue)"></em>高血压 / 糖尿病为主</div>
        </div>
        <div class="kpi">
          <div class="k-lab"><i style="background:var(--orange)"></i>卧床需上门</div>
          <div class="k-val" style="color:var(--orange)">${s.bedridden}<small>人</small></div>
          <div class="k-foot"><em style="background:var(--orange)"></em>行动不便，优先入户</div>
        </div>
      </div>

      <div class="main-grid">
        <div class="doc-col">
        <div class="panel">
          <div class="panel-head"><h3>待办呼叫</h3><span class="count">实时 · ${d.pending.length} 条</span></div>
          <div class="rows">
            ${d.pending.length ? d.pending.map((o) => `
              <div class="row">
                <div class="rav" style="color:${colorOf[o.svc] || '#3C4B43'};background:${(colorOf[o.svc] || '#3C4B43')}14">${esc(o.elderName.slice(0, 1))}</div>
                <div class="rinfo">
                  <div class="rnm">${esc(o.elderName)}<em>·</em>${esc(o.type)}</div>
                  <div class="rsub">${esc(o.channel)} · ${hhmm(o.createdAt)}</div>
                </div>
                <button class="mini-btn" data-doctor-call="${o.no}">回拨</button>
              </div>`).join('') : '<div class="empty-mini">暂无待处理呼叫</div>'}
          </div>
        </div>

        <div class="panel">
          <div class="panel-head"><h3>卧床需上门</h3><span class="count">${d.bedridden.length} 人</span></div>
          <div class="rows">
            ${d.bedridden.slice(0, 5).map((e) => `
              <div class="row" data-elder="${e.id}">
                <div class="rav" style="color:#C2703D;background:#FAEDE2">${esc(e.name.slice(0, 1))}</div>
                <div class="rinfo">
                  <div class="rnm">${esc(e.name)}<em>·</em>${esc(e.group)}</div>
                  <div class="rsub">${e.age} 岁 · ${esc(e.chronic)} · 上次随访 ${esc(e.lastVisit)}</div>
                </div>
              </div>`).join('')}
          </div>
        </div>
        </div>

        <div class="side">
          <div class="panel">
            <div class="panel-head"><h3>随访病种分布</h3><span class="count">本周</span></div>
            <div class="panel-body">
              ${Object.entries(chronic).sort((a, b) => b[1] - a[1]).map(([k, n]) => `
                <div class="bar-row">
                  <span class="bk">${esc(k)}</span>
                  <div class="btrack"><i style="width:${(n / cmax) * 100}%;background:linear-gradient(90deg,#2F6FA8,#5D93C4)"></i></div>
                  <span class="bv">${n}</span>
                </div>`).join('')}
            </div>
          </div>
          <div class="note-box">
            <b>村医端说明</b>
            呼叫来自老人端语音或一键呼叫器，接单后可直接回拨视频；卧床老人优先安排入户认证。
          </div>
        </div>
      </div>

      <div class="panel" style="margin-top:16px">
        <div class="panel-head"><h3>慢病随访名单</h3><span class="count">本周 ${d.followUps.length} 人</span></div>
        <div class="panel-body tight">
          <div class="scroll-y short">
            <table class="tbl">
              <thead><tr><th>姓名</th><th>年龄</th><th>慢病</th><th>血压</th><th>上次随访</th><th>认证</th><th></th></tr></thead>
              <tbody>
                ${d.followUps.map((e) => `
                  <tr data-elder="${e.id}">
                    <td><b>${esc(e.name)}</b></td>
                    <td class="mono">${e.age}</td>
                    <td>${esc(e.chronic)}</td>
                    <td class="mono">${esc(e.bp)}</td>
                    <td class="mono">${esc(e.lastVisit)}</td>
                    <td>${certPill(e)}</td>
                    <td><button class="mini-btn" data-doctor-call="${e.id}">视频</button></td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>`;
  }

  function lineOf(o) {
    const t = o.type || '';
    if (/医保|报销|挂号|送药|购药/.test(t)) return '医保';
    if (/补贴|高龄|残疾|低保|困难|救助金/.test(t)) return '民政';
    if (/问诊|随访|救助|体检|护理/.test(t)) return '卫健';
    if (/认证|社保|退休/.test(t)) return '社保';
    if (/缴费|话费|电费|代买|代送|代办/.test(t)) return '生活';
    return '其他';
  }

  // ---------------- 护理员端 ----------------
  function nurseView() {
    const d = S.doctor;
    const list = d ? d.followUps.slice(0, 8) : [];
    return `
      <div class="kpis four">
        <div class="kpi">
          <div class="k-lab"><i style="background:var(--purple)"></i>今日随访任务</div>
          <div class="k-val">5<small>户</small></div>
          <div class="k-foot"><em style="background:var(--purple)"></em>已完成 3 户</div>
        </div>
        <div class="kpi">
          <div class="k-lab"><i style="background:var(--brand)"></i>已录测量</div>
          <div class="k-val">7<small>条</small></div>
          <div class="k-foot"><em style="background:var(--brand)"></em>血压 5 · 血糖 2</div>
        </div>
        <div class="kpi">
          <div class="k-lab"><i style="background:var(--orange)"></i>待入户</div>
          <div class="k-val" style="color:var(--orange)">2<small>户</small></div>
          <div class="k-foot"><em style="background:var(--orange)"></em>行动不便，需上门</div>
        </div>
        <div class="kpi">
          <div class="k-lab"><i style="background:var(--red)"></i>异常值</div>
          <div class="k-val" style="color:var(--red)">1<small>条</small></div>
          <div class="k-foot"><em style="background:var(--red)"></em>已提醒村医复核</div>
        </div>
      </div>

      <div class="main-grid">
        <div class="panel">
          <div class="panel-head"><h3>随访任务</h3><span class="count">按路线排序</span></div>
          <div class="rows">
            ${list.map((e, i) => `
              <div class="row" data-elder="${e.id}">
                <div class="rav" style="color:#71579B;background:#EEE9F6">${i + 1}</div>
                <div class="rinfo">
                  <div class="rnm">${esc(e.name)}<em>·</em>${esc(e.group)}</div>
                  <div class="rsub">${esc(e.chronic)} · 上次随访 ${esc(e.lastVisit)} · 血压 ${esc(e.bp)}</div>
                </div>
                <span class="rbadge ${i < 3 ? 'ok' : 'run'}">${i < 3 ? '已打卡' : '待上门'}</span>
              </div>`).join('')}
          </div>
        </div>
        <div class="side">
          <div class="panel">
            <div class="panel-head"><h3>快捷记录</h3><span class="count">现场录入</span></div>
            <div class="panel-body">
              <div class="ops-grid">
                <button class="ops-btn"><b>录血压</b><span>随手记一条</span></button>
                <button class="ops-btn"><b>录血糖</b><span>空腹 / 餐后</span></button>
                <button class="ops-btn"><b>护理记录</b><span>拍照上传</span></button>
                <button class="ops-btn"><b>耗材领用</b><span>登记库存</span></button>
              </div>
            </div>
          </div>
          <div class="note-box">
            <b>护理员说明</b>
            随访记录自动同步给村医与村委；连续两次异常会自动给村医发提醒。
          </div>
        </div>
      </div>`;
  }

  async function loadDoctor() {

    if (S.doctor) return;
    const r = await API.call('doctorTasks', {});
    if (r && r.code === 0) { S.doctor = r.data; renderConsole(); if (route.name === 'staffHome' || route.name === 'staffTasks') render(); }
  }

  // ---------------- 管理后台 ----------------
  function adminView() {
    return `
      <div class="admin-layout">
        <div class="admin-col">
          <div class="panel">
            <div class="panel-head"><h3>基础信息</h3><span class="count">改动即时生效</span></div>
            <div class="panel-body">
              <div class="admin-grid">
                <label class="admin-field"><span>村庄名称</span><input data-cfg="villageName" value="${esc(CFG.villageName)}"></label>
                <label class="admin-field"><span>首页问候语</span><input data-cfg="greeting" value="${esc(CFG.greeting)}"></label>
              </div>
              <label class="admin-field wide"><span>语音提示语（语音直达模式的第一句）</span><input data-cfg="voiceHint" value="${esc(CFG.voiceHint)}"></label>
              ${[0, 1, 2].map((i) => `
                <label class="admin-field wide"><span>公告 ${i + 1}</span><input data-cfg="notice${i}" value="${esc(CFG.notices[i] || '')}"></label>`).join('')}
            </div>
          </div>

          <div class="panel">
            <div class="panel-head"><h3>适老设置</h3><span class="count">老人端</span></div>
            <div class="panel-body">
              <label class="switch-row">
                <span class="sr-name">默认大字模式<i>建议保持开启</i></span>
                <span class="switch ${CFG.bigDefault ? 'on' : ''}" data-cfg-big><i></i></span>
              </label>
              <label class="switch-row">
                <span class="sr-name">语音播报结果<i>认证 / 查询结果默认朗读</i></span>
                <span class="switch on"><i></i></span>
              </label>
              <div class="admin-actions">
                <button class="btn primary" data-admin-save>保存配置</button>
                <button class="btn" data-admin-reset>恢复默认</button>
              </div>
              <div class="admin-tip" style="margin-top:8px">配置保存在本机，同时会 POST 到 /api/admin/config/save</div>
            </div>
          </div>

          <div class="panel">
            <div class="panel-head"><h3>能力接口</h3><span class="count">演示桩 / 可替换</span></div>
            <div class="panel-body">
              ${[
                ['微信视频通话', 'POST /api/wechat/rtc/token', 'TRTC / live-pusher 推拉流'],
                ['微信人脸认证', 'POST /api/wechat/face/verify', '腾讯云人脸核身 / 公安接口'],
                ['语音识别', 'POST /api/asr/recognize', '方言 ASR，返回文本+置信度'],
                ['方言语料导入', 'POST /api/asr/corpus/import', '延安话「音频+转写」成对数据'],
                ['政策同步', 'POST /api/policy/sync', '宝塔区政府 / 市人社局公开栏目'],
                ['联系方式读写', 'POST /api/contacts/get,save', '村委核实后填写'],
              ].map(([n, p2, d]) => `
                <div class="cap-row">
                  <span class="cap-n">${n}</span>
                  <code class="cap-p">${p2}</code>
                  <span class="cap-d">${d}</span>
                </div>`).join('')}
            </div>
          </div>

          <div class="panel">
            <div class="panel-head"><h3>分享给别人看</h3><span class="count">局域网 / 外网</span></div>
            <div class="panel-body">
              <div class="share-box" id="shareBox">正在读取本机地址…</div>
              <div class="admin-actions">
                <button class="btn" data-share-refresh>刷新地址</button>
              </div>
              <div class="admin-tip" style="margin-top:8px">用 cloudflared 可以给外地同事一个 https 地址，摄像头权限也能正常弹</div>
            </div>
          </div>
        </div>

        <div class="admin-col">
          <div class="panel">
            <div class="panel-head"><h3>联系方式</h3><span class="count">待村委核实</span></div>
            <div class="panel-body">
              ${[['村卫生室', 'clinic'], ['村委会', 'village'], ['镇卫生院', 'town']].map(([label, key], i) => {
                const c = ((CFG.contacts && CFG.contacts.local) || D.contacts.local)[i] || {};
                return `<div class="admin-grid">
                  <label class="admin-field"><span>${label} · 名称</span><input data-contact="${i}.n" value="${esc(c.n || '')}"></label>
                  <label class="admin-field"><span>${label} · 电话</span><input data-contact="${i}.tel" value="${esc(c.tel || '')}" placeholder="村委核实后填写"></label>
                </div>`;
              }).join('')}
              <div class="admin-tip">填了电话，老人端「联系与帮助」就能直接拨；留空显示「待核实」。公开热线（120 / 12345 / 12333 / 12393）已内置，不需要填。</div>
            </div>
          </div>

          <div class="panel">
            <div class="panel-head"><h3>服务开关</h3><span class="count">关掉后老人端不再显示</span></div>
            <div class="panel-body">
              <div class="switch-list">
                ${D.services.map((s) => `
                  <label class="switch-row">
                    <span class="sr-ico" style="color:${s.color};background:${s.color}14">${ICON[s.key]}</span>
                    <span class="sr-name">${esc(s.name)}<i>${esc(s.sub)}</i></span>
                    <span class="switch ${svcOn(s.key) ? 'on' : ''}" data-cfg-svc="${s.key}"><i></i></span>
                  </label>`).join('')}
              </div>
            </div>
          </div>

          <div class="panel">
            <div class="panel-head"><h3>办事清单</h3><span class="count">${D.tasks.filter((t) => taskOn(t.id)).length} / ${D.tasks.length} 项开启</span></div>
            <div class="panel-body">
              ${D.taskGroups.map((g) => `
                <div class="admin-group">
                  <div class="ag-title">${esc(g.name)}</div>
                  <div class="switch-list">
                    ${g.items.map((it) => `
                      <label class="switch-row slim">
                        <span class="sr-name">${esc(it.name)}</span>
                        <span class="switch ${taskOn(it.id) ? 'on' : ''}" data-cfg-task="${it.id}"><i></i></span>
                      </label>`).join('')}
                  </div>
                </div>`).join('')}
            </div>
          </div>
        </div>
      </div>`;
  }

  async function loadShare() {
    const box = document.getElementById('shareBox');
    if (!box) return;
    let urls = [];
    try {
      const r = await fetch('/api/net');
      if (r.ok) { const j = await r.json(); urls = (j.data && j.data.urls) || []; }
    } catch (e) { /* ignore */ }
    if (!urls.length) urls = ['http://本机IP:8011（请用 start-lan.bat 启动后查看）'];
    box.innerHTML = `
      <div class="share-row"><span>本机</span><code>http://localhost:8011</code></div>
      ${urls.map((u) => `<div class="share-row"><span>局域网</span><code>${esc(u)}</code></div>`).join('')}
      <div class="share-row"><span>外网</span><code>cloudflared tunnel --url http://localhost:8011</code></div>`;
  }

  function applyAdminSave() {
    const contacts = { local: ((CFG.contacts && CFG.contacts.local) || D.contacts.local).map((c, i) => {
      const n = document.querySelector(`[data-contact="${i}.n"]`);
      const tel = document.querySelector(`[data-contact="${i}.tel"]`);
      return { ...c, n: n ? n.value.trim() : c.n, tel: tel ? tel.value.trim() : c.tel };
    }) };
    const patch = {
      contacts,
      villageName: $('[data-cfg="villageName"]').value.trim() || '三台庄村',
      greeting: $('[data-cfg="greeting"]').value.trim(),
      voiceHint: $('[data-cfg="voiceHint"]').value.trim(),
      notices: [0, 1, 2].map((i) => ($(`[data-cfg="notice${i}"]`) || {}).value || ''),
      services: { ...CFG.services },
      tasks: { ...CFG.tasks },
      bigDefault: !!CFG.bigDefault,
    };
    saveConfig(patch);
    toast('配置已保存，老人端已生效');
    render();
  }


  function consoleQueue() {
    return `<div class="scroll-y"><table class="tbl">
      <thead><tr><th>工单号</th><th>老人</th><th>事项</th><th>渠道</th><th>状态</th><th>受理时间</th><th>用时</th><th>经办</th></tr></thead>
      <tbody>
        ${S.orders.slice(0, 60).map((o) => `
          <tr data-act="order-detail" data-no="${o.no}">
            <td class="mono" style="color:#8b978f">${esc(o.no)}</td>
            <td><b>${esc(o.elderName)}</b></td>
            <td>${esc(o.type)}</td>
            <td>${esc(o.channel)}</td>
            <td>${statusPill(o)}</td>
            <td class="mono">${ymd(o.createdAt)} ${hhmm(o.createdAt)}</td>
            <td class="mono">${o.duration ? o.duration + 's' : '—'}</td>
            <td style="color:#55635a">${esc(o.operator)}</td>
          </tr>`).join('')}
      </tbody></table></div>`;
  }

  function consoleElders() {
    const kw = (S.elderQuery || '').trim();
    const list = D.elders.filter((e) => !kw || e.name.includes(kw) || e.group.includes(kw) || e.id.toLowerCase().includes(kw.toLowerCase()) || certText(e).includes(kw));
    return `
      <div class="search-bar">
        <input id="elderSearch" placeholder="搜索姓名 / 档案号 / 村组 / 认证状态" value="${esc(kw)}">
        <span id="elderCount">共 ${list.length} / ${D.elders.length} 人</span>
      </div>
      <div class="scroll-y">
        <table class="tbl">
          <thead><tr><th>档案号</th><th>姓名</th><th>性别</th><th>年龄</th><th>身份证（脱敏）</th><th>村组</th><th>居住</th><th>设备</th><th>认证状态</th><th>下次到期</th></tr></thead>
          <tbody>
            ${list.map((e) => `
              <tr data-elder="${e.id}" data-q="${esc(e.name + ' ' + e.id + ' ' + e.group + ' ' + certText(e) + ' ' + e.living)}">
                <td class="mono" style="color:#8b978f">${e.id}</td>
                <td><b>${esc(e.name)}</b></td>
                <td>${e.gender}</td>
                <td class="mono">${e.age}</td>
                <td class="mono">${esc(e.maskedId)}</td>
                <td>${esc(e.group)}</td>
                <td>${esc(e.living)}</td>
                <td style="color:#55635a">${esc(e.device)}</td>
                <td>${certPill(e)}</td>
                <td class="mono">${esc(e.nextCertAt)}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
  }

  // 工作台内的事件（独立委托，避免与手机页冲突）
  // 工作台内的事件（独立委托，避免与手机页冲突）
  document.addEventListener('click', (ev) => {
    const cv = ev.target.closest('[data-cview]');
    if (cv) { S.consoleView = cv.dataset.cview; renderConsole(); return; }

    const navBtn = ev.target.closest('[data-nav]');
    if (navBtn) {
      S.nav = navBtn.dataset.nav;
      if (S.nav === 'ledger' && !S.consoleTab) S.consoleTab = 'queue';
      renderConsole();
      return;
    }

    const ct = ev.target.closest('[data-ctab]');
    if (ct) { S.consoleTab = ct.dataset.ctab; renderConsole(); return; }

    const svcSwitch = ev.target.closest('[data-cfg-svc]');
    if (svcSwitch) {
      const key = svcSwitch.dataset.cfgSvc;
      CFG.services[key] = CFG.services[key] === false;
      saveConfig({ services: CFG.services });
      renderConsole(); render();
      toast((CFG.services[key] ? '已开启' : '已关闭') + '：' + ((D.services.find((s) => s.key === key) || {}).name || key));
      return;
    }

    const taskSwitch = ev.target.closest('[data-cfg-task]');
    if (taskSwitch) {
      const id = taskSwitch.dataset.cfgTask;
      CFG.tasks[id] = CFG.tasks[id] === false;
      saveConfig({ tasks: CFG.tasks });
      renderConsole(); render();
      return;
    }

    if (ev.target.closest('[data-cfg-big]')) {
      CFG.bigDefault = !CFG.bigDefault;
      saveConfig({ bigDefault: CFG.bigDefault });
      renderConsole();
      return;
    }

    if (ev.target.closest('[data-admin-save]')) { applyAdminSave(); return; }
    if (ev.target.closest('[data-share-refresh]')) { loadShare(); return; }
    if (ev.target.closest('[data-admin-reset]')) {
      localStorage.removeItem('xqban.config');
      Object.assign(CFG, JSON.parse(JSON.stringify(D.defaultConfig)));
      saveConfig({});
      renderConsole(); render();
      toast('已恢复默认配置');
      return;
    }

    const docCall = ev.target.closest('[data-doctor-call]');
    if (docCall) { startCall('clinic'); return; }

    const row = ev.target.closest('[data-elder]');
    if (row && row.closest('#console')) { openElder(row.dataset.elder); return; }
  });


  document.addEventListener('input', (ev) => {
    if (ev.target.id !== 'elderSearch') return;
    const kw = ev.target.value.trim();
    let n = 0;
    $$('#consoleBody tbody tr').forEach((tr) => {
      const hit = !kw || (tr.dataset.q || '').includes(kw);
      tr.style.display = hit ? '' : 'none';
      if (hit) n += 1;
    });
    const c = $('#elderCount');
    if (c) c.textContent = `共 ${n} / ${D.elders.length} 人`;
  });

  // ---------------- 抽屉 ----------------
  function openElder(id) {
    const e = D.elders.find((x) => x.id === id);
    if (!e) return;
    const orders = S.orders.filter((o) => o.elderId === e.id).slice(0, 6);
    $('#drawerTitle').textContent = `${e.name} · 一户一档`;
    $('#drawerBody').innerHTML = `
      <div class="drawer-kv">
        <div class="kv"><span>档案号</span><b class="mono">${e.id}</b></div>
        <div class="kv"><span>性别 / 年龄</span><b>${e.gender} · ${e.age} 岁</b></div>
        <div class="kv"><span>身份证</span><b class="mono">${esc(e.maskedId)}</b></div>
        <div class="kv"><span>住址</span><b>${esc(e.address)} ${esc(e.house)}</b></div>
        <div class="kv"><span>居住情况</span><b>${esc(e.living)}</b></div>
        <div class="kv"><span>文化程度</span><b>${esc(e.literate)}</b></div>
        <div class="kv"><span>方言</span><b>${esc(e.dialect)}</b></div>
        <div class="kv"><span>入户设备</span><b>${esc(e.device)}</b></div>
        <div class="kv"><span>安装时间</span><b class="mono">${esc(e.installedAt)}</b></div>
        <div class="kv"><span>认证状态</span><b>${certText(e)}</b></div>
        <div class="kv"><span>下次到期</span><b class="mono">${esc(e.nextCertAt)}</b></div>
        <div class="kv"><span>紧急联系人</span><b>${esc(e.child.name)} ${esc(e.child.phone)}</b></div>
      </div>
      <div class="mini-title" style="margin-top:20px">最近服务记录</div>
      <div class="timeline">
        ${orders.length ? orders.map((o) => `<div class="tl ${o.status === 'done' ? 'on' : ''}"><span class="tl-dot"></span><div><i>${ymd(o.createdAt)} ${hhmm(o.createdAt)}</i><b>${esc(o.type)} · ${o.status === 'done' ? '已办结' : '办理中'}</b></div></div>`).join('') : '<div class="tl"><span class="tl-dot"></span><div><b>暂无服务记录</b></div></div>'}
      </div>
      <div class="notice" style="margin-top:18px">身份证号已脱敏，原始数据仅用于演示。</div>`;
    $('#drawerMask').classList.add('on');
    $('#drawer').classList.add('on');
  }

  function closeDrawer() {
    $('#drawerMask').classList.remove('on');
    $('#drawer').classList.remove('on');
  }

  $('#drawerMask').addEventListener('click', closeDrawer);
  $('#drawerClose').addEventListener('click', closeDrawer);

  // ---------------- 顶栏 ----------------
  $$('[data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));

  function setView(v) {
    const stage = $('#stage');
    stage.className = 'stage ' + (v === 'elder' ? 'solo-elder' : v === 'console' ? 'solo-console' : '');
    $$('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
  }

  $('#btnReset').addEventListener('click', () => {
    localStorage.removeItem(LS_STORE);
    S.orders = D.seedOrders.map((o) => ({ ...o }));
    S.cert = {};
    persist();
    toast('演示数据已重置');
    render();
  });

  const rolePick = $('#rolePick');
  if (rolePick) {
    rolePick.innerHTML = Object.entries(ROLES)
      .map(([k, v]) => `<option value="${k}">${v.name} · ${v.who}</option>`).join('');
    rolePick.value = S.role;
    rolePick.addEventListener('change', () => setRole(rolePick.value));
  }

  const pick = $('#heroPick');
  if (pick) {
    pick.innerHTML = D.elders.map((e) => `<option value="${e.id}">${e.name} · ${e.age}岁 · ${e.group} · ${certText(e)}</option>`).join('');
    pick.value = S.elder.id;
    pick.addEventListener('change', () => {
      const e = D.elders.find((x) => x.id === pick.value);
      if (!e) return;
      S.elder = e;
      toast(`已切换：${e.name}（${e.age} 岁 · ${e.group}）`);
      switchTab('home');
    });
  }

  // ---------------- 启动 ----------------
  (async () => {
    const q = new URLSearchParams(location.search);
    S.demoEnabled = !!(await API.demoStatus().catch(() => null))?.enabled;
    if (rolePick) rolePick.closest('label').toggleAttribute('hidden', !S.demoEnabled);
    const demoButton = $('#demoConsoleOpen');
    if (demoButton) demoButton.hidden = !S.demoEnabled;
    if (!S.demoEnabled && session?.token === 'demo') {
      session = null;
      API.clearV2Token();
      localStorage.removeItem(LS_SESSION);
      route = { name: 'login', params: {} };
    }
    const demo = S.demoEnabled ? q.get('demo') : null;
    const demoSession = () => ({ token: 'demo', user: { phone: D.demoUser.phone, name: D.demoUser.name, role: '老人本人', elderId: D.hero.id } });

    if (demo === 'login' || demo === 'register' || demo === 'forgot') {
      session = null;
      localStorage.removeItem(LS_SESSION);
      route = { name: demo, params: {} };
    } else if (demo === 'certResult') {
      session = demoSession();
      localStorage.setItem(LS_SESSION, JSON.stringify(session));
      route = { name: 'certResult', params: {} };

    } else if (demo === 'voiceText') {
      session = demoSession();
      localStorage.setItem(LS_SESSION, JSON.stringify(session));
      S.elder = D.hero;
      voiceState = { phase: 'text', result: null, mode: 'text', typed: '' };
      route = { name: 'voice', params: {} };
    } else if (demo === 'taskResult') {
      session = demoSession();
      localStorage.setItem(LS_SESSION, JSON.stringify(session));
      S.elder = D.hero;
      taskResult = { kind: 'apply', item: D.tasks[0], no: 'XQB202610004102', operator: '村委 · 王会计', when: '2 小时内联系您' };
      route = { name: 'taskResult', params: {} };
    } else if (demo) {
      session = demoSession();
      localStorage.setItem(LS_SESSION, JSON.stringify(session));
      S.elder = D.hero;
      route = { name: demo, params: { id: q.get('id') || 'p1', no: q.get('no') || '' } };
    }

    if (session) {
      API.setToken(session.token || '');
      const uid = session.user && session.user.elderId;
      if (uid) {
        const hit = D.elders.find((x) => x.id === uid);
        if (hit) S.elder = hit;
      }
    }

    const cview = q.get('cview');
    if (cview) S.consoleView = cview;

    const roleQ = S.demoEnabled ? q.get('role') : null;
    if (roleQ && ROLES[roleQ]) {
      S.role = roleQ;
      if (!session) {
        session = demoSession();
        localStorage.setItem(LS_SESSION, JSON.stringify(session));
        S.elder = D.hero;
      }
      route = { name: ROLES[roleQ].home, params: {} };
      S.consoleView = roleQ === 'doctor' ? 'doctor' : roleQ === 'nurse' ? 'nurse' : 'village';
      const rp2 = document.getElementById('rolePick');
      if (rp2) rp2.value = roleQ;
    }
    const pQ = S.demoEnabled ? q.get('p') : null;
    if (pQ) route = { name: pQ, params: {} };
    const fsQ = q.get('fs');
    if (fsQ !== null) {
      S.fs = Math.max(0, Math.min(2, Number(fsQ) || 0));
      S.big = S.fs >= 1;
      localStorage.setItem('xqban.fs', String(S.fs));
    }
    const navQ = q.get('nav');
    if (navQ) { S.nav = navQ; S.consoleView = 'village'; }

    // 先尝试 V2.1（真实业务），失败也不阻断演示
    let v2ok = false;
    try {
      v2ok = !!session && await API.probe();
      if (v2ok) {
        if (session.user.accountId && session.token === 'demo' && !roleQ) {
          const actor = await API.restoreV2User().catch(() => null);
          if (actor?.id !== session.user.accountId) {
            await API.loginV2(PHONE_OF_ROLE[S.role], S.role);
            await API.switchDemoUser(session.user.accountId);
          }
        } else if (session.token !== 'demo' && API.getV2Token()) {
          const actor = await API.restoreV2User();
          S.role = actor.role;
        } else {
          await API.loginV2(session.token === 'demo' ? PHONE_OF_ROLE[S.role] : session.user.phone, S.role);
        }
        if (S.role === 'elder' && API.getV2Token()) {
          const fam = await API.familyContacts().catch(() => null);
          if (fam?.items) S.familyList = fam.items.map((c) => ({ name: c.name, relation: c.relation, phoneMask: c.phoneMask }));
        }
      }
    } catch (e) {
      v2ok = false;
      console.warn('[v2] 登录失败：', e && e.message);
    }
    if (!session) API.clearV2Token();
    const online = v2ok ? true : await API.probe(); // 回落探测原版 8011
    const entry = routeHistory();
    route = allowedRoute(readRoute() || route);
    writeRouteHistory('replaceState', entry && entry.hash === routeHash(route) ? entry.previous : null);
    render();
    if (v2ok) toast('已连接真实业务后端（V2.1）', 1600);
    else if (online) toast('已连接演示后端 /api/*（本地演示数据）', 1600);

    if (S.auto && S.demoEnabled) {
      if (!session) {
        session = demoSession();
        localStorage.setItem(LS_SESSION, JSON.stringify(session));
      }
      S.elder = D.hero;
      go('voice');
      runAutoDemo();
    }
  })();

  window.XQB_APP = { S, API, go, switchTab, get route() { return route; } };
})();
