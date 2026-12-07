'use strict';

const http = require('node:http');
const { BlockList } = require('node:net');
const { networkInterfaces } = require('node:os');

const address = process.env.XQB_LAN_ADDRESS;
const port = 8161;
const adapter = Object.values(networkInterfaces()).flat().find(entry => entry?.family === 'IPv4' && entry.address === address);
if (!adapter?.cidr || adapter.internal) throw new Error('没有找到指定的局域网 IPv4 地址');

const localNetworks = new BlockList();
localNetworks.addSubnet('10.0.0.0', 8);
localNetworks.addSubnet('172.16.0.0', 12);
localNetworks.addSubnet('192.168.0.0', 16);
if (!localNetworks.check(address)) throw new Error('局域网入口需要私有 IPv4 地址');

const sameSubnet = new BlockList();
sameSubnet.addSubnet(address, Number(adapter.cidr.split('/')[1]));

http.createServer((req, res) => {
  if (!sameSubnet.check(req.socket.remoteAddress)) {
    res.writeHead(403);
    res.end();
    return;
  }

  const [path] = req.url.split('?');
  if (req.method === 'GET' && path === '/runtime-config.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end('window.XQB_V2_PORT=8161;');
    return;
  }

  const api = path === '/api/v1' || path.startsWith('/api/v1/');
  const upstream = http.request({
    hostname: '127.0.0.1', port: api ? 8162 : port, path: req.url, method: req.method, headers: req.headers,
  }, (response) => {
    res.writeHead(response.statusCode, response.headers);
    response.pipe(res);
  });
  upstream.on('error', () => {
    if (res.headersSent) {
      res.destroy();
      return;
    }
    res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('R17 预览服务暂时无法连接。');
  });
  res.on('close', () => upstream.destroy());
  req.pipe(upstream);
}).listen(port, address, () => console.log('乡亲办 R17 局域网预览 http://' + address + ':' + port));
