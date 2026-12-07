'use strict';
/**
 * 文件信封加密（R14.6.1）
 * - 每份文件独立 AES-256-GCM 数据密钥
 * - 数据密钥用主密钥加密后随记录保存（信封加密）
 * - 主密钥来源：XQB_MASTER_KEY(base64 32字节)；生产缺省拒绝启动
 * - 开发/测试可用 XQB_ALLOW_DEV_KEY=1 生成临时主密钥（进程重启后旧文件不可解，仅限演示）
 */
const crypto = require('crypto');

let cachedMaster = null;
let warnedEphemeral = false;

/** 主密钥环：当前 + 历史（轮换过渡期可解旧文件） */
function masterKeys() {
  const list = [];
  const raw = process.env.XQB_MASTER_KEY;
  if (raw) list.push(Buffer.from(raw, 'base64'));
  const olds = String(process.env.XQB_MASTER_KEY_OLD || '').split(',').filter(Boolean);
  olds.forEach((k) => list.push(Buffer.from(k, 'base64')));
  return list;
}

function masterKey() {
  if (cachedMaster) return cachedMaster;
  const raw = process.env.XQB_MASTER_KEY;
  if (raw) {
    const buf = Buffer.from(raw, 'base64');
    if (buf.length !== 32) throw new Error('XQB_MASTER_KEY 必须是 base64 编码的 32 字节密钥');
    cachedMaster = buf;
    return cachedMaster;
  }
  const prod = ['production', 'prod'].includes(String(process.env.XQB_ENV || process.env.NODE_ENV || '').toLowerCase());
  if (prod && process.env.XQB_ALLOW_DEV_KEY !== '1') {
    throw new Error('正式环境缺少 XQB_MASTER_KEY，拒绝启动（不允许使用临时密钥）');
  }
  if (!warnedEphemeral) {
    console.warn('[crypto] 未配置 XQB_MASTER_KEY，已生成临时主密钥（仅演示，重启后旧文件不可解密）');
    warnedEphemeral = true;
  }
  cachedMaster = crypto.randomBytes(32);
  return cachedMaster;
}

function gcmEncrypt(key, plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(plain), c.final()]);
  return { iv, tag: c.getAuthTag(), ct };
}

function gcmDecrypt(key, iv, tag, ct) {
  const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]);
}

/** 加密文件，返回落盘数据与信封信息 */
function encryptFile(plain) {
  const dataKey = crypto.randomBytes(32);
  const body = gcmEncrypt(dataKey, plain);
  const wrapped = gcmEncrypt(masterKey(), dataKey);
  return {
    cipher: body.ct,
    meta: {
      alg: 'aes-256-gcm',
      iv: body.iv.toString('base64'),
      tag: body.tag.toString('base64'),
      keyWrapped: wrapped.ct.toString('base64'),
      keyIv: wrapped.iv.toString('base64'),
      keyTag: wrapped.tag.toString('base64'),
      keyVersion: process.env.XQB_KMS_KEY_VERSION || 'dev-1',
    },
  };
}

/** 解密文件 */
function decryptFile(cipher, meta) {
  if (!meta || meta.alg !== 'aes-256-gcm') throw new Error('文件缺少加密元数据');
  const keys = masterKeys();
  if (!keys.length) keys.push(masterKey());
  let dataKey = null;
  for (const k of keys) {
    try {
      dataKey = gcmDecrypt(k, Buffer.from(meta.keyIv, 'base64'), Buffer.from(meta.keyTag, 'base64'), Buffer.from(meta.keyWrapped, 'base64'));
      break;
    } catch (e) { /* 尝试下一把（密钥轮换过渡） */ }
  }
  if (!dataKey) throw new Error('主密钥不匹配（可能已轮换且未配置旧密钥）');
  return gcmDecrypt(dataKey, Buffer.from(meta.iv, 'base64'), Buffer.from(meta.tag, 'base64'), cipher);
}

/** EXIF 清理：JPEG 去除 APPn（含 GPS/设备信息），PNG 去除 eXIf/tEXt */
function stripExif(buf, mime) {
  if (mime === 'image/jpeg' && buf[0] === 0xff && buf[1] === 0xd8) {
    const out = [buf.subarray(0, 2)];
    let i = 2;
    while (i < buf.length - 1) {
      if (buf[i] !== 0xff) { out.push(buf.subarray(i)); break; }
      const marker = buf[i + 1];
      if (marker === 0xda) { out.push(buf.subarray(i)); break; }   // SOS 之后是图像数据
      const len = buf.readUInt16BE(i + 2);
      const isApp = marker >= 0xe0 && marker <= 0xef;
      if (!isApp) out.push(buf.subarray(i, i + 2 + len));
      i += 2 + len;
    }
    return Buffer.concat(out);
  }
  if (mime === 'image/png' && buf.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') {
    const out = [buf.subarray(0, 8)];
    let i = 8;
    while (i + 8 <= buf.length) {
      const len = buf.readUInt32BE(i);
      const type = buf.subarray(i + 4, i + 8).toString('ascii');
      const total = 12 + len;
      if (type !== 'eXIf' && type !== 'tEXt' && type !== 'zTXt' && type !== 'iTXt') out.push(buf.subarray(i, i + total));
      i += total;
      if (type === 'IEND') break;
    }
    return Buffer.concat(out);
  }
  return buf;
}

/** 重新包装数据密钥：用任意可用的旧主密钥解包，再用当前主密钥包装（轮换用） */
function rewrap(meta) {
  const keys = masterKeys();
  if (!keys.length) keys.push(masterKey());
  let dataKey = null;
  for (const k of keys) {
    try {
      dataKey = gcmDecrypt(k, Buffer.from(meta.keyIv, 'base64'), Buffer.from(meta.keyTag, 'base64'), Buffer.from(meta.keyWrapped, 'base64'));
      break;
    } catch (e) { /* next */ }
  }
  if (!dataKey) throw new Error('没有可解开该文件的主密钥');
  const wrapped = gcmEncrypt(masterKey(), dataKey);
  return {
    keyWrapped: wrapped.ct.toString('base64'),
    keyIv: wrapped.iv.toString('base64'),
    keyTag: wrapped.tag.toString('base64'),
    keyVersion: process.env.XQB_KMS_KEY_VERSION || 'dev-1',
  };
}

module.exports = { encryptFile, decryptFile, masterKey, stripExif, rewrap };
