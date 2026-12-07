'use strict';

const http = require('node:http');
const privateCache = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' };
const publicConfig = [
  'try {',
  '  if (localStorage.getItem("xqban.preview.instance") !== "r17-public") {',
  '    localStorage.removeItem("xqban.session");',
  '    localStorage.removeItem("xqban.state.v3");',
  '    localStorage.setItem("xqban.preview.instance","r17-public");',
  '  }',
  '  if (sessionStorage.getItem("xqban.preview.instance") !== "r17-public") {',
  '    sessionStorage.removeItem("xqban.v2token");',
  '    sessionStorage.removeItem("xqban.route");',
  '    sessionStorage.removeItem("xqban.role");',
  '    sessionStorage.setItem("xqban.preview.instance","r17-public");',
  '  }',
  '  localStorage.setItem("xqban.v2base",location.origin+"/api/v1");',
  '} catch {}',
].join('\n');

function send(res, status, content, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', ...privateCache, ...headers });
  res.end(content);
}

http.createServer((req, res) => {
  const { pathname, search } = new URL(req.url, 'http://localhost');
  if (req.method === 'GET' && (pathname.startsWith('/r17-entry/') || pathname === '/' && !search)) {
    return send(res, 302, '', { Location: '/?role=village' });
  }
  if (pathname === '/runtime-config.js') {
    return send(res, 200, publicConfig, { 'Content-Type': 'text/javascript; charset=utf-8' });
  }

  const api = pathname.startsWith('/api/v1/');
  const exposed = ['/','/index.html','/styles.css','/favicon.ico'].includes(pathname) ||
    /^\/(?:js|assets|tutorial-video|api)\/[A-Za-z0-9_-]+(?:[./][A-Za-z0-9_-]+)*$/.test(pathname);
  if (!exposed) return send(res, 404, '没有这个预览页面。');

  const { cookie: _ignored, ...headers } = req.headers;
  const upstream = http.request({
    hostname: '127.0.0.1', port: api ? 8166 : 8165, path: pathname + search, method: req.method, headers,
  }, (response) => {
    res.writeHead(response.statusCode, { ...response.headers,
      'cache-control': privateCache['Cache-Control'], 'referrer-policy': privateCache['Referrer-Policy'] });
    response.pipe(res);
  });
  upstream.on('error', () => {
    if (res.headersSent) return res.destroy();
    send(res, 502, 'R17 演示服务暂时无法连接。');
  });
  res.on('close', () => upstream.destroy());
  req.pipe(upstream);
}).listen(8164, '127.0.0.1', () => console.log('R17 standalone public demo origin ready on 8164'));
