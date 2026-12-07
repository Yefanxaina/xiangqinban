/**
 * V2.2 第二批：联系人调度 + 越权回归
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
const login = async (phone) => (await raw('POST', '/auth/login', { phone, password: 'xqban@2026' })).json.data.token;

async function main() {
  const elder = await login('13800000001');   // 张桂英 SQ1001
  const elder2 = await login('13800000002');  // 刘小军（代办员，不是老人）用于对照
  const village = await login('13800000003');
  const family = await login('13800000004');
  const doctor = await login('13800000005');

  // ---------- A. 老人越权建单 ----------
  {
    const r = await raw('POST', '/orders', { elderId: 'SQ1002', itemCode: 'X', itemName: '越权测试', line: 'medical' }, elder);
    rec(r.status === 403, '老人不能为他人建单', `[${r.status}] ${r.json.message}`);

    const ok = await raw('POST', '/orders', { elderId: 'SQ1001', itemCode: 'X', itemName: '本人诉求', line: 'medical' }, elder);
    rec(ok.status === 200 && ok.json.data.orderNo, '老人可为本人建单');
  }

  // ---------- B. 代买对象级授权 ----------
  {
    // 用 SQ1002：家属 U1004 只被授权 SQ1001，可验证越权拦截
    const o = await raw('POST', '/orders', { elderId: 'SQ1002', itemCode: 'LIFE_BUY', itemName: '代买代送', line: 'life', source: 'village' }, village);
    const orderNo = o.json.data.orderNo;
    const po = await raw('POST', '/purchase/orders', { orderNo }, village);
    const pid = po.json.data.purchaseId;
    rec(!!pid, '村委可建代买单');

    const deny = await raw('GET', `/purchase/orders/${pid}`, null, family);
    rec([403, 404].includes(deny.status), '未授权家属读代买单被拒', `[${deny.status}]`);

    const denyItems = await raw('POST', `/purchase/orders/${pid}/items`, { name: '药', qty: 1, unitPrice: 100 }, family);
    rec([403, 404].includes(denyItems.status), '未授权家属改代买单被拒', `[${denyItems.status}]`);
  }

  // ---------- C. 家属联系人 ----------
  {
    const r = await raw('GET', '/contacts/family', null, elder);
    const items = r.json.data.items || [];
    rec(r.status === 200 && items.length >= 1 && items.every((c) => c.name), '老人可查本人已验证家属', `${items.length} 位`);

    const other = await raw('GET', '/contacts/family?elderId=SQ1002', null, elder);
    rec(other.status === 403, '老人查他人联系人被拒', `[${other.status}]`);
  }

  // ---------- D. 问诊匹配：只匹配值班且空闲 ----------
  {
    const r = await raw('GET', '/contacts/resolve?service=CLINIC', null, elder);
    const list = r.json.data.candidates || [];
    const busy = (r.json.data.note || '').includes('忙线');
    rec(r.status === 200 && list.length === 1 && list[0].name === '李建国', '问诊只匹配在岗空闲村医', `候选 ${list.length}`);
    rec(busy, '忙线人员被排除并说明', r.json.data.note || '');
  }

  // ---------- E. 社保 / 高龄补贴 走不同职责 ----------
  {
    const cert = await raw('GET', '/contacts/resolve?service=CERT', null, elder);
    const sub = await raw('GET', '/contacts/resolve?service=SUBSIDY', null, elder);
    const c1 = cert.json.data.candidates[0];
    const c2 = sub.json.data.candidates[0];
    // 民政岗位当前无人：社保有负责人，高龄补贴必须转待分派，而不是复用社保的人
    rec(c1 && c1.label === '社保负责人', '社保匹配社保联络员', c1 && c1.label);
    rec(!c2 && sub.json.data.fallback === 'dispatch_queue', '民政无岗时转待分派，不复用社保联络员', sub.json.data.fallback);
  }

  // ---------- F. 紧急呼叫：多方 + 120 不代拨 ----------
  {
    const r = await raw('POST', '/emergencies', { elderId: 'SQ1001', level: 'urgent' }, elder);
    const d = r.json.data;
    const types = new Set((d.targets || []).map((t) => t.type));
    rec(r.status === 200 && types.has('family') && types.has('doctor') && types.has('village'),
      '已生成多方联络目标（不代表已送达）', [...types].join(','));
    rec(d.dispatchedTo120 === false && d.hotline && d.hotline.tel === '120',
      '明确未代拨 120，仅提供直接拨号');
    rec(d.gateway === 'not_configured', '未配置网关时如实标注', d.gateway);

    // 送达侧核对：应生成待发送记录，且不得出现 delivered
    const ntfs = (await raw('GET', '/notifications?status=queued', null, village)).json.data.items || [];
    const mine = ntfs.filter((n) => n.ref_no === d.eventId);
    rec(mine.length === d.targets.length, '每个目标都有待发送通知记录', `${mine.length}/${d.targets.length}`);
    rec(mine.every((n) => n.result === 'gateway_not_configured'), '未配置网关的通知标记为未送达');
    const delivered = ((await raw('GET', '/notifications', null, village)).json.data.items || [])
      .filter((n) => n.ref_no === d.eventId && n.status === 'delivered');
    rec(delivered.length === 0, '接警前不存在"已送达"记录', `delivered=${delivered.length}`);

    const ack = await raw('POST', `/emergencies/${d.eventId}/ack`, {}, doctor);
    rec(ack.status === 200 && ack.json.data.status === 'acknowledged', '村医可确认接警');

    const esc = await raw('POST', `/emergencies/${d.eventId}/escalate`, {}, village);
    rec(esc.status === 200 && esc.json.data.status === 'upgraded', '村委可升级事件');
  }

  // ---------- G. 会话：创建不等于接通 ----------
  {
    const fam = (await raw('GET', '/contacts/family', null, elder)).json.data.items[0];
    const c = await raw('POST', '/calls', { targetType: 'family', targetId: fam.id }, elder);
    rec(c.status === 200 && c.json.data.status === 'calling', '创建会话为 calling，非接通');
    rec(c.json.data.gateway === 'not_configured', '未接音视频网关时如实标注');

    const other = await raw('POST', `/calls/${c.json.data.sessionId}/respond`, { accept: true }, village);
    rec(other.status === 403, '非参与者不能响应会话', `[${other.status}]`);

    const resp = await raw('POST', `/calls/${c.json.data.sessionId}/respond`, { accept: true }, family);
    rec(resp.status === 200 && resp.json.data.status === 'accepted', '家属可接听');
  }

  // ---------- H. 医护数据范围收紧 ----------
  {
    const who = await raw('GET', '/auth/whoami', null, doctor);
    const doctorId = who.json.data.id;

    // 前置条件：确实存在未派给该村医的工单
    const allOrders = (await raw('GET', '/orders?limit=200', null, village)).json.data.items || [];
    const notMine = allOrders.filter((o) => o.assigneeId !== doctorId);
    rec(notMine.length > 0, '存在未派给该村医的工单（测试前置）', `${notMine.length}/${allOrders.length}`);

    // 列表：每一条都必须派给本人
    const list = (await raw('GET', '/orders?limit=200', null, doctor)).json.data.items || [];
    rec(list.every((o) => o.assigneeId === doctorId), '村医列表每条都派给本人', `${list.length} 条`);

    // 详情：读未派单的工单必须 403
    if (notMine.length) {
      const detail = await raw('GET', `/orders/${notMine[0].no}`, null, doctor);
      rec(detail.status === 403, '村医读未派单工单被拒', `[${detail.status}] ${detail.json.message || ''}`);
    }
  }

  console.log('\nV2.2 联系人调度与越权测试');
  out.forEach((l) => console.log('  ' + l));
  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('中断：', e.message); process.exit(1); });
