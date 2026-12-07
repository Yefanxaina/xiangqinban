/**
 * 乡亲办 · 演示后端（零依赖 Node.js，仅用于本地演示）
 * 启动：node server.js   →   http://localhost:8011
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');
const MOCK = require('./js/mock.js');

const ROOT = __dirname;
const PORT = process.env.PORT || 8011;
const LOCAL_HOST = process.env.XQB_BIND_HOST || '0.0.0.0';
const v2Port = Number(process.env.XQB_V2_PORT);
const TUTORIAL_VIDEOS = Object.fromEntries(Object.entries({
  pension: '手语教学_养老认证',
  rescue: '手语教学_紧急救助',
  family: '手语教学_亲情连线',
}).flatMap(([key, filename]) => ['mp4', 'webm'].map(ext => [`/tutorial-video/${key}.${ext}`, `${filename}.${ext}`])));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.md': 'text/markdown; charset=utf-8',
  '.ico': 'image/x-icon',
};

const NHSA_POLICY_PAGE = 'https://www.nhsa.gov.cn/col/col284/index.html';
const POLICY_REFRESH_INTERVAL = 6 * 60 * 60 * 1000;
let policyCache = null;
let policyRequest = null;
let policyAttempt = 0;

async function nhsaPolicies() {
  const now = Date.now();
  if (policyCache && now - policyCache.updatedAt < POLICY_REFRESH_INTERVAL) return policyCache;
  if (policyRequest) return policyRequest;
  if (now - policyAttempt < 60_000 && policyCache) return { ...policyCache, stale: true };
  policyAttempt = now;
  policyRequest = (async () => {
    try {
      const response = await fetch(NHSA_POLICY_PAGE, { signal: AbortSignal.timeout(5500), redirect: 'error' });
      if (!response.ok) throw new Error('政策栏目暂不可用');
      const html = await response.text();
      const records = html.matchAll(/<a\s+href="(\/art\/\d{4}\/\d{1,2}\/\d{1,2}\/art_284_\d+\.html)"\s+title="([^"]+)"[^>]*>[\s\S]*?<\/a>\s*<span>(\d{4}-\d{2}-\d{2})<\/span>/g);
      const articles = [...new Map([...records].map(([, link, title, date]) => [link, {
        url: new URL(link, NHSA_POLICY_PAGE).href,
        title: title.replace(/\s+/g, ' ').replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim(),
        date,
      }])).values()].sort((a, b) => b.date.localeCompare(a.date));
      if (!articles.length) throw new Error('官方栏目未找到文章');
      policyCache = { items: articles.slice(0, 5), updatedAt: Date.now() };
      return policyCache;
    } catch {
      return { items: [], ...policyCache, stale: true };
    } finally {
      policyRequest = null;
    }
  })();
  return policyRequest;
}

const API = {
  '/api/auth/sendCode': 'sendCode',
  '/api/auth/login': 'login',
  '/api/auth/loginByPwd': 'loginByPwd',
  '/api/auth/register': 'register',
  '/api/auth/resetPassword': 'resetPassword',
  '/api/voice/asr': 'asr',
  '/api/identity/verify': 'identityVerify',
  '/api/face/liveness': 'faceLiveness',
  '/api/face/compare': 'faceCompare',
  '/api/cert/submit': 'certSubmit',
  '/api/order/list': 'orderList',
  '/api/order/create': 'orderCreate',
  '/api/order/step': 'orderStep',
  '/api/policy/list': 'policyList',
  '/api/policy/detail': 'policyDetail',
  '/api/call/start': 'callStart',
  '/api/elder/list': 'elderList',
  '/api/elder/get': 'elderGet',
  '/api/admin/config/get': 'adminGetConfig',
  '/api/admin/config/save': 'adminSaveConfig',
  '/api/doctor/tasks': 'doctorTasks',
  '/api/staff/tasks': 'staffTasks',
  '/api/me/profile': 'meProfile',
  '/api/family/home': 'familyHome',
  '/api/family/bind': 'bindElder',
  '/api/village/todos': 'villageTodos',
  '/api/wechat/rtc/token': 'wechatRtcToken',
  '/api/wechat/face/verify': 'wechatFaceVerify',
  '/api/asr/recognize': 'asrRecognize',
  '/api/asr/corpus/import': 'asrCorpusImport',
  '/api/policy/sync': 'policySync',
  '/api/contacts/get': 'contactsGet',
  '/api/contacts/save': 'contactsSave',
};

function send(res, status, body, type) {
  res.writeHead(status, {
    'Content-Type': type || 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > 2e6) req.destroy(); });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); } catch (e) { resolve({}); }
    });
  });
}

async function serveTutorial(req, res, name) {
  if (!['GET','HEAD'].includes(req.method)) return send(res, 405, '');
  // 兼容：仓库旁 D:\123\video、工程内 video、历史 r17-workspace/video
  const candidates = [
    path.join(ROOT, '..', '..', 'video', name),
    path.join(ROOT, 'video', name),
    path.join(ROOT, '..', 'video', name),
  ];
  let file = null;
  let stat = null;
  for (const candidate of candidates) {
    const info = await fs.promises.stat(candidate).catch(() => null);
    if (info?.isFile() && info.size) { file = candidate; stat = info; break; }
  }
  if (!file) return send(res, 404, '视频文件不存在', 'text/plain; charset=utf-8');
  const headers = { 'Content-Type': name.endsWith('.webm') ? 'video/webm' : 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' };
  let start = 0;
  let end = stat.size - 1;
  if (req.headers.range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    if (match?.[1]) {
      start = Number(match[1]);
      if (match[2]) end = Math.min(end, Number(match[2]));
    } else if (match?.[2]) {
      start = Math.max(0, stat.size - Number(match[2]));
    }
    if (!match || (!match[1] && !match[2]) || start > end || !Number.isSafeInteger(start)) {
      res.writeHead(416, { ...headers, 'Content-Range': 'bytes */' + stat.size });
      return res.end();
    }
    headers['Content-Range'] = `bytes ${start}-${end}/${stat.size}`;
  }
  headers['Content-Length'] = end - start + 1;
  res.writeHead(req.headers.range ? 206 : 200, headers);
  if (req.method === 'HEAD') return res.end();
  const media = fs.createReadStream(file, { start, end });
  media.on('error', () => res.destroy());
  res.on('close', () => media.destroy());
  media.pipe(res);
}

const server = http.createServer(async (req, res) => {
  const parsed = url.parse(req.url, true);
  const pathname = decodeURIComponent(parsed.pathname);

  if (req.method === 'OPTIONS') return send(res, 204, '');
  if (pathname === '/runtime-config.js' && req.method === 'GET') {
    const apiPort = Number.isInteger(v2Port) && v2Port > 0 && v2Port < 65536 ? v2Port : 8012;
    return send(res, 200, 'window.XQB_V2_PORT=' + apiPort + ';', 'text/javascript; charset=utf-8');
  }
  if (Object.hasOwn(TUTORIAL_VIDEOS, pathname)) return serveTutorial(req, res, TUTORIAL_VIDEOS[pathname]);

  if (pathname === '/api/official-policies' && req.method === 'GET') {
    return send(res, 200, JSON.stringify(await nhsaPolicies()));
  }

  if (pathname === '/api/payment-links') {
    if (req.method !== 'GET') return send(res, 405, '');
    const links = {};
    for (const channel of ['medical', 'social', 'power', 'water', 'phone']) {
      try {
        const link = new URL(process.env['XQB_WECHAT_' + channel.toUpperCase() + '_URL']);
        if (['wxaurl.cn', 'wxmpurl.cn'].includes(link.host) && link.protocol === 'https:' &&
            !link.username && !link.password) links[channel] = link.href;
      } catch { /* 未配置时仅显示操作步骤。 */ }
    }
    return send(res, 200, JSON.stringify(links));
  }

  if (pathname === '/api/net') {
    const os = require('os');
    const ips = [];
    Object.values(os.networkInterfaces()).forEach((list) => {
      (list || []).forEach((n) => { if (n.family === 'IPv4' && !n.internal) ips.push('http://' + n.address + ':' + PORT); });
    });
    return send(res, 200, JSON.stringify({ code: 0, data: { port: PORT, urls: ips, local: 'http://localhost:' + PORT } }));
  }

  if (pathname === '/api/health') {
    return send(res, 200, JSON.stringify({ code: 0, data: { ok: true, service: 'xqban-demo', time: new Date().toISOString() } }));
  }

  if (pathname.startsWith('/api/')) {
    const fn = API[pathname];
    if (!fn || typeof MOCK[fn] !== 'function') {
      return send(res, 404, JSON.stringify({ code: 404, message: '接口不存在', data: null }));
    }
    const body = req.method === 'POST' ? await readBody(req) : parsed.query;
    try {
      const result = await MOCK[fn](body);
      console.log(`[${new Date().toLocaleTimeString()}] ${pathname} → ${result.code === 0 ? 'ok' : result.message}`);
      return send(res, 200, JSON.stringify(result));
    } catch (e) {
      console.error(pathname, e);
      return send(res, 500, JSON.stringify({ code: 500, message: String(e && e.message || e), data: null }));
    }
  }

  // 静态文件
  let file = path.join(ROOT, pathname === '/' ? '/index.html' : pathname);
  if (!file.startsWith(ROOT)) return send(res, 403, 'Forbidden', 'text/plain; charset=utf-8');
  fs.stat(file, (e, st) => {
    if (e || !st.isFile()) {
      return send(res, 404, '404 Not Found', 'text/plain; charset=utf-8');
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(file).pipe(res);
  });
});

server.listen(PORT, LOCAL_HOST, () => {
  const os = require('os');
  const nets = os.networkInterfaces();
  const ips = [];
  Object.values(nets).forEach((list) => {
    (list || []).forEach((n) => {
      if (n.family === 'IPv4' && !n.internal) ips.push(n.address);
    });
  });
  console.log('');
  console.log('  乡亲办演示服务已启动');
  console.log('  本机：   http://localhost:' + PORT);
  ips.forEach((ip) => console.log('  局域网： http://' + ip + ':' + PORT + '   （同一 Wi-Fi 的手机可直接打开）'));
  console.log('  外网：   cloudflared tunnel --url http://localhost:' + PORT);
  console.log('  接口前缀 /api/*；数据为虚构演示数据。');
  console.log('');
});
