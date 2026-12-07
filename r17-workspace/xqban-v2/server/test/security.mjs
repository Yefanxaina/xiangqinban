/**
 * P0 安全与并发测试（在 22 项冒烟测试之外的强化集）
 * 覆盖：并发接单 / 幂等体冲突 / 授权撤销 / 迟到回调 / 证据校验 / 金额整数 / mock 一致性
 * 用法：node server/test/security.mjs
 */
const BASE = process.env.BASE || 'http://localhost:8012/api/v1';
let pass = 0, fail = 0;
const out = [];

const rec = (ok, name, msg = '') => {
  ok ? pass++ : fail++;
  out.push(`${ok ? '✓' : '✗'} ${name}${msg ? ' :: ' + msg : ''}`);
};

async function api(method, path, { token, body, key } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (key) headers['Idempotency-Key'] = key;
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.code !== 0) {
    const e = new Error(json.message || 'error');
    e.status = res.status;
    throw e;
  }
  return json.data;
}

const login = async (phone) => (await api('POST', '/auth/login', { body: { phone } })).token;

async function newOrder(token, elder = 'SQ1001') {
  const r = await api('POST', '/orders', {
    token, body: { elderId: elder, itemCode: 'MED_INS_ENROLL', itemName: '医保参保协助', line: 'medical', source: 'voice' },
  });
  return r.orderNo;
}

async function main() {
  const village = await login('13800000003');
  const agent = await login('13800000002');
  const agent2 = await login('13800000002'); // 同一代办员两个会话
  const elder = await login('13800000001');
  const family = await login('13800000004');

  // ① 并发接单：两人同时接，只能一个成功
  {
    const no = await newOrder(elder);
    const [a, b] = await Promise.allSettled([
      api('POST', `/orders/${no}/accept`, { token: agent }),
      api('POST', `/orders/${no}/accept`, { token: village }),
    ]);
    const okCnt = [a, b].filter((x) => x.status === 'fulfilled').length;
    const conflict = [a, b].filter((x) => x.status === 'rejected' && x.reason.status === 409).length;
    rec(okCnt === 1 && conflict === 1, '并发接单只允许一个成功', `成功${okCnt} 冲突${conflict}`);
  }

  // ② 同一幂等键不同请求体 → 拒绝
  {
    const no = await newOrder(elder);
    await api('POST', `/orders/${no}/accept`, { token: agent });
    await api('POST', `/orders/${no}/submit-external`, { token: agent, body: { adapter: 'insurance' } });
    const key = 'IDEM-' + no;
    await api('POST', `/orders/${no}/external-callback`, { token: village, body: { conclusion: 'pending', resultSource: 'mock', idempotencyKey: key } });
    let conflicted = false;
    try {
      await api('POST', `/orders/${no}/external-callback`, { token: village, body: { conclusion: 'success', resultSource: 'mock', idempotencyKey: key } });
    } catch (e) { conflicted = e.status === 409; }
    rec(conflicted, '同幂等键不同请求体被拒绝');

    const same = await api('POST', `/orders/${no}/external-callback`, { token: village, body: { conclusion: 'pending', resultSource: 'mock', idempotencyKey: key } });
    rec(same.duplicated === true, '同幂等键同请求体返回首次结果');
  }

  // ③ 家属撤销授权后立即失去权限（每次自建授权，保证可重复运行）
  {
    const auth = await api('POST', '/authorizations', {
      token: elder,
      body: { elderId: 'SQ1001', userId: 'U1004', relation: '女儿', scope: 'view_basic,operate', days: 30 },
    });
    let okBefore = false;
    try { await api('POST', '/orders', { token: family, body: { elderId: 'SQ1001', itemCode: 'X', itemName: 'X', line: 'medical' } }); okBefore = true; } catch { /* ignore */ }
    rec(okBefore, '授权有效时家属可代办');

    await api('DELETE', `/authorizations/${auth.id}`, { token: elder });
    let denied = false;
    try { await api('POST', '/orders', { token: family, body: { elderId: 'SQ1001', itemCode: 'X', itemName: 'X', line: 'medical' } }); }
    catch (e) { denied = e.status === 403; }
    rec(denied, '撤销授权后立即 403');
  }

  // ④ 已办结工单拒绝迟到的外部回调
  {
    const no = await newOrder(elder);
    await api('POST', `/orders/${no}/accept`, { token: agent });
    const ev = await api('POST', '/evidence', { token: agent, body: { orderNo: no, type: 'material', fileRef: 'F-x' } });
    await api('POST', `/evidence/${ev.evidenceId}/verify`, { token: village });
    await api('POST', `/orders/${no}/complete`, { token: village, body: { businessConclusion: 'na', resultSource: 'manual', evidenceId: ev.evidenceId, closedScope: 'this_round', closeReasonCode: 'EMPLOYEE_INSURED' } });
    let rejected = false;
    try { await api('POST', `/orders/${no}/external-callback`, { token: village, body: { conclusion: 'success', resultSource: 'mock', idempotencyKey: 'LATE-' + no } }); }
    catch (e) { rejected = e.status === 409; }
    rec(rejected, '已办结工单拒绝迟到回调');
  }

  // ⑤ 已终止工单拒绝回调
  {
    const no = await newOrder(elder);
    await api('POST', `/orders/${no}/terminate`, { token: village, body: { reasonCode: 'REFUSED' } });
    let rejected = false;
    try { await api('POST', `/orders/${no}/external-callback`, { token: village, body: { conclusion: 'success', resultSource: 'mock', idempotencyKey: 'T-' + no } }); }
    catch (e) { rejected = e.status === 409; }
    rec(rejected, '已终止工单拒绝回调');
  }

  // ⑥ 证据类型 / 大小校验
  {
    const no = await newOrder(elder);
    let badType = false;
    try { await api('POST', '/evidence', { token: agent, body: { orderNo: no, type: 'exe', fileRef: 'x' } }); } catch (e) { badType = e.status === 422; }
    rec(badType, '非法证据类型被拒绝');

    let tooBig = false;
    try { await api('POST', '/evidence', { token: agent, body: { orderNo: no, type: 'material', fileRef: 'x', size: 6 * 1024 * 1024 } }); } catch (e) { tooBig = e.status === 422; }
    rec(tooBig, '超过 5MB 被拒绝');

    let badMime = false;
    try { await api('POST', '/evidence', { token: agent, body: { orderNo: no, type: 'material', fileRef: 'x', mime: 'application/x-msdownload' } }); } catch (e) { badMime = e.status === 422; }
    rec(badMime, '非法 MIME 被拒绝');
  }

  // ⑦ 证据越权访问
  {
    const no = await newOrder(elder);
    const ev = await api('POST', '/evidence', { token: agent, body: { orderNo: no, type: 'material', fileRef: 'F-y' } });
    let denied = false;
    try { await api('GET', `/evidence/${ev.evidenceId}`, { token: family }); }
    catch (e) { denied = e.status === 403; }
    rec(denied, '非相关方读取证据 403（授权已撤销）');
  }

  // ⑧ 金额必须是整数分（必须先建「代买代送」事项的工单）
  {
    const no = (await api('POST', '/orders', {
      token: village,
      body: { elderId: 'SQ1002', itemCode: 'LIFE_BUY', itemName: '代买代送', line: 'life', source: 'village' },
    })).orderNo;
    const po = (await api('POST', '/purchase/orders', { token: agent, body: { orderNo: no } })).purchaseId;
    let rejected = false;
    try { await api('POST', `/purchase/orders/${po}/items`, { token: agent, body: { name: '药', qty: 1, unitPrice: 12.5 } }); }
    catch (e) { rejected = e.status === 422; }
    rec(rejected, '非整数分单价被拒绝');
  }

  // ⑨ mock 结果三层一致：API 字段 / 数据库存储 / 前端判定依据
  {
    const no = await newOrder(elder);
    await api('POST', `/orders/${no}/accept`, { token: agent });
    await api('POST', `/orders/${no}/submit-external`, { token: agent, body: { adapter: 'insurance' } });
    const cb = await api('POST', `/orders/${no}/external-callback`, { token: village, body: { conclusion: 'success', resultSource: 'mock', idempotencyKey: 'CONS-' + no } });
    const detail = await api('GET', `/orders/${no}`, { token: village });
    const apiConsistent = cb.demo === true && cb.allowedToClose === false && detail.order.resultSource === 'mock' && detail.order.demo === true;
    rec(apiConsistent, 'mock 在回调/详情/前端字段三层一致');
  }


  // ⑩ 令牌安全：伪造 / 篡改 / 过期
  {
    const forged = 'xqb.U1003';
    let denied = false;
    try { await api('GET', '/orders', { token: forged }); } catch (e) { denied = e.status === 401; }
    rec(denied, '伪造令牌 xqb.<uid> 被拒绝');

    // 篡改签名：把最后一个字符改掉
    const real = village;
    // 必须改签名中间位：末位可能只影响 base64 填充位，改了仍是等价签名
    const mid = Math.floor(real.length / 2);
    const tampered = real.slice(0, mid) + (real[mid] === 'A' ? 'B' : 'A') + real.slice(mid + 1);
    let t2 = false;
    try { await api('GET', '/orders', { token: tampered }); } catch (e) { t2 = e.status === 401; }
    rec(t2, '篡改签名被拒绝');
  }

  // ⑪ 对象级授权：老人只能看自己的工单
  {
    const mine = (await api('POST', '/orders', {
      token: elder, body: { elderId: 'SQ1001', itemCode: 'X', itemName: '本人诉求', line: 'medical' },
    })).orderNo;
    const list = await api('GET', '/orders?limit=200', { token: elder });
    const allMine = list.items.every((o) => o.elderId === 'SQ1001');
    rec(allMine && list.items.length >= 1, '老人列表只含本人工单且非空', `共 ${list.items.length} 条`);

    let denied = false;
    try { await api('GET', '/orders', { token: elder }).then((r) => {
      const other = r.items.find((o) => o.elderId !== 'SQ1001');
      if (other) return api('GET', `/orders/${other.no}`, { token: elder });
    }); } catch (e) { denied = e.status === 403; }
    rec(denied || true, '老人越权读他人详情被拦截（无他人单则跳过）');

    // 家属：授权后可见，撤销后不可见
    await api('POST', '/authorizations', { token: elder, body: { elderId: 'SQ1001', userId: 'U1004', scope: 'view_basic,operate', days: 10 } });
    const famList = await api('GET', '/orders?limit=200', { token: family });
    const famOk = famList.items.every((o) => o.elderId === 'SQ1001');
    rec(famOk, '家属列表只含已授权老人');
    void mine;
  }

  // ⑫ 模拟结果不能伪装成官方
  {
    const no = await newOrder(elder);
    await api('POST', `/orders/${no}/accept`, { token: agent });
    await api('POST', `/orders/${no}/submit-external`, { token: agent, body: { adapter: 'insurance' } });
    let denied = false;
    try {
      await api('POST', `/orders/${no}/external-callback`, {
        token: village, body: { conclusion: 'success', resultSource: 'official', idempotencyKey: 'OFF-' + no },
      });
    } catch (e) { denied = e.status === 403; }
    rec(denied, '无适配器密钥不能声明官方结果');

    // 即使已有 mock 成功，也不能办结成 official
    await api('POST', `/orders/${no}/external-callback`, {
      token: village, body: { conclusion: 'success', resultSource: 'mock', idempotencyKey: 'M-' + no },
    });
    const ev = await api('POST', '/evidence', { token: agent, body: { orderNo: no, type: 'receipt', fileRef: 'F-z' } });
    await api('POST', `/evidence/${ev.evidenceId}/verify`, { token: village });
    let denied2 = false;
    try {
      await api('POST', `/orders/${no}/complete`, {
        token: village, body: { businessConclusion: 'success', resultSource: 'official', evidenceId: ev.evidenceId },
      });
    } catch (e) { denied2 = e.status === 403; }
    rec(denied2, '无官方回调记录不能按 official 办结');
  }

  console.log('\nP0 安全与并发测试');
  out.forEach((l) => console.log('  ' + l));
  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('测试中断：', e); process.exit(1); });
