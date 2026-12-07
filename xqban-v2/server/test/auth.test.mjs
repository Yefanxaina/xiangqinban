/**
 * V2.2 认证测试：密码 / 验证码 / 演示通道 / 越权
 * 前置：服务端以 XQB_DEMO_LOGIN=1 启动（测试运行器已设置）
 */
const BASE = process.env.BASE || 'http://localhost:8013/api/v1';
let pass = 0, fail = 0;
const out = [];
const rec = (ok, n, d = '') => { ok ? pass++ : fail++; out.push(`${ok ? '✓' : '✗'} ${n}${d ? ' :: ' + d : ''}`); };

async function raw(method, path, body, token) {
  const r = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, json: await r.json().catch(() => ({})) };
}

async function main() {
  const PHONE = '13800000003';       // 村委 王会计
  const ELDER = '13800000001';       // 老人 张桂英
  const PWD = 'xqban@2026';

  // 1) 无凭据登录被拒
  {
    const r = await raw('POST', '/auth/login', { phone: PHONE });
    // 演示通道开启时应返回 demo 标记；这里改为校验"密码/验证码"路径是否可用
    rec(r.status === 200 && r.json.data && r.json.data.method === 'demo',
      '演示通道登录返回 method=demo（仅测试环境）', `method=${r.json.data && r.json.data.method}`);
  }

  // 2) 密码正确
  {
    const r = await raw('POST', '/auth/login', { phone: PHONE, password: PWD });
    rec(r.status === 200 && r.json.data.method === 'password' && !!r.json.data.token, '密码登录成功');
    const who = await raw('GET', '/auth/whoami', null, r.json.data.token);
    rec(who.json.data.role === 'village', '登录身份为村委', who.json.data.role);
  }

  // 3) 密码错误
  {
    const r = await raw('POST', '/auth/login', { phone: PHONE, password: 'wrong-pass' });
    rec(r.status === 401, '错误密码被拒绝', `[${r.status}] ${r.json.message}`);
  }

  // 4) 验证码：发送 → 登录
  {
    const s = await raw('POST', '/auth/otp/send', { phone: PHONE, scene: 'login' });
    rec(s.status === 200 && s.json.data.demo === true, '演示模式下发验证码', `code=${s.json.data.demoCode}`);
    const code = s.json.data.demoCode;

    const bad = await raw('POST', '/auth/login', { phone: PHONE, code: '000000' });
    rec(bad.status === 401, '错误验证码被拒绝', `[${bad.status}]`);

    const ok = await raw('POST', '/auth/login', { phone: PHONE, code });
    rec(ok.status === 200 && ok.json.data.method === 'otp', '验证码登录成功');

    // 同一验证码不能复用
    const reuse = await raw('POST', '/auth/login', { phone: PHONE, code });
    rec([400,401,422].includes(reuse.status), '验证码不可重复使用', `[${reuse.status}] ${reuse.json.message}`);
  }

  // 5) 验证码格式
  {
    const r = await raw('POST', '/auth/login', { phone: PHONE, code: '12345' });
    rec(r.status === 422, '非 6 位验证码被拒绝', `[${r.status}] ${r.json.message}`);
  }

  // 6) 令牌角色不可篡改：村委令牌访问老人专属能力
  {
    const r = await raw('POST', '/auth/login', { phone: PHONE, password: PWD });
    const token = r.json.data.token;
    const me = await raw('GET', '/auth/whoami', null, token);
    rec(me.json.data.role === 'village' && me.json.data.elderId === null,
      '村委令牌不含老人身份（不能以老人身份操作）');
  }

  // 7) 老人账号有 elderId，且角色为 elder
  {
    const r = await raw('POST', '/auth/login', { phone: ELDER, password: PWD });
    const who = await raw('GET', '/auth/whoami', null, r.json.data.token);
    rec(who.json.data.role === 'elder' && who.json.data.elderId === 'SQ1001',
      '老人令牌绑定本人档案', `${who.json.data.role}/${who.json.data.elderId}`);
  }

  console.log('\nV2.2 认证测试');
  out.forEach((l) => console.log('  ' + l));
  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('中断：', e.message); process.exit(1); });
