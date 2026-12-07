'use strict';
/**
 * 乡亲办 v2 · HTTP 服务（零依赖）
 * 启动：node server/server.js   默认 http://localhost:8012
 */
const http = require('http');
const { createHash } = require('crypto');
const { URL } = require('url');
const { initSchema, get, all, run } = require('./db');
const TOKENS = require('./auth');
const { seed, refreshDuty, ensureDemoData } = require('./seed');
const { routes } = require('./api');
const { demoEnabled } = require('./demo-mode');

const PORT = process.env.PORT || 8012;

initSchema();
if (demoEnabled()) {
  const s = seed();
  if (s.seeded) console.log('[seed] 演示数据已写入');
  refreshDuty();
  ensureDemoData();
}

// 预编译路由
const compiled = routes.map((r) => {
  const keys = [];
  const re = new RegExp('^' + r.path.replace(/:[^/]+/g, (m) => { keys.push(m.slice(1)); return '([^/]+)'; }) + '$');
  return { ...r, re, keys };
});

function send(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, Idempotency-Key',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > 2e6) req.destroy(); });
    req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch { resolve({}); } });
  });
}

function auth(req) {
  const h = req.headers.authorization || '';
  const m = /^Bearer\s+(.+)$/.exec(h);
  if (!m) return null;
  const payload = TOKENS.verify(m[1].trim());
  if (!payload) return null;
  const u = get('SELECT * FROM app_user WHERE id = ?', payload.uid);
  if (!u || u.status !== 'active') return null;
  // 角色以数据库为准，防止令牌里的 role 被篡改后越权
  return u;
}

const trace = () => 'T' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function replayKey(actor, method, pathname, key, body) {
  if (!actor || method === 'GET' || typeof key !== 'string' || !key || key.length > 256) return null;
  const at = Date.now();
  const activeGrants = actor.role === 'family'
    ? all(`SELECT a.id, a.scope, a.valid_from, a.valid_to FROM family_authorization a
           WHERE a.user_id=? AND a.status='active' AND a.valid_from<=? AND a.valid_to>?
           AND EXISTS (SELECT 1 FROM contact_relation c
                       WHERE c.elder_id=a.elder_id AND c.user_id=a.user_id AND c.verified=1)
           ORDER BY a.id`, actor.id, at, at)
    : null;
  const jurisdiction = actor.role === 'town'
    ? all('SELECT village FROM town_village_scope WHERE org=? ORDER BY village', actor.org || '')
    : null;
  return createHash('sha256').update(JSON.stringify([
    actor.id, actor.role, actor.org, actor.village, actor.elder_id, activeGrants, jurisdiction, method, pathname, key, body,
  ])).digest('hex');
}

http.createServer(async (req, res) => {
  const t0 = Date.now();
  if (req.method === 'OPTIONS') { send(res, 204, {}); return; }

  const url = new URL(req.url, `http://${req.headers.host}`);
  const pathname = url.pathname.replace(/\/$/, '') || '/';
  const traceId = trace();

  // 健康检查
  if (pathname === '/api/v1/health') {
    send(res, 200, { code: 0, message: 'ok', data: { service: 'xqban-v2', at: Date.now() }, traceId });
    return;
  }

  const hit = compiled.find((r) => r.method === req.method && r.re.test(pathname));
  if (!hit) { send(res, 404, { code: 404, message: '接口不存在', data: null, traceId }); return; }

  const m = hit.re.exec(pathname);
  const params = {};
  hit.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });

  const actor = auth(req);
  if (hit.roles && !actor) {
    send(res, 401, { code: 401, message: '未登录或登录已过期', data: null, traceId });
    return;
  }
  if (hit.roles && !hit.roles.includes(actor.role)) {
    send(res, 403, { code: 403, message: `角色 ${actor.role} 无权访问该接口`, data: null, traceId });
    return;
  }

  const body = req.method === 'GET' ? {} : await readBody(req);

  // 只有同一身份、权限上下文和请求才能重放首次结果。
  const idemKey = replayKey(actor, req.method, pathname, req.headers['idempotency-key'], body);
  if (idemKey) {
    const hitKey = get('SELECT * FROM idem_key WHERE key = ? AND route = ?', idemKey, pathname);
    if (hitKey) {
      try { res.setHeader('Idempotent-Replay', '1'); } catch { /* ignore */ }
      send(res, hitKey.status, JSON.parse(hitKey.response));
      return;
    }
  }
  const query = Object.fromEntries(url.searchParams.entries());

  try {
    const data = await hit.handler({ actor, body, query, params, idempotencyKey: req.headers['idempotency-key'], adapterKey: req.headers['x-adapter-key'] });
    // 受控文件下发：只有通过权限校验的接口才能取到文件
    if (data && data.__file) {
      try {
        const buf = require('fs').readFileSync(data.__file);
        res.writeHead(200, {
          'Content-Type': data.mime || 'application/octet-stream',
          'Content-Length': buf.length,
          'Cache-Control': 'no-store',
          'Access-Control-Allow-Origin': '*',
          'X-Content-Type-Options': 'nosniff',
          'Content-Disposition': 'inline; filename="' + (data.name || 'file') + '"',
        });
        res.end(buf);
        console.log(`[${req.method}] ${pathname} file ${actor ? actor.role : '-'}`);
        return;
      } catch (e) {
        send(res, 404, { code: 404, message: '文件已不存在', data: null, traceId });
        return;
      }
    }

    // 内联文本下发（CSV 导出）：同样经过接口权限校验
    if (data && data.__fileInline != null) {
      const buf = Buffer.isBuffer(data.__fileInline) ? data.__fileInline : Buffer.from(String(data.__fileInline), 'utf8');
      res.writeHead(200, {
        'Content-Type': data.mime || 'text/plain; charset=utf-8',
        'Content-Length': buf.length,
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': 'attachment; filename="' + (data.filename || 'export.csv') + '"',
      });
      res.end(buf);
      console.log(`[${req.method}] ${pathname} export ${actor ? actor.role : '-'}`);
      return;
    }

    if (idemKey) {
      try {
        run('INSERT OR IGNORE INTO idem_key(key,route,status,response,at) VALUES(?,?,?,?,?)',
          idemKey, pathname, 200, JSON.stringify({ code: 0, message: 'ok', data, traceId }), Date.now());
      } catch (e) { /* 幂等写入失败不影响主流程 */ }
    }
    send(res, 200, { code: 0, message: 'ok', data, traceId });
    console.log(`[${req.method}] ${pathname} ${actor ? actor.role : '-'} ${Date.now() - t0}ms`);
  } catch (e) {
    const status = e.status || 500;
    if (status >= 500) console.error(pathname, e);
    send(res, status, { code: status, message: e.message || '服务端错误', data: null, traceId });
  }
}).listen(PORT, process.env.XQB_BIND_HOST || '0.0.0.0', () => {
  console.log(`乡亲办 v2 API  http://localhost:${PORT}/api/v1`);
  console.log('监听 ' + (process.env.XQB_BIND_HOST || '0.0.0.0') + ':' + PORT);
});
