'use strict';
/**
 * 令牌签发与校验（HMAC-SHA256）
 * 格式：<base64url(payload)>.<base64url(hmac)>
 * payload: { uid, role, exp }
 *
 * 说明：演示环境用进程内随机密钥（重启即失效，需重新登录）；
 * 生产应换成 KMS/环境变量并支持密钥轮换与刷新令牌。
 */
const crypto = require('crypto');

const SECRET = process.env.XQB_JWT_SECRET || crypto.randomBytes(32);
const TTL_MS = Number(process.env.XQB_TOKEN_TTL || 8 * 3600 * 1000); // 默认 8 小时

const b64u = (buf) => Buffer.from(buf).toString('base64url');
const unb64u = (s) => Buffer.from(s, 'base64url');

function sign(payload) {
  const body = b64u(JSON.stringify(payload));
  const mac = crypto.createHmac('sha256', SECRET).update(body).digest();
  return `${body}.${b64u(mac)}`;
}

function verify(token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, mac] = parts;
  let given;
  try { given = unb64u(mac); } catch { return null; }
  const expect = crypto.createHmac('sha256', SECRET).update(body).digest();
  if (given.length !== expect.length) return null;
  if (!crypto.timingSafeEqual(given, expect)) return null;

  let payload;
  try { payload = JSON.parse(unb64u(body).toString('utf8')); } catch { return null; }
  if (!payload || typeof payload.uid !== 'string') return null;
  if (typeof payload.exp !== 'number' || payload.exp < Date.now()) return null;
  return payload;
}

function issue(user) {
  return sign({ uid: user.id, role: user.role, exp: Date.now() + TTL_MS });
}

module.exports = { issue, verify, TTL_MS };
