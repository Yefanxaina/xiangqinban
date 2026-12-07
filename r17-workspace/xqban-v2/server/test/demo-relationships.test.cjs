'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
process.env.XQB_DB = ':memory:';
process.env.XQB_DEMO_LOGIN = '1';
const { initSchema, get, all } = require('../db');
const { seed, ensureDemoData } = require('../seed');
const { routes } = require('../api');
const { verify } = require('../auth');
initSchema();
seed();
ensureDemoData();
const user = id => get('SELECT * FROM app_user WHERE id=?', id);
const elder = user('U1001');
const village = user('U1003');
const son = user('U1013');
const otherElder = user('U1014');
const isolated = user('U1015');

function request(method, path, actor, opts = {}) {
  const route = routes.find(row => row.method === method && row.path === '/api/v1' + path);
  assert.ok(route && (!route.roles || route.roles.includes(actor?.role)), path);
  return route.handler({ actor, params: {}, query: {}, body: {}, ...opts });
}

test('every seeded account is discoverable and switching resolves the selected backend identity', () => {
  const users = request('GET', '/demo/users', elder, { query: { pageSize: 50 } });
  assert.equal(users.total, get('SELECT COUNT(*) AS n FROM app_user').n);
  for (const row of users.items) {
    const { token, user } = request('POST', '/demo/switch', elder, { body: { userId: row.id } });
    assert.equal(verify(token).uid, row.id);
    assert.equal(user.role, row.role);
    assert.ok(!Object.hasOwn(row, 'phone'));
  }
  const graph = request('GET', '/demo/elder-graph', elder, { query: { elderId: otherElder.elder_id } });
  assert.equal(graph.elders.length, get('SELECT COUNT(*) AS n FROM elder').n);
  assert.equal(graph.selected.id, otherElder.elder_id);
  assert.equal(graph.families.filter(f => f.userId === son.id).length, 2);
  assert.ok(!graph.families.some(f => f.userId === isolated.id));
  assert.deepEqual(request('GET', '/demo/users', elder, { query: { role: 'family', q: isolated.name } }).items.map(x => x.id), [isolated.id]);
});

test('production and disabled demo mode both deny directory, graph, identity switching and phone-only login', () => {
  const original = process.env.NODE_ENV;
  const hadOriginal = Object.hasOwn(process.env, 'NODE_ENV');
  try {
    for (const [mode, flag] of [['production','1'], ['development','0']]) {
      process.env.NODE_ENV = mode;
      process.env.XQB_DEMO_LOGIN = flag;
      assert.equal(request('GET','/demo/status',null).enabled,false);
      assert.throws(() => request('GET','/demo/users',elder), { status:403 });
      assert.throws(() => request('GET','/demo/elder-graph',elder), { status:403 });
      assert.throws(() => request('POST','/demo/switch',elder,{body:{userId:village.id}}), { status:403 });
      assert.throws(() => request('POST','/auth/login',null,{body:{phone:elder.phone}}), { status:422 });
    }
  } finally {
    if (hadOriginal) process.env.NODE_ENV = original; else delete process.env.NODE_ENV;
    process.env.XQB_DEMO_LOGIN = '1';
  }
});

test('verified relationship, limited grants, cross-family isolation and revoked grants survive startup', () => {
  const grants = request('GET', '/authorizations', son).items;
  assert.deepEqual(new Set(grants.map(g => g.elderId)), new Set([elder.elder_id, otherElder.elder_id]));
  assert.equal(request('GET', '/family/circle', otherElder).elder.id, otherElder.elder_id);
  const query = { elderId: otherElder.elder_id };
  assert.throws(() => request('GET','/family/circle',isolated,{query}), { status:403 });
  assert.ok(!request('GET','/authorizations',isolated).items.length);
  const grant = grants.find(g => g.elderId === otherElder.elder_id);
  request('DELETE','/authorizations/:id',otherElder,{params:{id:grant.id}});
  ensureDemoData();
  assert.equal(get('SELECT status FROM family_authorization WHERE id=?', grant.id).status,'revoked');
  assert.throws(() => request('GET','/family/circle',son,{query}), { status:403 });
});

test('real care team changes preserve previous responsibility and cannot be assigned cross-village', () => {
  const params = { elderId: elder.elder_id };
  const nurse = user('U1011');
  assert.throws(() => request('POST','/care-team/:elderId/assign',{...village,village:'柳林村'},{params,body:{serviceRole:'nurse',staffId:nurse.id,reason:'测试'}}), { status:403 });
  const alternate = user('U1006');
  request('POST','/care-team/:elderId/assign',village,{params,body:{serviceRole:'doctor',staffId:alternate.id,reason:'合成演示换班'}});
  assert.deepEqual(all("SELECT staff_id FROM care_team WHERE elder_id=? AND service_role='doctor' AND status='active'", elder.elder_id).map(row => row.staff_id), [alternate.id]);
  assert.equal(get('SELECT previous_staff_id FROM care_team_assignment_log WHERE elder_id=?', elder.elder_id).previous_staff_id, 'U1005');
  assert.equal(request('GET','/care-team',elder).items.find(member => member.serviceRole === 'doctor').staffId, alternate.id);
});

test('relationship confirmation and consent remain independent and reach both accounts', () => {
  const invite = request('POST','/family/links',otherElder,{body:{relation:'亲属'}});
  const claim = request('POST','/family/links/claim',isolated,{body:{code:invite.code}});
  assert.equal(claim.id,invite.id);
  assert.throws(() => request('POST','/family/links/claim',son,{body:{code:invite.code}}),{status:409});
  assert.throws(() => request('POST','/family/links/:id/decide',elder,{params:{id:invite.id},body:{decision:'confirm'}}),{status:404});
  assert.equal(request('GET','/notifications/mine',otherElder).items[0].ref,invite.id);
  request('POST','/family/links/:id/decide',otherElder,{params:{id:invite.id},body:{decision:'confirm'}});
  assert.equal(request('GET','/family/links',isolated).linked[0].elderId,otherElder.elder_id);
  const query = {elderId:otherElder.elder_id};
  assert.equal(request('GET','/authorizations',isolated).items.length,0);
  assert.throws(() => request('GET','/care/today',isolated,{query}),{status:403});
  const consent = request('POST','/authorizations/request',isolated,{body:{...query,scopes:['HEALTH_VIEW']}});
  assert.throws(() => request('POST','/authorizations/requests/:id/decide',otherElder,{params:{id:consent.id},body:{decision:'oops'}}),{status:422});
  request('POST','/authorizations/requests/:id/decide',otherElder,{params:{id:consent.id},body:{decision:'approve'}});
  assert.equal(request('GET','/care/today',isolated,{query}).elder.id,otherElder.elder_id);
  assert.throws(() => request('GET','/care/today',isolated,{query:{elderId:elder.elder_id}}),{status:403});
  assert.equal(request('GET','/notifications/mine',isolated).items[0].ref,consent.id);
});
