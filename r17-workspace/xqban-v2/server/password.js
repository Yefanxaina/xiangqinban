'use strict';
/**
 * 口令与验证码（V2.2）
 * - 密码：scrypt + 随机盐，恒定时间比较
 * - 验证码：6 位数字，只存哈希，5 分钟有效，用后作废，5 次错误锁定
 */
const crypto = require('crypto');

const OTP_PATTERN = /^[0-9]{6}$/;
const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password), salt, 32);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

function verifyPassword(password, stored) {
  if (typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const salt = Buffer.from(parts[1], 'hex');
  const expect = Buffer.from(parts[2], 'hex');
  const given = crypto.scryptSync(String(password), salt, expect.length);
  return given.length === expect.length && crypto.timingSafeEqual(given, expect);
}

function genOtp() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

function hashOtp(phone, code) {
  return crypto.createHash('sha256').update(`${phone}:${code}`).digest('hex');
}

module.exports = {
  OTP_PATTERN, OTP_TTL_MS, OTP_MAX_ATTEMPTS,
  hashPassword, verifyPassword, genOtp, hashOtp,
};
