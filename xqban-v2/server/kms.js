'use strict';
/**
 * KMS 适配层（R14.6.6-A）
 * 双实现：mock（本地） / aliyun（阿里云 KMS，需 SDK + 实例 RAM 角色）
 * 规则：
 *  - 生产 XQB_KMS_PROVIDER=aliyun，KMS 失败必须抛错，绝不降级到 mock
 *  - 主密钥不出 KMS；解包后的 DEK 只在内存短暂存在（无法承诺"不进内存"）
 *  - 不打印明文密钥
 */
const crypto = require('crypto');

class KMSProvider {
  async wrapKey(dek) { throw new Error('not implemented'); }
  async unwrapKey(wrapped) { throw new Error('not implemented'); }
  async healthCheck() { throw new Error('not implemented'); }
}

/** 本地 mock：用进程内主密钥包装，仅供开发/测试 */
class MockKMS extends KMSProvider {
  constructor() {
    super();
    const raw = process.env.XQB_MASTER_KEY;
    this.label = 'mock';
    this.version = process.env.XQB_KMS_KEY_VERSION || 'mock-1';
    this._key = raw ? Buffer.from(raw, 'base64') : crypto.randomBytes(32);
    if (!raw) console.warn('[kms] mock 未配置 XQB_MASTER_KEY，使用进程内临时密钥（仅开发）');
  }
  async wrapKey(dek) {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', this._key, iv);
    const ct = Buffer.concat([c.update(dek), c.final()]);
    return {
      wrapped: Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64'),
      keyVersion: this.version,
      provider: 'mock',
    };
  }
  async unwrapKey(wrapped) {
    const buf = Buffer.from(wrapped, 'base64');
    if (buf.length < 28) throw new Error('wrapped DEK 格式不正确');
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const ct = buf.subarray(28);
    const d = crypto.createDecipheriv('aes-256-gcm', this._key, iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(ct), d.final()]);
  }
  async healthCheck() { return { ok: true, provider: 'mock', keyVersion: this.version }; }
}

/** 阿里云 KMS：真实调用；未安装 SDK 或未配置密钥时明确失败 */
class AliyunKMS extends KMSProvider {
  constructor() {
    super();
    this.label = 'aliyun';
    this.keyId = process.env.XQB_KMS_KEY_ID || '';
    this.region = process.env.XQB_KMS_REGION || 'cn-hangzhou';
    this.version = process.env.XQB_KMS_KEY_VERSION || 'aliyun-1';
    this._client = null;
  }
  _init() {
    if (!this.keyId) throw new Error('未配置 XQB_KMS_KEY_ID，禁止启动阿里云 KMS 模式');
    if (this._client) return this._client;
    let pkg;
    try {
      pkg = require('@alicloud/kms20160120');
    } catch (e) {
      throw new Error('阿里云 KMS SDK 未安装（@alicloud/kms20160120），拒绝降级到 mock');
    }
    const Config = require('@alicloud/openapi-client').Config;
    const config = new Config({ regionId: this.region, endpoint: `kms.${this.region}.aliyuncs.com` });
    this._client = new pkg.Client(config);   // ECS 实例 RAM 角色自动取凭证
    return this._client;
  }
  async wrapKey(dek) {
    const client = this._init();
    const req = new (require('@alicloud/kms20160120').EncryptRequest)({
      keyId: this.keyId, plaintext: Buffer.from(dek).toString('base64'),
    });
    const res = await client.encrypt(req);
    if (!res || !res.body || !res.body.ciphertextBlob) throw new Error('KMS Encrypt 返回为空');
    return { wrapped: res.body.ciphertextBlob, keyVersion: res.body.keyVersionId || this.version, provider: 'aliyun' };
  }
  async unwrapKey(wrapped) {
    const client = this._init();
    const req = new (require('@alicloud/kms20160120').DecryptRequest)({ ciphertextBlob: wrapped });
    const res = await client.decrypt(req);
    if (!res || !res.body || !res.body.plaintext) throw new Error('KMS Decrypt 返回为空');
    return Buffer.from(res.body.plaintext, 'base64');
  }
  async healthCheck() {
    const client = this._init();
    const req = new (require('@alicloud/kms20160120').DescribeKeyRequest)({ keyId: this.keyId });
    const res = await client.describeKey(req);
    return { ok: !!res, provider: 'aliyun', keyId: this.keyId };
  }
}

function getKMS() {
  const mode = String(process.env.XQB_KMS_PROVIDER || 'mock').toLowerCase();
  if (mode === 'aliyun') return new AliyunKMS();
  if (mode === 'mock') return new MockKMS();
  throw new Error(`未知的 XQB_KMS_PROVIDER: ${mode}`);
}

module.exports = { KMSProvider, MockKMS, AliyunKMS, getKMS };
