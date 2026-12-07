'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');

process.env.XQB_DB = ':memory:';
process.env.XQB_DEMO_LOGIN = '1';
const { get, initSchema, run } = require('../db');
const { seed } = require('../seed');
const { routes } = require('../api');

initSchema();
seed();

const user = (id) => get('SELECT * FROM app_user WHERE id=?', id);
const elder = user('U1001');
const family = user('U1004');
const village = user('U1003');
const otherVillage = user('U2001');
const town = user('U1012');

function request(method, path, actor, { body = {}, params = {}, query = {} } = {}) {
  const route = routes.find((candidate) => candidate.method === method && candidate.path === '/api/v1' + path);
  assert.ok(route?.roles.includes(actor.role), method + ' ' + path);
  return route.handler({ actor, body, query, params });
}

function createOrder(actor, body) {
  return request('POST', '/orders', actor, { body }).orderNo;
}

test('household grant controls submissions, exact-item views, uploads and revocation', () => {
  const pension = createOrder(elder, { itemCode: 'SOCIAL_CERT' });
  const medical = createOrder(elder, { itemCode: 'MED_REIMB' });
  const body = {
    elderId: elder.elder_id,
    userId: family.id,
    scopes: ['ORDER_VIEW', 'ORDER_CREATE', 'MEDICAL_ASSIST', 'ORDER_MATERIAL', 'ITEM:MI_REIMBURSE'],
    days: 7,
  };
  assert.throws(() => request('POST', '/authorizations', { ...elder, elder_id: 'SQ1002' }, { body }), { status: 403 });
  assert.throws(() => request('POST', '/authorizations', otherVillage, { body }), { status: 403 });
  assert.throws(() => request('POST', '/authorizations', village, { body }), { status: 403 });
  assert.throws(() => request('POST', '/authorizations', elder, { body: { ...body, userId: village.id } }), { status: 403 });
  assert.throws(() => request('POST', '/authorizations', elder, { body: { ...body, days: 366 } }), { status: 422 });

  const grant = request('POST', '/authorizations', elder, { body });
  assert.ok(grant.scopes.includes('ITEM:MED_REIMB'));
  const visible = request('GET', '/authorizations', family).items;
  assert.equal(visible.length, 1);
  assert.equal(visible[0].elderName, get('SELECT name FROM elder WHERE id=?', elder.elder_id).name);
  assert.ok(visible[0].validTo > Date.now());
  const orders = request('GET', '/orders', family).items;
  assert.ok(orders.some((order) => order.no === medical));
  assert.ok(!orders.some((order) => order.no === pension));
  assert.throws(() => request('GET', '/orders/:no', family, { params: { no: pension } }), { status: 403 });
  assert.throws(() => createOrder(family, { elderId: elder.elder_id, itemCode: 'MED_ENROLL' }), { status: 403 });
  assert.ok(createOrder(family, { elderId: elder.elder_id, itemCode: 'MI_REIMBURSE' }));
  assert.ok(request('POST', '/evidence', family, {
    body: { orderNo: medical, type: 'material', fileRef: 'demo-in-memory-document' },
  }).evidenceId);
  assert.throws(() => request('DELETE', '/authorizations/:id', otherVillage, { params: { id: grant.id } }), { status: 403 });
  request('DELETE', '/authorizations/:id', elder, { params: { id: grant.id } });
  assert.equal(request('GET', '/authorizations', family).items.length, 0);
  assert.equal(request('GET', '/orders', family).items.length, 0);
  assert.throws(() => createOrder(family, { elderId: elder.elder_id, itemCode: 'MED_REIMB' }), { status: 403 });
});

test('family status-only permission omits private data and honors time bounds', () => {
  const body = { elderId: elder.elder_id, userId: family.id, scopes: ['ORDER_VIEW'], days: 7 };
  const grant = request('POST', '/authorizations', elder, { body });
  const no = createOrder(elder, { itemCode: 'MED_REIMB' });
  const filter = { params: { no } };
  assert.equal(request('GET', '/orders/:no', family, filter).order.no, no);
  assert.throws(() => request('GET', '/orders/:no/receipts', family, filter), { status: 403 });
  assert.throws(() => request('POST', '/evidence', family, {
    body: { orderNo: no, type: 'material', fileRef: 'demo-in-memory-document' },
  }), { status: 403 });
  run('UPDATE family_authorization SET valid_from=? WHERE id=?', Date.now() + 10000, grant.id);
  assert.equal(request('GET', '/orders', family).items.length, 0);
  run('UPDATE family_authorization SET valid_from=?, valid_to=? WHERE id=?', Date.now() - 20000, Date.now() - 10000, grant.id);
  assert.throws(() => request('GET', '/orders/:no', family, filter), { status: 403 });
});

test('nurse has a separate account and institution views are bounded before handoff', () => {
  const nurse = user('U1011');
  assert.equal(nurse.role, 'nurse');
  assert.notEqual(nurse.phone, user('U1005').phone);
  assert.equal(town.role, 'town');
  const no = createOrder(elder, { itemCode: 'MED_REIMB' });
  const filter = { params: { no } };
  assert.equal(request('GET', '/orders/:no', village, filter).order.no, no);
  for (const actor of [otherVillage, town, nurse, user('U1002')]) {
    assert.ok(!request('GET', '/orders', actor).items.some((order) => order.no === no));
    assert.throws(() => request('GET', '/orders/:no', actor, filter), { status: 403 });
  }
  assert.equal(request('GET', '/insurance/households', otherVillage).items.length, 0);
  const household = { params: { id: 'H1' } };
  assert.equal(request('GET', '/insurance/households/:id/summary', town, household).household.id, 'H1');
  assert.throws(() => request('GET', '/insurance/households/:id/summary', { ...town, org: '未授权机构' }, household), { status: 403 });
});

test('appointments separate doctor access and family status from clinical details', () => {
  const doctor = user('U1005');
  const today = new Date().toISOString().slice(0, 10);
  const { items: [slot] } = request('GET', '/consult/slots', elder, { query: { doctorId: doctor.id, date: today } });
  const body = { elderId: elder.elder_id, slotId: slot.id, symptom: '演示预约内容' };
  const grant = (scopes) => request('POST', '/authorizations', elder, {
    body: { elderId: elder.elder_id, userId: family.id, scopes, days: 7 },
  });
  grant(['ORDER_VIEW', 'ITEM:TEL_CONSULT']);
  assert.throws(() => request('POST', '/consult/appointments', family, { body }), { status: 403 });
  grant(['ORDER_VIEW', 'CONSULT_ASSIST', 'ITEM:TEL_CONSULT']);
  const { appointmentNo } = request('POST', '/consult/appointments', family, { body });
  const params = { no: appointmentNo };
  assert.equal(request('GET', '/consult/appointments/:no', family, { params }).symptom, null);
  assert.equal(request('GET', '/consult/appointments/:no', doctor, { params }).symptom, body.symptom);
  assert.throws(() => request('GET', '/consult/appointments/:no', otherVillage, { params }), { status: 403 });
  grant(['ORDER_VIEW', 'HEALTH_VIEW', 'CONSULT_ASSIST', 'ITEM:TEL_CONSULT']);
  assert.equal(request('GET', '/consult/appointments/:no', family, { params }).symptom, body.symptom);
  assert.equal(request('POST', '/consult/appointments/:no/confirm', doctor, { params }).status, 'confirmed');
  assert.equal(request('POST', '/consult/appointments/:no/cancel', family, { params }).status, 'cancelled');
  assert.equal(routes.find((route) => route.path === '/api/v1/consult/appointments/:no/complete').roles.includes('nurse'), false);
});
