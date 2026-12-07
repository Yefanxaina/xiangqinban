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
    nurse:   { name: '护理员', who: '刘小军', color: '#71579B', home: 'staffHome' },
    village: { name: '村委', who: '王会计', color: '#0E5238', home: 'villageHome' },
  };
  const PHONE_OF_ROLE = {
    elder: '13800000001', agent: '13800000002', village: '13800000003',
    family: '13800000004', doctor: '13800000005', nurse: '13800000005',
  };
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
    role: localStorage.getItem('xqban.role') || 'elder',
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
  const ELDER_ONLY = ['home', 'services', 'orders', 'me', 'voice', 'voiceText', 'certIdentity', 'certFace', 'certSubmit', 'certResult', 'call', 'policyList', 'policyDetail', 'tasks', 'task', 'taskResult', 'tutorial', 'check', 'profile', 'family', 'help', 'settings', 'about', 'orderDetail', 'voiceNav', 'catalog', 'itemDetail', 'progress'];
  const ROLE_PAGES = {
    family: ['familyHome', 'familyOrders', 'familyMe', 'orderDetail', 'catalog', 'itemDetail', 'progress', 'help', 'about'],
    doctor: ['staffHome', 'staffTasks', 'staffMe', 'call', 'help', 'about'],
    nurse: ['staffHome', 'staffTasks', 'staffMe', 'call', 'help', 'about'],
    village: ['villageHome', 'villageOrders', 'staffMe', 'orderDetail', 'catalog', 'itemDetail', 'progress', 'help', 'about'],
  };

  const ROLE_ROUTES = { elder: ['home', 'services', 'orders', 'me'], family: ['familyHome'], doctor: ['staffHome'], nurse: ['staffHome'], village: ['villageHome'] };
  const PUBLIC = ['login', 'register', 'forgot'];
  let route = { name: session ? 'home' : 'login', params: {} };
  let stack = [];
  // 通话状态只允许"重置"，永远不置 null，避免 go()/MOUNT.call() 空引用
  const CALL_IDLE = () => ({ status: 'idle', mounted: false, sessionId: null, peer: null, gateway: 'not_configured' });
  let callState = CALL_IDLE();
  let taskResult = null;
  let busy = false;
  let loadingTimer = null;

  function rememberRoute() {
    try { sessionStorage.setItem('xqban.route', JSON.stringify(route)); } catch (e) { /* ignore */ }
  }

  function go(name, params, opts) {
    loading(false);
    if (typeof carTimer !== 'undefined' && carTimer) { clearInterval(carTimer); carTimer = null; }
    stopCamera();
    stopVoice();
    faceStarted = false;
    if (callState) callState.mounted = false;
    if (!(opts && opts.replace) && route.name !== name) stack.push(route);
    route = { name, params: params || {} };
    try {
      const qs = new URLSearchParams(Object.entries(route.params || {}).map(([k, v]) => [k, String(v)])).toString();
      history.replaceState(null, '', '#' + route.name + (qs ? '?' + qs : ''));
    } catch (e) { /* ignore */ }
    render();
    rememberRoute();
    const body = $('.m-body');
    if (body) body.scrollTop = 0;
  }

  function back() {
    loading(false);
    if (typeof carTimer !== 'undefined' && carTimer) { clearInterval(carTimer); carTimer = null; }
    stopCamera();
    stopVoice();
    faceStarted = false;
    // callState 可能已被挂断流程置空，必须判空，否则 back() 抛错导致页面不返回
    if (callState) {
      if (callState.capTimer) { clearInterval(callState.capTimer); callState.capTimer = null; }
      callState.mounted = false;
    }
    route = stack.pop() || { name: 'home', params: {} };
    render();
  }

  function switchTab(name) {
    loading(false);
    if (typeof carTimer !== 'undefined' && carTimer) { clearInterval(carTimer); carTimer = null; }
    stack = [];
    stopCamera();
    stopVoice();
    faceStarted = false;
    if (callState) callState.mounted = false;
    route = { name, params: {} };
    render();
  }

  function setRole(role) {
    if (!ROLES[role]) return;
    // 换角色后重新登录 V2，确保令牌角色与界面一致（越权会被后端拒绝）
    if (API.getV2Token) {
      API.clearV2Token();
      API.loginV2(PHONE_OF_ROLE[role] || '13800000001').catch(() => {});
    }
    S.role = role;
    S.me = null;
    try { localStorage.setItem('xqban.role', role); } catch (e) {}
    S.consoleView = role === 'doctor' ? 'doctor' : role === 'nurse' ? 'nurse' : 'village';
    S.nav = 'overview';
    stack = [];
    route = { name: ROLES[role].home, params: {} };
    render();
    toast(`已切换到：${ROLES[role].name} · ${ROLES[role].who}`);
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
    home: '乡亲办', services: '服务大厅', orders: '我的办理', me: '我的',
    login: '登录', register: '注册', forgot: '找回密码',
    voice: '正在听您说', certIdentity: '养老金认证', certFace: '人脸核验', certSubmit: '办理中', certResult: '办理结果',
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
    const isTab = TABS.includes(route.name);
    const title = (route.name === 'voice' && voiceState.mode === 'text') ? '打字办事' : (NAV_TITLE[route.name] || '乡亲办');
    const online = API.online;
    return `<div class="m-nav">
      <div class="m-nav-left">${isTab || route.name === 'login' ? '' : `<button class="m-back" data-act="back">${ICON.back}</button>`}</div>
      <div class="m-nav-title">${esc(title)}${online === false ? '<i class="offline" title="演示后端未启动，使用本地模拟接口">本地</i>' : ''}</div>
      <div class="m-nav-right">
        <button class="m-bigbtn ${S.fs ? 'on' : ''}" data-act="toggle-big" title="字号">${['字', '大字', '特大'][S.fs || 0]}</button>
        <div class="m-capsule"><span class="dots">•••</span><span class="split"></span><span class="circle"></span></div>
      </div>
    </div>`;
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
      ['familyOrders', '办理', ICON.list],
      ['familyMe', '我的', ICON.me],
    ],
    doctor: [
      ['staffHome', '工作台', ICON.grid],
      ['staffTasks', '待办', ICON.list],
      ['staffMe', '我的', ICON.me],
    ],
    nurse: [
      ['staffHome', '工作台', ICON.grid],
      ['staffTasks', '任务', ICON.list],
      ['staffMe', '我的', ICON.me],
    ],
    village: [
      ['villageHome', '工作台', ICON.grid],
      ['villageOrders', '工单', ICON.list],
      ['staffMe', '我的', ICON.me],
    ],
  };

  function tabBar() {
    const items = ROLE_TAB_ITEMS[S.role] || ROLE_TAB_ITEMS.elder;
    return `<div class="m-tabbar">${items.map(([k, label, icon]) => `
      <button class="m-tab ${route.name === k ? 'on' : ''}" data-act="tab" data-tab="${k}">
        <span class="ico">${icon}</span><span class="lbl">${label}</span>
      </button>`).join('')}</div>`;
  }

  const PAGES = {};
  const MOUNT = {};
  function render() {
    if (!session && !PUBLIC.includes(route.name)) route = { name: 'login', params: {} };
    if (session && PUBLIC.includes(route.name) && !route.params.keep) route = { name: 'home', params: {} };

    // 角色与页面归属：每个身份只能待在自己那套页面里
    const def = ROLES[S.role] || ROLES.elder;
    const allowed = ROLE_PAGES[S.role];
    if (allowed && !allowed.includes(route.name)) route = { name: def.home, params: {} };
    if (!allowed && ELDER_ONLY.indexOf(route.name) < 0 && route.name !== 'login') {
      if (['familyHome', 'familyOrders', 'familyMe', 'staffHome', 'staffTasks', 'staffMe', 'villageHome', 'villageOrders'].includes(route.name)) {
        route = { name: 'home', params: {} };
      }
    }

    const pageRenderer = PAGES[route.name];
    if (typeof pageRenderer !== 'function') {
      console.error('[PAGE_NOT_FOUND]', route.name);
      const hostEl = $('#phone');
      if (hostEl) hostEl.innerHTML = statusBar() + navBar() + '<div class="m-body"><div class="page"><div class="page-h2">页面加载异常</div>' + '<p class="page-p">未找到页面：' + route.name + '</p>' + '<button class="btn btn-ghost btn-block" data-act="go" data-to="home">返回首页</button></div></div>';
      return;
    }
    const page = pageRenderer;
    const auth = PUBLIC.includes(route.name);
    $('#phone').classList.toggle('auth-mode', auth);
    $('#phone').classList.toggle('big', (S.fs || 0) >= 1);
    $('#phone').classList.toggle('big2', (S.fs || 0) >= 2);
    $('#phone').classList.toggle('green-top', S.role === 'elder' && route.name === 'home');

    const roleTabs = ROLE_TAB_ITEMS[S.role] || ROLE_TAB_ITEMS.elder;
    const isElderTab = roleTabs.some((it) => it[0] === route.name);
    const full = route.name === 'voiceNav';
    const html = full
      ? `${statusBar()}<div class="m-body vn-full">${page()}</div>`
      : `${statusBar()}${navBar()}<div class="m-body ${S.role === 'elder' ? '' : 'role-body'}">${page()}</div>${isElderTab ? (S.role !== 'elder' || !['orders', 'me'].includes(route.name) ? '' : fabMic()) + tabBar() : ''}`;
    const host = $('#phone');
    host.innerHTML = html;
    const mount = MOUNT[route.name];

    if (mount) { try { mount(); } catch (e) { console.error(e); } }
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
        <button class="btn btn-ghost btn-block" data-act="wx-login">微信一键登录</button>
      </div>

      <div class="auth-tip">演示账号：${D.demoUser.phone} / ${D.demoUser.password}（验证码固定 123456）</div>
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
        <div class="em-plus">+</div>
        <p class="em-desc">方言语音智能服务：支持多地方言识别与紧急求助</p>
        <button class="em-call" data-act="go" data-to="rescue">一键呼叫</button>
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
    if (!r) return '<div class="page"></div>';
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

  PAGES.orders = () => {
    const f = S.orderFilter;
    const list = S.orders.filter((o) => f === 'all' || (f === 'doing' ? o.status !== 'done' : o.status === 'done'));
    return `<div class="page">
      <div class="filter-bar">
        ${[['all', '全部'], ['doing', '办理中'], ['done', '已办结']].map(([k, t]) => `
          <button class="filter ${f === k ? 'on' : ''}" data-act="order-filter" data-f="${k}">${t}</button>`).join('')}
      </div>
      <div class="card list">
        ${list.length ? list.slice(0, 40).map((o) => `
          <div class="order-card" data-act="order-detail" data-no="${o.no}">
            <div class="oc-head">
              <span class="oc-type">${esc(o.type)}</span>
              ${o.status === 'done' ? pill('已办结', 'done') : pill('办理中', 'processing')}
            </div>
            <div class="oc-body">
              <div><span>办事编号</span><b>${esc(o.no)}</b></div>
              <div><span>办理时间</span><b>${ymd(o.createdAt)} ${hhmm(o.createdAt)}</b></div>
              <div><span>办理渠道</span><b>${esc(o.channel)}</b></div>
              <div><span>经办人</span><b>${esc(o.operator)}</b></div>
            </div>
            <div class="oc-foot">
              <span>${o.duration ? '用时 ' + o.duration + ' 秒' : '正在处理'}</span>
              <span class="oc-arrow">查看详情 ${ICON.chevron}</span>
            </div>
          </div>`).join('') : '<div class="empty">暂无记录</div>'}
      </div>
      <div class="page-foot">数据为虚构演示数据</div>
    </div>`;
  };

  // ---------------- 我的 ----------------
  PAGES.me = () => {
    const e = S.elder;
    const u = session ? session.user : { name: e.name, phone: D.demoUser.phone, role: '老人本人' };
    return `<div class="page">
      <div class="me-head">
        <div class="me-avatar">${big(ICON.person, 46)}</div>
        <div class="me-info">
          <div class="me-name">${esc(u.name)} <span class="me-role">${esc(u.role)}</span></div>
          <div class="me-phone">${esc(u.phone).replace(/(\d{3})\d{4}(\d{4})/, '$1****$2')}</div>
        </div>
      </div>

      <div class="me-cert card">
        <div class="mc-l">
          <div class="mc-t">养老金待遇资格认证</div>
          <div class="mc-d">${certText(e)} · 下次到期 ${esc(e.nextCertAt)}</div>
        </div>
        ${certOf(e) === 'done' ? pill('已认证', 'done') : `<button class="mc-btn" data-act="go" data-to="certIdentity">去认证</button>`}
      </div>

      <div class="card list">
        <div class="cell" data-act="go" data-to="profile"><span class="cell-label">我的档案</span><span class="cell-value">一户一档</span><span class="cell-arrow">${ICON.chevron}</span></div>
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
        <div class="cell" data-act="go" data-to="about"><span class="cell-label">关于乡亲办</span><span class="cell-value">v1.3 演示版</span><span class="cell-arrow">${ICON.chevron}</span></div>
      </div>

      <button class="btn btn-danger btn-block" data-act="logout">退出登录</button>
      <div class="page-foot">${esc(V.fullName)}<br>数据为虚构演示数据</div>
    </div>`;
  };
  // ---------------- 家属端 ----------------
  PAGES.familyHome = () => {
    const e = S.elder;
    const recent = S.orders.filter((o) => o.elderId === e.id).slice(0, 3);
    const certed = certOf(e) === 'done';
    return `<div class="page">
      <div class="role-head">
        <div class="rh-l">
          <div class="rh-k">家属端 · ${esc(ROLES.family.who)}</div>
          <div class="rh-t">我关注的老人</div>
        </div>
        <span class="rh-badge">已绑定</span>
      </div>

      <div class="idcard">
        <div class="id-avatar">${AVATAR_SVG}<div class="ring"></div></div>
        <div class="id-info">
          <div class="id-name">${esc(e.name)} <span class="id-chip">${certed ? '已认证' : '待认证'}</span></div>
          <div class="id-meta">${e.age} 岁 · ${esc(e.group)} · ${esc(e.living)}</div>
          <div class="id-last">下次认证到期 ${esc(e.nextCertAt)}</div>
        </div>
      </div>

      <div class="quick-2">
        <button class="qbtn" data-act="go" data-to="certIdentity">
          <span class="qbtn-ic" style="color:#17724F;background:#E8F1EC">${ICON.cert}</span>
          <span><b>${certed ? '查看认证记录' : '帮老人办认证'}</b><i>${certed ? '今年已办结' : '2 分钟，远程可办'}</i></span>
        </button>
        <button class="qbtn" data-act="tab" data-tab="orders">
          <span class="qbtn-ic" style="color:#2F6FA8;background:#E8EFF6">${ICON.list}</span>
          <span><b>办理进度</b><i>${recent.length} 条记录</i></span>
        </button>
        <button class="qbtn" data-act="service" data-svc="clinic">
          <span class="qbtn-ic" style="color:#C2703D;background:#FAEDE2">${ICON.clinic}</span>
          <span><b>联系村医</b><i>视频问诊</i></span>
        </button>
        <button class="qbtn" data-act="task" data-id="power">
          <span class="qbtn-ic" style="color:#71579B;background:#EEE9F6">${ICON.policy}</span>
          <span><b>代缴电费</b><i>村里代办</i></span>
        </button>
      </div>

      <div class="sec">
        <div class="sec-head"><h3>给您的提醒</h3></div>
        <div class="recent">
          <div class="rc">
            <span class="rc-ic" style="background:#FFF7EA;color:#C2703D">${ICON.policy}</span>
            <span class="rc-t"><b>寒潮预警</b><span>未来三天降温 8—10℃，记得提醒老人加衣</span></span>
          </div>
          <div class="rc">
            <span class="rc-ic" style="background:#E8F1EC;color:#17724F">${ICON.cert}</span>
            <span class="rc-t"><b>认证到期提醒</b><span>${esc(e.nextCertAt)} 到期，逾期会暂停发放</span></span>
            <span class="rc-s run">去办理</span>
          </div>
          <div class="rc">
            <span class="rc-ic" style="background:#E8EFF6;color:#2F6FA8">${ICON.clinic}</span>
            <span class="rc-t"><b>用药提醒</b><span>降压药每天早饭后 1 片</span></span>
          </div>
        </div>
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
      <div class="page-foot">家属端可见范围：仅与您绑定的老人</div>
    </div>`;
  };

  // ---------------- 家属：办理记录 ----------------
  PAGES.familyOrders = () => {
    const list = S.orders.filter((o) => o.elderId === S.elder.id);
    return `<div class="page">
      <div class="role-head">
        <div class="rh-l"><div class="rh-k">家属端 · ${esc(ROLES.family.who)}</div><div class="rh-t">办理记录</div></div>
        <span class="rh-badge">${list.length} 条</span>
      </div>
      <div class="recent">
        ${list.length ? list.slice(0, 20).map((o) => `
          <button class="rc" data-act="go" data-to="orderDetail" data-no="${o.no}">
            <span class="rc-ic" style="background:#E8F1EC;color:#17724F">${ICON[o.svc] || ICON.cert}</span>
            <span class="rc-t"><b>${esc(o.type)}</b><span>${ymd(o.createdAt).slice(5)} ${hhmm(o.createdAt)} · ${esc(o.operator)}</span></span>
            <span class="rc-s ${o.status === 'done' ? 'ok' : 'run'}">${o.status === 'done' ? '已办结' : '办理中'}</span>
          </button>`).join('') : '<div class="empty">还没有办理记录</div>'}
      </div>
      <div class="page-foot">只显示与您绑定老人相关的记录</div>
    </div>`;
  };

  // ---------------- 家属：我的 ----------------
  PAGES.familyMe = () => {
    const e = S.elder;
    return `<div class="page">
      <div class="role-head">
        <div class="rh-l"><div class="rh-k">家属端</div><div class="rh-t">${esc(ROLES.family.who)}</div></div>
        <span class="rh-badge">已实名</span>
      </div>

      <div class="idcard">
        <div class="id-avatar">${AVATAR_SVG}<div class="ring"></div></div>
        <div class="id-info">
          <div class="id-name">${esc(e.name)} <span class="id-chip">${certOf(e) === 'done' ? '已认证' : '待认证'}</span></div>
          <div class="id-meta">${e.age} 岁 · ${esc(e.group)} · 已绑定 2 位家属</div>
          <div class="id-last">下次认证到期 ${esc(e.nextCertAt)}</div>
        </div>
      </div>

      <div class="card pad" style="margin-top:10px">
        <div class="kv"><span>我的手机</span><b>136****2210</b></div>
        <div class="kv"><span>与老人关系</span><b>女儿</b></div>
        <div class="kv"><span>绑定状态</span><b>已绑定 · 可代办</b></div>
      </div>

      <div class="card pad" style="margin-top:10px">
        <div class="cell" data-act="go" data-to="help"><span class="cell-label">帮助与客服</span><span class="cell-arrow">${ICON.chevron}</span></div>
        <div class="cell" data-act="go" data-to="about"><span class="cell-label">关于乡亲办</span><span class="cell-arrow">${ICON.chevron}</span></div>
      </div>

      <div class="page-foot">家属账号仅能查看已绑定老人的信息</div>
    </div>`;
  };

  // ---------------- 医护：待办 ----------------
  PAGES.staffTasks = () => {
    const d = S.doctor;
    const isNurse = S.role === 'nurse';
    const calls = d ? d.pending.slice(0, 6) : [];
    const follows = d ? d.followUps.slice(0, 8) : [];
    return `<div class="page">
      <div class="role-head">
        <div class="rh-l"><div class="rh-k">${isNurse ? '护理员端' : '村医端'} · ${esc(ROLES[S.role].who)}</div><div class="rh-t">${isNurse ? '随访任务' : '待办与随访'}</div></div>
        <span class="rh-badge">${esc(V.clinic)}</span>
      </div>

      ${isNurse ? '' : `
      <div class="sec" style="margin-top:0">
        <div class="sec-head"><h3>待接诊</h3><span class="sec-tip">${calls.length} 条</span></div>
        <div class="recent">
          ${calls.length ? calls.map((o) => `
            <button class="rc" data-act="call" data-type="clinic">
              <span class="rc-ic" style="background:#E8EFF6;color:#2F6FA8">${ICON.clinic}</span>
              <span class="rc-t"><b>${esc(o.elderName)} · ${esc(o.type)}</b><span>${esc(o.channel)} · ${hhmm(o.createdAt)}</span></span>
              <span class="rc-s run">回拨</span>
            </button>`).join('') : '<div class="empty">暂无待接诊</div>'}
        </div>
      </div>`}

      <div class="sec" style="${isNurse ? 'margin-top:0' : ''}">
        <div class="sec-head"><h3>慢病随访</h3><span class="sec-tip">${follows.length} 人</span></div>
        <div class="recent">
          ${follows.map((e, i) => `
            <button class="rc" data-act="call" data-type="clinic">
              <span class="rc-ic" style="background:${isNurse ? '#EEE9F6' : '#E8F1EC'};color:${isNurse ? '#71579B' : '#17724F'}">${i + 1}</span>
              <span class="rc-t"><b>${esc(e.name)} · ${esc(e.group)}</b><span>${esc(e.chronic)} · 上次 ${esc(e.lastVisit)}</span></span>
              <span class="rc-s ${i < 3 ? 'ok' : 'run'}">${i < 3 ? '已打卡' : (isNurse ? '待上门' : '随访')}</span>
            </button>`).join('')}
        </div>
      </div>
      <div class="page-foot">任务按路线排序，一次上门尽量多办几件</div>
    </div>`;
  };

  // ---------------- 医护 / 村委：我的 ----------------
  PAGES.staffMe = () => {
    const me = S.me && S.me.role === S.role ? S.me : null;
    const data = me || { name: ROLES[S.role].who, org: V.clinic, title: ROLES[S.role].name, phone: '—', stats: [] };
    return `<div class="page">
      <div class="role-head">
        <div class="rh-l"><div class="rh-k">${ROLES[S.role].name}</div><div class="rh-t">${esc(data.name)}</div></div>
        <span class="rh-badge">${esc(data.title || '已实名')}</span>
      </div>

      <div class="stat-row">
        ${(data.stats || []).length ? data.stats.map((s) => `<div class="stat"><b>${s.v}</b><span>${esc(s.k)}</span></div>`).join('') : '<div class="stat"><b>—</b><span>加载中</span></div><div class="stat"><b>—</b><span>加载中</span></div><div class="stat"><b>—</b><span>加载中</span></div>'}
      </div>

      <div class="card pad">
        <div class="kv"><span>所属机构</span><b>${esc(data.org || V.clinic)}</b></div>
        <div class="kv"><span>手机号</span><b>${esc(data.phone || '—')}</b></div>
        <div class="kv"><span>角色权限</span><b>${esc(data.title || ROLES[S.role].name)}</b></div>
      </div>

      <div class="card pad" style="margin-top:10px">
        <div class="cell" data-act="go" data-to="help"><span class="cell-label">值班与排班</span><span class="cell-value">本周已排</span><span class="cell-arrow">${ICON.chevron}</span></div>
        <div class="cell" data-act="go" data-to="about"><span class="cell-label">关于乡亲办</span><span class="cell-arrow">${ICON.chevron}</span></div>
      </div>

      <div class="page-foot">账号由村委统一下发，权限按角色区分；工作人员不能以老人身份办理业务</div>
    </div>`;
  };

  MOUNT.staffMe = async () => {
    if (S.me && S.me.role === S.role) return;
    const r = await API.call('meProfile', { role: S.role });
    if (r && r.code === 0) { S.me = r.data; render(); }
  };

  // ---------------- 村委：工单 ----------------
  PAGES.villageOrders = () => {
    const live = S.orders.filter((o) => o.status !== 'done');
    const list = S.orders.slice(0, 20);
    return `<div class="page">
      <div class="role-head">
        <div class="rh-l"><div class="rh-k">村委端 · ${esc(ROLES.village.who)}</div><div class="rh-t">工单</div></div>
        <span class="rh-badge">进行中 ${live.length}</span>
      </div>
      <div class="filter-bar scroll">
        <button class="filter on">全部</button>
        <button class="filter">社保</button>
        <button class="filter">医保</button>
        <button class="filter">民政</button>
        <button class="filter">卫健</button>
      </div>
      <div class="recent">
        ${list.map((o) => `
          <button class="rc" data-act="go" data-to="orderDetail" data-no="${o.no}">
            <span class="rc-ic" style="background:#F3F1EB;color:#3C4B43">${esc(lineOf(o).slice(0, 1))}</span>
            <span class="rc-t"><b>${esc(o.elderName)} · ${esc(o.type)}</b><span>${ymd(o.createdAt).slice(5)} ${hhmm(o.createdAt)} · ${esc(o.operator)}</span></span>
            <span class="rc-s ${o.status === 'done' ? 'ok' : 'run'}">${o.status === 'done' ? '已办结' : '办理中'}</span>
          </button>`).join('')}
      </div>
      <div class="page-foot">完整台账在右侧工作台</div>
    </div>`;
  };

  // ---------------- 医护端（村医 / 护理员） ----------------
  PAGES.staffHome = () => {
    const isDoctor = S.role === 'doctor';
    const d = S.doctor;
    const pending = d ? d.pending.slice(0, 3) : [];
    const follows = d ? d.followUps.slice(0, 4) : [];
    return `<div class="page">
      <div class="role-head">
        <div class="rh-l">
          <div class="rh-k">${isDoctor ? '村医端' : '护理员端'} · ${esc(ROLES[S.role].who)}</div>
          <div class="rh-t">${isDoctor ? '今天的病人' : '今天的随访'}</div>
        </div>
        <span class="rh-badge">${esc(V.clinic)}</span>
      </div>

      <div class="stat-row">
        <div class="stat"><b>${isDoctor ? (d ? d.stats.pending : 0) : 5}</b><span>${isDoctor ? '待接诊' : '待随访'}</span></div>
        <div class="stat"><b>${isDoctor ? (d ? d.stats.todayCalls : 0) : 8}</b><span>${isDoctor ? '今日已接诊' : '今日已完成'}</span></div>
        <div class="stat"><b>${isDoctor ? (d ? d.stats.bedridden : 0) : 3}</b><span>${isDoctor ? '卧床需上门' : '需入户'}</span></div>
      </div>

      ${isDoctor ? `
        <div class="sec">
          <div class="sec-head"><h3>待接诊</h3><span class="sec-tip">实时</span></div>
          <div class="recent">
            ${pending.length ? pending.map((o) => `
              <button class="rc" data-act="call" data-type="clinic">
                <span class="rc-ic" style="background:#E8EFF6;color:#2F6FA8">${ICON.clinic}</span>
                <span class="rc-t"><b>${esc(o.elderName)} · ${esc(o.type)}</b><span>${esc(o.channel)} · ${hhmm(o.createdAt)}</span></span>
                <span class="rc-s run">回拨</span>
              </button>`).join('') : '<div class="empty">暂无待接诊</div>'}
          </div>
        </div>

        <div class="sec">
          <div class="sec-head"><h3>今天要随访</h3><span class="sec-tip">慢病</span></div>
          <div class="recent">
            ${follows.map((e2) => `
              <button class="rc" data-act="call" data-type="clinic">
                <span class="rc-ic" style="background:#E8F1EC;color:#17724F">${ICON.person}</span>
                <span class="rc-t"><b>${esc(e2.name)} · ${esc(e2.chronic)}</b><span>${e2.age} 岁 · 上次 ${esc(e2.lastVisit)}</span></span>
                <span class="rc-s ok">随访</span>
              </button>`).join('')}
          </div>
        </div>

        <div class="sec">
          <button class="btn btn-primary btn-block" data-act="tab" data-tab="staffTasks">查看今日接诊与随访</button>
        </div>
      ` : `
        <div class="sec">
          <div class="sec-head"><h3>今日随访任务</h3><span class="sec-tip">5 户</span></div>
          <div class="recent">
            ${follows.map((e2, i) => `
              <div class="rc">
                <span class="rc-ic" style="background:#EEE9F6;color:#71579B">${i + 1}</span>
                <span class="rc-t"><b>${esc(e2.name)} · ${esc(e2.group)}</b><span>测血压 · 上次 ${esc(e2.lastVisit)}</span></span>
                <span class="rc-s ${i === 0 ? 'run' : 'ok'}">${i === 0 ? '待上门' : '待打卡'}</span>
              </div>`).join('')}
          </div>
        </div>

        <div class="sec">
          <div class="sec-head"><h3>快捷记录</h3></div>
          <div class="quick-2">
            <button class="qbtn"><span class="qbtn-ic" style="color:#BE4A3F;background:#F8E9E7">${ICON.rescue}</span><span><b>录血压</b><i>随手记一条</i></span></button>
            <button class="qbtn"><span class="qbtn-ic" style="color:#2F6FA8;background:#E8EFF6">${ICON.clinic}</span><span><b>护理记录</b><i>拍照上传</i></span></button>
          </div>
        </div>
      `}
      <div class="page-foot">${isDoctor ? '接诊记录自动归档到老人一户一档' : '随访记录同步给村医与村委'}</div>
    </div>`;
  };

  // ---------------- 村委移动端 ----------------
  PAGES.villageHome = () => {
    const pending = D.elders.filter((e) => certOf(e) === 'pending').length;
    const overdue = D.elders.filter((e) => certOf(e) === 'overdue').length;
    const liveCount = S.orders.filter((o) => o.status !== 'done').length;
    return `<div class="page">
      <div class="role-head">
        <div class="rh-l">
          <div class="rh-k">村委端 · ${esc(ROLES.village.who)}</div>
          <div class="rh-t">今天的活</div>
        </div>
        <span class="rh-badge">${esc(V.name)}</span>
      </div>

      <div class="stat-row">
        <div class="stat"><b>${liveCount}</b><span>待办工单</span></div>
        <div class="stat"><b>${pending}</b><span>待认证</span></div>
        <div class="stat"><b>${overdue}</b><span>已逾期</span></div>
      </div>

      <div class="quick-2">
        <button class="qbtn" data-act="go" data-to="tasks">
          <span class="qbtn-ic" style="color:#17724F;background:#E8F1EC">${ICON.grid}</span>
          <span><b>代办一件事</b><i>17 项可办</i></span>
        </button>
        <button class="qbtn" data-act="go" data-to="policyList">
          <span class="qbtn-ic" style="color:#C2703D;background:#FAEDE2">${ICON.policy}</span>
          <span><b>发政策</b><i>方言播报</i></span>
        </button>
        <button class="qbtn" data-act="call" data-type="family">
          <span class="qbtn-ic" style="color:#2F6FA8;background:#E8EFF6">${ICON.family}</span>
          <span><b>联系老人</b><i>直接视频</i></span>
        </button>
        <button class="qbtn" data-act="tab" data-tab="orders">
          <span class="qbtn-ic" style="color:#71579B;background:#EEE9F6">${ICON.list}</span>
          <span><b>看工单</b><i>${S.orders.length} 条</i></span>
        </button>
      </div>

      <div class="sec">
        <div class="sec-head"><h3>逾期要督办</h3><span class="sec-tip">${overdue} 人</span></div>
        <div class="recent">
          ${D.elders.filter((e) => certOf(e) === 'overdue').slice(0, 4).map((e) => `
            <button class="rc" data-act="call" data-type="family">
              <span class="rc-ic" style="background:#F8E9E7;color:#BE4A3F">${ICON.person}</span>
              <span class="rc-t"><b>${esc(e.name)} · ${esc(e.group)}</b><span>${e.age} 岁 · 到期 ${esc(e.nextCertAt)}</span></span>
              <span class="rc-s run">催办</span>
            </button>`).join('')}
        </div>
      </div>

      <div class="sec">
        <button class="btn btn-ghost btn-block" data-act="go" data-to="posts">进入村委工作台（右侧）</button>
      </div>
      <div class="page-foot">完整台账与配置在右侧工作台</div>
    </div>`;
  };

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
  const certFlow = { elder: null, step: 0, action: 0, progress: 0, order: null, receipt: null, camOk: false };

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
        <button class="btn btn-primary btn-block" data-act="cert-start">是本人，开始认证</button>
        <button class="btn btn-ghost btn-block" data-act="cert-proxy">本人不在，呼叫代办员上门</button>
      </div>
      <div class="tips">认证由公安人口库核验身份，人脸信息仅用于本次比对，不留存原图。</div>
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

  PAGES.certFace = () => {
    const acts = ['眨眨眼', '张张嘴', '向右转头'];
    const a = certFlow.action;
    return `<div class="page">
      ${stepBar(2)}
      <div class="face-stage">
        <div class="face-cam ${certFlow.camOk === false ? 'no-cam' : ''}">
          <video id="camVideo" playsinline muted class="cam"></video>
          <div class="face-fallback">${big(ICON.person, 96)}</div>
          <div class="face-oval"></div>
          <div class="face-line"></div>
        </div>
        <div class="face-tip" id="faceTip">${acts[Math.min(a, 2)]}</div>
        <div class="face-sub">把手机拿稳，看着屏幕，按提示做动作</div>
        <div class="acts">
          ${acts.map((x, i) => `<span class="act ${i < a ? 'done' : i === a ? 'now' : ''}">${i < a ? '✓ ' : ''}${x}</span>`).join('')}
        </div>
        <div class="progress"><i id="faceBar" style="width:${certFlow.progress}%"></i></div>
        ${S.devMode ? '<button class="btn btn-ghost btn-block sm" data-act="face-skip">[仅开发] 跳过动作（模拟结果，不代表认证通过）</button>' : ''}
      </div>
      <div class="tips">画面检查：检测到人脸、光线正常。这只能说明画面中有人脸，${S.devMode ? '' : '不代表已确认为本人；'}活体与身份比对需接入合规核验服务。</div>
    </div>`;
  };

  let faceStarted = false;
  let callReturn = 'home';
  let endingCall = false;
  let startingCall = false;
  MOUNT.certFace = async () => {
    if (faceStarted) return;
    faceStarted = true;
    const v = $('#camVideo');
    const okCam = await startCamera(v);
    certFlow.camOk = okCam;
    const stage = $('.face-cam');
    if (stage) stage.classList.toggle('no-cam', !okCam);
    if (route.name !== 'certFace') return;
    runFace();
  };

  async function runFace() {
    const stepMs = 1500;
    certFlow.action = 0;
    certFlow.progress = 0;
    if (route.name !== 'certFace') return;

    const start = Date.now();
    const total = stepMs * 3;
    const tick = () => {
      if (route.name !== 'certFace') return;
      const el = Date.now() - start;
      certFlow.progress = Math.min(100, Math.round((el / total) * 100));
      certFlow.action = Math.min(2, Math.floor(el / stepMs));
      const bar = $('#faceBar');
      if (bar) bar.style.width = certFlow.progress + '%';
      const tip = $('#faceTip');
      if (tip) tip.textContent = ['眨眨眼', '张张嘴', '向右转头'][certFlow.action];
      $$('.act').forEach((node, i) => {
        node.className = 'act' + (i < certFlow.action ? ' done' : i === certFlow.action ? ' now' : '');
        node.textContent = (i < certFlow.action ? '✓ ' : '') + ['眨眨眼', '张张嘴', '向右转头'][i];
      });
      if (el < total) later(100, tick);
      else finishFace();
    };
    later(100, tick);
  }

  async function finishFace() {
    if (route.name !== 'certFace') return;
    loading(true, '正在比对人像…');
    const [live, cmp] = await Promise.all([API.call('faceLiveness', {}), API.call('faceCompare', {})]);
    loading(false);
    if (!live.data || !live.data.passed) { toast('活体检测未通过，请重试'); return; }
    certFlow.liveness = live.data;
    certFlow.compare = cmp.data;
    go('certSubmit', { replace: true });
  }

  PAGES.certSubmit = () => `<div class="page">
    ${stepBar(3)}
    <div class="submit-stage">
      <div class="sub-ring"><span id="subPct">0%</span></div>
      <div class="sub-title">正在为您办理</div>
      <div class="sub-sub">不用您操作，坐着等一等就好</div>
    </div>
    <div class="card pad">
      <div class="sub-steps" id="subSteps">
        ${['人脸比对', '核对参保与待遇状态', '对接人社厅认证系统', '生成电子回执'].map((t, i) => `
          <div class="ss" data-i="${i}"><i class="ss-dot"></i><span>${t}</span><em>等待</em></div>`).join('')}
      </div>
    </div>
  </div>`;

  MOUNT.certSubmit = () => { runSubmit(); };

  async function runSubmit() {
    const steps = ['人脸比对通过，相似度 96.8%', '参保状态正常，无重复领取', '人社厅认证接口返回：认证成功', '电子回执已生成，同步至村级台账'];
    const el = $('#subSteps');
    for (let i = 0; i < steps.length; i++) {
      if (route.name !== 'certSubmit') return;
      const node = el && el.querySelector(`.ss[data-i="${i}"]`);
      if (node) { node.classList.add('on'); node.querySelector('em').textContent = '进行中'; }
      await new Promise((r) => setTimeout(r, 650));
      if (route.name !== 'certSubmit') return;
      if (node) { node.classList.remove('on'); node.classList.add('done'); node.querySelector('em').textContent = '完成'; }
      const pct = $('#subPct');
      if (pct) pct.textContent = Math.round(((i + 1) / steps.length) * 100) + '%';
      if (certFlow.order) await API.call('orderStep', { no: certFlow.order.no, step: i + 1, event: steps[i] });
    }
    const res = await API.call('certSubmit', { elderId: S.elder.id });
    certFlow.receipt = res.data;
    S.cert[S.elder.id] = 'done';
    if (certFlow.order) {
      const upd = await API.call('orderStep', { no: certFlow.order.no, step: 4, done: true, result: '认证通过', event: '认证通过，回执已生成' });
      syncOrder(upd.data);
    }
    persist();
    go('certResult', { replace: true });
  }

  function syncOrder(o) {
    if (!o) return;
    const i = S.orders.findIndex((x) => x.no === o.no);
    if (i >= 0) S.orders[i] = { ...S.orders[i], ...o };
    else S.orders.unshift(o);
    persist();
  }

  PAGES.certResult = () => {
    const r = certFlow.receipt || {};
    const e = S.elder;
    return `<div class="page">
      <div class="result-head">
        <div class="ok-ring">${ICON.check}</div>
        <h2>养老金认证完成</h2>
        <p>今年的待遇资格认证已经办好，<br>钱会照常打到卡上，不用再跑镇上。</p>
      </div>
      <div class="card pad receipt">
        <div class="kv"><span>办事编号</span><b class="mono">${esc(r.receiptNo || 'YAZR2026******')}</b></div>
        <div class="kv"><span>认证结果</span><b style="color:#0e8a3e">${esc(r.result || '认证通过')}</b></div>
        <div class="kv"><span>有效期至</span><b>${esc(r.validUntil || '2027-09-30')}</b></div>
        <div class="kv"><span>办理渠道</span><b>${esc(r.channel || '乡亲办 · 语音')}</b></div>
        <div class="kv"><span>认证机构</span><b>${esc(r.agency || '延安市宝塔区人社局')}</b></div>
      </div>
      <div class="sec">
        <button class="btn btn-primary btn-block" data-act="speak-result">再听一遍结果</button>
        <button class="btn btn-ghost btn-block" data-act="tab" data-tab="orders">查看办理记录</button>
        <button class="btn btn-ghost btn-block" data-act="tab" data-tab="home">回首页</button>
      </div>
      <div class="tips">女儿 ${esc(e.child.name)} 的手机会同步收到一条办理完成的通知。</div>
    </div>`;
  };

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
      ${ev ? '平台只负责通知值班人员与家属，120 需本人或家属直接拨打，平台不代拨。' : '未取得正式对接前，平台不会自动向 120 报警。'}
      ${ev && ev.gateway === 'not_configured' ? '<br>短信/电话网关未配置：以上仅为待通知记录，尚未真实送达。' : ''}
    </div>

    <button class="btn btn-ghost btn-block" data-act="tab" data-tab="home">回首页</button>
  </div>`;
  };

  MOUNT.rescue = () => {
    if (S.rescueState && S.rescueState.event) return;   // 已发起，不重复创建
    S.rescueState = { loading: true };
    (async () => {
      try {
        if (!API.getV2Token()) throw new Error('未连接办理服务');
        const ev = await API.createEmergency('urgent');
        S.rescueState = { event: ev };
      } catch (e) {
        S.rescueState = { error: (e && e.message) || '未知错误' };
      }
      render();
    })();
  };

  function typeLabel(x) {
    return x === 'family' ? '家属' : x === 'doctor' ? '值班村医' : x === 'village' ? '值班村委' : x === 'manager' ? '紧急责任人' : '联系人';
  }

  // ---------------- 视频通话 ----------------
  callState = Object.assign(CALL_IDLE(), { type: 'family' });

  PAGES.call = () => {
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
    // 会话无效（已结束/已重置）时不允许挂载通话页，直接回首页，避免读空对象
    if (!callState || callState.status === 'idle' || (!callState.sessionId && !callState.peer)) {
      toast('通话已结束');
      go(callReturn || 'home', {}, { replace: true });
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
  PAGES.policyList = () => {
    const tags = ['全部', ...Array.from(new Set(D.policies.map((p) => p.tag)))];
    const list = D.policies.filter((p) => S.policyTag === '全部' || p.tag === S.policyTag);
    return `<div class="page">
      <div class="sync-bar">
        <span class="sb-l">政策库最近更新 <b>${S.policySyncAt ? hhmm(S.policySyncAt) : '08:00'}</b>${S.policySyncAt ? '（刚同步）' : ''}</span>
        <button class="sb-btn" data-act="policy-sync">同步最新</button>
      </div>
      ${(S.synced || []).length ? `<div class="sync-new">
        <div class="sn-t">刚同步到 ${S.synced.length} 条</div>
        ${S.synced.map((n) => `<div class="sn-row"><span class="pr-tag">${esc(n.tag)}</span><b>${esc(n.title)}</b><i>${esc(n.at)}</i></div>`).join('')}
      </div>` : ''}
      <div class="filter-bar scroll">
        ${tags.map((t) => `<button class="filter ${S.policyTag === t ? 'on' : ''}" data-act="policy-tag" data-tag="${t}">${t}</button>`).join('')}
      </div>
      <div class="card list">
        ${list.map((p) => `
          <div class="policy-row" data-act="policy" data-id="${p.id}">
            <div class="pr-top">
              <span class="pr-tag">${esc(p.tag)}</span>
              <span class="pr-title">${esc(p.title)}</span>
              ${p.hot ? '<i class="pr-hot">热</i>' : ''}
            </div>
            <div class="pr-sum">${esc(p.summary)}</div>
            <div class="pr-meta">${esc(p.source)} · ${esc(p.date)}
              <button class="pr-play" data-act="speak-policy" data-id="${p.id}">听一遍</button>
            </div>
          </div>`).join('')}
      </div>
      <div class="page-foot">政策内容为演示文本，具体标准以宝塔区相关部门公布为准</div>
    </div>`;
  };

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
      ['养老金认证', '双手比出“人脸”再点头，表示眨眨眼', '#17724F'],
      ['紧急救助', '握拳敲两下胸口，再指电话', '#BE4A3F'],
      ['远程问诊', '食指指太阳穴，再做听诊动作', '#2F6FA8'],
      ['亲情连线', '两手食指相对，表示视频通话', '#C2703D'],
      ['政策播报', '手掌贴耳，再向前摊开', '#71579B'],
      ['找人代办', '食指画圈后指向自己', '#3C4B43'],
    ];
    return `<div class="page">
      <div class="sec pad-top"><h2 class="page-h2">手语视频教程</h2><p class="page-p">给听障老人和家属看，每个动作 30 秒</p></div>
      <div class="sign-grid">
        ${items.map(([n, d, c]) => `
          <button class="sign-card" data-act="sign-play" data-n="${esc(n)}">
            <span class="sign-poster" style="--sc:${c}">
              <span class="sign-play">▶</span>
            </span>
            <span class="sign-t">${esc(n)}</span>
            <span class="sign-d">${esc(d)}</span>
            <span class="sign-cap">带字幕</span>
          </button>`).join('')}
      </div>
      <div class="tips">演示环境未内置视频文件；正式版每个动作配 30 秒手语短视频 + 大字幕</div>
    </div>`;
  };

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
      </div>
    </div>`;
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
      <div class="about-ver">v1.3 演示版</div>
    </div>
    <div class="card pad">
      <p class="pd-p">乡亲办是面向偏远乡村留守老人的方言语音办事小程序：老人只要开口说一句延安话，系统完成方言转写、意图识别、服务匹配与任务分派，把养老金认证、紧急救助、远程问诊、亲情连线、政策播报直接办结。</p>
      <p class="pd-p">本项目基于${esc(V.fullName)}实地调研设计，服务对象 ${V.elders} 位老人，老龄化率 ${V.agingRate}。</p>
    </div>
    <div class="card pad">
      <div class="kv"><span>技术栈</span><b>小程序形态 · 原生 JS · 零依赖演示后端</b></div>
      <div class="kv"><span>语音</span><b>延安方言识别引擎（演示）</b></div>
      <div class="kv"><span>数据</span><b>全部虚构，仅用于产品演示</b></div>
    </div>
    <div class="page-foot">© 2026 乡亲办演示版</div>
  </div>`;

  // ---------------- 事项目录（六入口） ----------------
  const CAT_TEXT = { health: '远程问诊', social: '社保服务', medical: '医保服务', civil: '养老服务', life: '惠农服务', general: '产业服务' };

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
          <div class="list-row" data-act="catalog-item" data-code="${esc(it.code)}">
            <span class="lr-ico" style="color:#17724F;background:#E8F1EC">${ICON.list}</span>
            <span class="lr-main">
              <b>${esc(it.name)}</b>
              <i>${esc(it.channel)} · ${it.post ? esc(it.post.title) : '待分派'}</i>
            </span>
            <span class="lr-right"><span class="mini-btn">${it.assignable ? '可办理' : '待分派'}</span></span>
          </div>`).join('')}
      </div>
      <div class="tips">事项材料与依据以当地现行规定为准；村委负责协助与转交，不代表官方审批结果。</div>
    </div>`;
  };

  MOUNT.catalog = () => {
    const cat = route.params.category || '';
    S.catalog = { loading: true, items: [] };
    (async () => {
      try {
        if (!API.getV2Token()) throw new Error('未连接办理服务');
        const r = await API.catalog(cat);
        S.catalog = { items: (r.items || []), loading: false };
      } catch (e) {
        S.catalog = { items: [], loading: false, error: (e && e.message) || '未知错误' };
      }
      if (route.name === 'catalog') render();
    })();
  };

  PAGES.itemDetail = () => {
    const it = S.itemDetail || {};
    if (it.loading) return '<div class="page"><div class="loading-card">正在加载…</div></div>';
    if (it.error) return `<div class="page"><div class="card pad" style="color:#B3261E">加载失败：${esc(it.error)}</div></div>`;
    return `<div class="page">
      <div class="sec pad-top">
        <h2 class="page-h2">${esc(it.name || '事项')}</h2>
        <p class="page-p">${esc(it.channel || '')}</p>
      </div>
      <div class="card pad">
        <div class="kv"><span>责任岗位</span><b>${it.post ? esc(it.post.title) : '待分派'}</b></div>
        <div class="kv"><span>响应时限</span><b>${it.slaHours ? it.slaHours + ' 小时内' : '以村里通知为准'}</b></div>
        <div class="kv"><span>政策依据</span><b>${esc(it.source || '以当地现行规定为准')}</b></div>
      </div>
      <div class="sec">
        <div class="sec-head"><h3>需要带什么</h3></div>
        <div class="card pad">
          ${(it.materials || []).length
            ? (it.materials || []).map((m) => `<span class="tag-chip">${esc(m)}</span>`).join('')
            : '<div class="empty">材料以村委现场告知为准</div>'}
        </div>
      </div>
      ${it.assignable === false ? '<div class="tips">该事项暂无对应岗位负责人，提交后将转村委待分派。</div>' : ''}
      <div class="sec">
        <button class="btn btn-primary btn-block" data-act="item-submit" data-code="${esc(it.code || '')}">让村里帮我办</button>
      </div>
      <div class="tips">提交后会生成真实工单，可在「办到哪了」查看进度。</div>
    </div>`;
  };

  MOUNT.itemDetail = () => {
    const code = route.params.code;
    S.itemDetail = { loading: true };
    (async () => {
      try {
        const it = await API.catalogItem(code);
        S.itemDetail = it;
      } catch (e) {
        S.itemDetail = { error: (e && e.message) || '未知错误' };
      }
      if (route.name === 'itemDetail') render();
    })();
  };

  PAGES.progress = () => {
    const p = S.progress;
    if (!p) return '<div class="page"><div class="loading-card">正在加载办理进度…</div></div>';
    if (p.error) return `<div class="page"><div class="card pad" style="color:#B3261E">${esc(p.error)}</div></div>`;
    const o = p.order || {};
    return `<div class="page">
      <div class="sec pad-top">
        <h2 class="page-h2">${esc(p.item ? p.item.name : o.itemName || '办理进度')}</h2>
        <p class="page-p">工单 ${esc(o.no || '')} · ${esc(o.platformState || '')}</p>
      </div>
      <div class="card pad">
        <div class="kv"><span>当前负责人</span><b>${esc(o.assignee || '待分派')}</b></div>
        <div class="kv"><span>办理渠道</span><b>${esc(p.item ? p.item.channel : '—')}</b></div>
        <div class="kv"><span>能否办结</span><b>${p.completion && p.completion.canClose ? '可以' : '还不能'}</b></div>
        ${p.completion && !p.completion.canClose ? `<div class="kv"><span>原因</span><b>${esc(p.completion.blockedReason || '')}</b></div>` : ''}
      </div>
      <div class="sec">
        <div class="sec-head"><h3>办理过程</h3></div>
        <div class="card pad timeline">
          ${(p.timeline || []).map((e, i) => `<div class="tl ${i === (p.timeline || []).length - 1 ? 'on' : ''}"><span class="tl-dot"></span><div><i>${hhmmss(e.at)}</i><b>${esc(e.to || '')}${e.note ? ' · ' + esc(e.note) : ''}</b></div></div>`).join('') || '<div class="empty">暂无进度</div>'}
        </div>
      </div>
      <div class="sec">
        <div class="sec-head"><h3>01 还缺什么材料</h3></div>
        <div class="card pad">
          ${(S.checklist && S.checklist.items || []).length
            ? S.checklist.items.map((m) => `<div class="kv"><span>${esc(m.name)}</span><b><i class="ev-state ${m.status === 'verified' ? 'ok' : 'wait'}">${m.status === 'verified' ? '已核验' : '待补交'}</i></b></div>`).join('')
            : '<div class="empty">该事项未配置材料清单</div>'}
        </div>
      </div>

      <div class="sec">
        <div class="sec-head"><h3>02 怎么补交</h3></div>
        <div class="card pad"><div class="kv"><span>方式</span><b>请携带材料联系村委工作人员办理补交（线上上传尚未开通）</b></div></div>
      </div>

      <div class="sec">
        <div class="sec-head"><h3>03 交给谁了</h3></div>
        <div class="card pad">
          ${(p.assignments || []).filter((a) => /转交/.test(a.reason || '')).length
            ? (p.assignments || []).filter((a) => /转交/.test(a.reason || '')).map((a) => `<div class="kv"><span>${hhmm(a.at)}</span><b>${esc(a.reason)}</b></div>`).join('')
            : '<div class="empty">尚未转交；转交后会显示接收单位与说明</div>'}
          <div class="tips">“已登记转交”不等于对方已确认接收；未收到回执前不显示“部门已受理”。</div>
        </div>
      </div>

      <div class="sec">
        <div class="sec-head"><h3>04 下一步做什么</h3></div>
        <div class="card pad"><div class="kv"><span>下一步</span><b>${esc((S.checklist && S.checklist.nextStep) || '等待处理')}</b></div></div>
      </div>

      ${S.role === 'village' ? `<div class="sec">
        <div class="sec-head"><h3>村委操作</h3></div>
        <div class="card pad">
          <input id="tfOrg" class="input-line" placeholder="接收部门/岗位，如 宝塔区人社局" maxlength="40">
          <input id="tfNote" class="input-line" placeholder="转交说明或凭据，必填" maxlength="60">
          <button class="btn btn-primary btn-block" data-act="transfer" data-no="${esc(o.no || '')}">登记转交</button>
          <div class="tips">转交只代表村委已交办；官方结果需回执核验。</div>
        </div>
      </div>` : ''}
      <div class="tips">村委协助办理不等于官方审批结果；以主管部门回执为准。</div>
    </div>`;
  };

  MOUNT.progress = () => {
    const no = route.params.no;
    S.progress = null;
    (async () => {
      try {
        const [prog, chk] = await Promise.all([
          API.orderProgress(no),
          API.checklist(no).catch(() => null),
        ]);
        S.progress = prog;
        S.checklist = chk;
      } catch (e) {
        S.progress = { error: (e && e.message) || '加载失败' };
      }
      if (route.name === 'progress') render();
    })();
  };

  PAGES.orderDetail = () => {
    const o = S.orders.find((x) => x.no === route.params.no) || S.orders[0];
    const ev = o.events && o.events.length ? o.events : [{ t: o.createdAt, text: '语音受理，工单创建' }];
    const evList = (o.evidence || []).map((x) => ({
      type: x.type === 'material' ? '材料' : x.type === 'receipt' ? '回执' : x.type === 'service_photo' ? '服务照片' : x.type || '材料',
      desc: x.name || x.id || '已上传',
      verified: !!x.verified,
    }));
    const evCount = evList.length;
    const STATE_TEXT = { pending_accept: '待受理', processing: '办理中', need_materials: '待补材料', awaiting_external: '待外部确认', done: '已办结', terminated: '已终止' };
    const stateText = STATE_TEXT[o.platformState] || (o.status === 'done' ? '已办结' : '办理中');
    const bizText = o.businessConclusion === 'na' ? '无需办理' : o.businessConclusion === 'success' ? '业务成功' : o.businessConclusion === 'failed' ? '未通过' : o.businessConclusion === 'pending' ? '待机构确认' : '结果未知';
    const sourceText = o.resultSource === 'official' ? '官方接口（已接入）' : o.resultSource === 'manual' ? '人工登记' : '模拟（演示）';
    const doneText = o.resultSource === 'mock' ? '否：模拟结果不能作为办结依据' : o.status === 'done' ? '是：有已核验证据' : '否：尚未完成';
    return `<div class="page">
      <div class="sec pad-top">
        <h2 class="page-h2">${esc(o.type)}</h2>
        <p class="page-p">${o.status === 'done' ? '已办结' : '办理中'} · ${ymd(o.createdAt)} ${hhmm(o.createdAt)}</p>
      </div>
      <div class="card pad">
        <div class="kv"><span>办事编号</span><b class="mono">${esc(o.no)}</b></div>
        <div class="kv"><span>办理人</span><b>${esc(o.elderName)}</b></div>
        <div class="kv"><span>办理渠道</span><b>${esc(o.channel)}</b></div>
        <div class="kv"><span>经办人</span><b>${esc(o.operator)}</b></div>
        <div class="kv"><span>用时</span><b>${o.duration ? o.duration + ' 秒' : '—'}</b></div>
        <div class="kv"><span>结果</span><b>${esc(o.result || '—')}</b></div>
      </div>
      <div class="sec">
        <div class="sec-head"><h3>办理过程</h3><span class="sec-tip">全程留痕</span></div>
        <div class="card pad timeline">
          ${ev.map((e, i) => `<div class="tl ${i === ev.length - 1 ? 'on' : ''}"><span class="tl-dot"></span><div><i>${hhmmss(e.t)}</i><b>${esc(e.text)}</b></div></div>`).join('')}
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
          <div class="kv"><span>能否算办结</span><b>${esc(doneText)}</b></div>
        </div>
      </div>

      <div class="tips">本工单为演示数据；未接入官方系统时，平台只记录"协助办理"，不宣称官方审批结果。</div>
    </div>`;
  };

  // ---------------- 纯语音导航模式 ----------------
  let navState = { running: false, listening: false, heard: '', hint: '', queue: 0, note: '' };

  const NAV_CMDS = [
    { say: '我要办养老金认证', reply: '好，马上给您办养老金认证，先核对一下姓名。', run: () => { serviceEntry('cert'); } },
    { say: '给女儿打个电话', reply: '好，正在给您女儿拨视频电话。', run: () => { startCall('family'); } },
    { say: '我不舒服', reply: '好，正在叫村医，位置已经发出去了。', run: () => { startCall('rescue'); } },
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

    loading(true, '正在找对应的人…');
    try {
      const r = await API.resolveContacts(code);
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
    callReturn = (route && route.name && route.name !== 'call') ? route.name : (callReturn || 'home');
    callState = {
      type, peer: picked, sessionId, gateway, returnPage: callReturn,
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

  async function certStart() {
    loading(true, '正在创建认证工单…');
    const o = await createOrderSafe({ elderId: S.elder.id, svc: 'cert', channel: '小程序 · 语音' });
    loading(false);
    if (!o) return;
    certFlow.order = o.data;
    syncOrder(o.data);
    go('certFace');
  }

  // ---------------- 事件 ----------------
  document.addEventListener('click', async (ev) => {
    const t = ev.target.closest('[data-act]');
    if (!t) return;
    const act = t.dataset.act;

    switch (act) {
      case 'back': back(); return;
      case 'tab': switchTab(t.dataset.tab); return;
      case 'go': {
        if (t.dataset.to === 'rescue') buzz([30, 60, 30]);
        go(t.dataset.to, t.dataset.no ? { no: t.dataset.no } : {});
        return;
      }
      case 'role': setRole(t.dataset.role); return;
      case 'login-tab': S.loginTab = t.dataset.tab; render(); return;
      case 'service': serviceEntry(t.dataset.svc); return;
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
      case 'toggle-big': {
        buzz(14);
        S.fs = ((S.fs || 0) + 1) % 3;
        S.big = S.fs >= 1;
        localStorage.setItem('xqban.fs', String(S.fs));
        render();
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
      case 'cert-start': certStart(); return;
      case 'cert-proxy': {
        const o = await createOrderSafe({ elderId: S.elder.id, svc: 'cert', channel: '代办 · 上门' });
        if (!o) return;
        if (o.data) { await API.call('orderStep', { no: o.data.no, step: 4, done: true, result: '待上门', event: '转代办员上门办理' }); syncOrder(o.data); }
        toast('已通知代办员，2 小时内上门');
        switchTab('orders');
        return;
      }
      case 'face-skip': finishFace(); return;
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
        go('itemDetail', { code: t.dataset.code });
        return;
      }
      case 'item-submit': {
        const code = t.dataset.code;
        loading(true, '正在提交…');
        try {
          if (!API.getV2Token()) throw new Error('未连接办理服务');
          // 以按钮携带的 code 为准，避免依赖可能残留的页面状态
          const cached = S.itemDetail && S.itemDetail.code === code ? S.itemDetail : null;
          const item = cached || (await API.catalogItem(code));
          if (!item || !item.code) throw new Error('事项信息缺失，请返回重选');
          const elderId = (S.elder && S.elder.id) || (D.hero && D.hero.id);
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
      case 'sign-play': buzz([12, 40, 12]); toast(t.dataset.n + '：演示环境未内置视频'); return;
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
      case 'dispatch-open': S.dispatchNo = t.dataset.no; renderConsole(); return;
      case 'dispatch-close': S.dispatchNo = null; renderConsole(); return;
      case 'dispatch-assign': {
        S.dispatch = S.dispatch || {};
        S.dispatch[t.dataset.no] = { by: t.dataset.by, state: 'assigned', at: Date.now() };
        S.dispatchNo = null;
        buzz(18);
        renderConsole();
        toast('已派给 ' + t.dataset.by);
        return;
      }
      case 'dispatch-done': {
        S.dispatch = S.dispatch || {};
        const d = S.dispatch[t.dataset.no] || { by: '代办员' };
        d.state = 'done';
        S.dispatch[t.dataset.no] = d;
        S.dispatchNo = null;
        buzz([16, 40, 16]);
        renderConsole();
        toast('已签收，工单归档');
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
        if (endingCall) return;
        endingCall = true;
        try {
          const wasConnected = !!(callState && callState.connected);
          const sid = callState && callState.sessionId;
          const ret = (callState && callState.returnPage) || callReturn || 'home';
          // 1) 本地先停：摄像头/麦克风 + 计时
          stopCamera();
          if (callState && callState.capTimer) { clearInterval(callState.capTimer); callState.capTimer = null; }
          callState = CALL_IDLE();
          // 2) 通知服务端结束会话（失败只记日志，不回滚本地）
          if (sid && API.getV2Token()) {
            try { await API.endCall(sid); } catch (e) { console.warn('[call] 结束同步失败', e && e.message); }
          }
          // 3) 回到发起页（受控返回，不依赖 history）
          toast(wasConnected ? '通话已结束' : '已取消呼叫');
          go(ret);
        } finally {
          endingCall = false;
        }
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
      case 'order-filter': S.orderFilter = t.dataset.f; render(); return;
      case 'policy': go('policyDetail', { id: t.dataset.id }); return;
      case 'policy-tag': S.policyTag = t.dataset.tag; render(); return;
      case 'speak-policy': {
        const p = D.policies.find((x) => x.id === t.dataset.id);
        if (p) speak(p.title + '。' + p.summary);
        return;
      }
      case 'speak-result': speak(`${S.elder.name}您好，今年的养老金认证已经办好了，钱会照常打到卡上。`);
        return;
      case 'send-code': {
        const scope = t.dataset.scope || 'l';
        const phoneEl = $('#fPhone') || $(`#${scope}Phone`);
        const phone = phoneEl ? phoneEl.value.trim() : '';
        if (!/^1[3-9]\d{9}$/.test(phone)) { toast('请填写正确的手机号'); return; }
        try {
          loading(true, '正在发送…');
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
        session = { token: 'demo', user: { phone: D.demoUser.phone, name: D.demoUser.name, role: '老人本人', elderId: D.hero.id } };
        localStorage.setItem(LS_SESSION, JSON.stringify(session));
        toast('已使用演示账号登录');
        switchTab('home');
        return;
      }
      case 'register': await doRegister(); return;
      case 'reset': await doReset(); return;
      case 'logout': {
        session = null;
        localStorage.removeItem(LS_SESSION);
        API.clearToken();
        stack = [];
        go('login', {}, { replace: true });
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
    switchTab('home');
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
    const live = S.orders.filter((o) => o.status !== 'done');
    const devices = [
      ['一键呼叫器', 128, 121], ['智能音箱', 76, 69], ['村委终端', 3, 3],
    ];
    return `
      <div class="main-grid">
        <div class="panel">
          <div class="panel-head"><h3>待派单</h3><span class="count">${live.length} 条</span></div>
          <div class="rows">
            ${live.slice(0, 6).map((o) => `
              ${(() => {
                const dp = (S.dispatch || {})[o.no];
                const open = S.dispatchNo === o.no;
                const right = !dp
                  ? (open
                      ? '<span class="disp-tip">选一位</span>'
                      : `<button class="mini-btn" data-act="dispatch-open" data-no="${o.no}">指派</button>`)
                  : dp.state === 'done'
                    ? '<span class="rbadge ok">已签收</span>'
                    : `<span class="rbadge run">${dp.state === 'accepted' ? '已接单' : '已派单'}</span>`;
                return `<div class="row">
                  <div class="rav" style="color:#C2703D;background:#FAEDE2">${esc(o.elderName.slice(0, 1))}</div>
                  <div class="rinfo">
                    <div class="rnm">${esc(o.elderName)}<em>·</em>${esc(o.type)}</div>
                    <div class="rsub">${lineOf(o)}条线 · ${esc(o.channel)} · ${hhmm(o.createdAt)}${dp ? ' · ' + esc(dp.by) : ''}</div>
                  </div>
                  ${right}
                </div>
                ${open ? `<div class="disp-pick">
                  ${['刘小军（代办员）', '王会计（村委）', '李大夫（村医）'].map((n) => `
                    <button class="disp-by" data-act="dispatch-assign" data-no="${o.no}" data-by="${n}">${n}</button>`).join('')}
                  ${dp && dp.state === 'accepted' ? `<button class="disp-by ok" data-act="dispatch-done" data-no="${o.no}">确认签收</button>` : ''}
                  <button class="disp-by ghost" data-act="dispatch-close">取消</button>
                </div>` : ''}`;
              })()}`).join('') || '<div class="empty-mini">没有待派单</div>'}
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
    const demo = q.get('demo');
    const demoSession = () => ({ token: 'demo', user: { phone: D.demoUser.phone, name: D.demoUser.name, role: '老人本人', elderId: D.hero.id } });

    if (demo === 'login' || demo === 'register' || demo === 'forgot') {
      session = null;
      localStorage.removeItem(LS_SESSION);
      route = { name: demo, params: {} };
    } else if (demo === 'certResult') {
      session = demoSession();
      localStorage.setItem(LS_SESSION, JSON.stringify(session));
      S.elder = D.hero;
      certFlow.receipt = { receiptNo: 'YAZR202610000102', result: '认证通过', validUntil: '2027-09-30', channel: '乡亲办 · 养老金资格认证', agency: '延安市宝塔区人力资源和社会保障局' };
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

    const roleQ = q.get('role');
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
    const pQ = q.get('p');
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
      v2ok = await API.probe();
      if (v2ok) {
        // 演示身份：先试种子账号，失败再试原 demoUser 手机号
        try {
          await API.loginV2(PHONE_OF_ROLE[S.role] || '13800000001');
        } catch (e1) {
          await API.loginV2(D.demoUser.phone);
        }
        // 老人端工单列表改为从服务端拉取（刷新后仍是同一批）
        try {
          // 家属联系人（服务端已验证关系），供「我的家人」使用
          try {
            const fam = await API.familyContacts();
            if (fam && fam.items) S.familyList = fam.items.map((c) => ({ name: c.name, relation: c.relation, phoneMask: c.phoneMask }));
          } catch (e3) { /* 家属列表失败不影响主流程 */ }

          const rl = await API.call('orderList', {});
          if (rl && rl.code === 0 && rl.data && rl.data.orders && rl.data.orders.length) {
            const real = rl.data.orders;
            const seen = new Set(real.map((o) => o.no));
            S.orders = real.concat((S.orders || []).filter((o) => !seen.has(o.no)));
          }
        } catch (e2) {
          console.warn('[v2] 工单列表拉取失败：', e2 && e2.message);
        }
      }
    } catch (e) {
      v2ok = false;
      console.warn('[v2] 登录失败：', e && e.message);
    }
    // 刷新恢复：URL hash 优先（#progress?no=xxx），其次 sessionStorage
    try {
      const hash = (location.hash || '').replace(/^#/, '');
      if (hash && session) {
        const [name, qs] = hash.split('?');
        const allow = ELDER_ONLY.concat(ROLE_PAGES.family || [], ROLE_PAGES.village || []);
        if (allow.includes(name)) {
          const params = {};
          new URLSearchParams(qs || '').forEach((v, k) => { params[k] = v; });
          route = { name, params };
        }
      }
    } catch (e) { /* ignore */ }

    const online = v2ok ? true : await API.probe(); // 回落探测原版 8011
    render();
    if (v2ok) toast('已连接真实业务后端（V2.1）', 1600);
    else if (online) toast('已连接演示后端 /api/*（本地演示数据）', 1600);

    if (S.auto) {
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
