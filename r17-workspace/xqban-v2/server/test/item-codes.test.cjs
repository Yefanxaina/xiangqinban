'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');

process.env.XQB_DB = ':memory:';
const { initSchema, get, run } = require('../db');
const { seed } = require('../seed');
const { routes } = require('../api');

initSchema();
seed();

const elder = get('SELECT * FROM app_user WHERE id = ?', 'U1001');

function request(method, path, { body = {}, params = {}, query = {} } = {}) {
  const route = routes.find((candidate) => candidate.method === method && candidate.path === '/api/v1' + path);
  assert.ok(route?.roles.includes(elder.role), `${method} ${path}`);
  return route.handler({ actor: elder, body, params, query });
}

test('exposes only canonical catalog entries and resolves their equivalent aliases', () => {
  const pairs = [
    ['SS_PENSION_CERT', 'SOCIAL_CERT'],
    ['MI_REIMBURSE', 'MED_REIMB'],
    ['ELDER_ALLOWANCE', 'OLD_SUBSIDY'],
    ['IND_TECH_REQUEST', 'IND_TECH'],
  ];
  const directory = request('GET', '/catalog');
  assert.equal(directory.total, 7);
  for (const [alias, canonical] of pairs) {
    assert.ok(directory.items.find((item) => item.code === canonical)?.aliases.includes(alias));
    assert.deepEqual(
      request('GET', '/catalog/:code', { params: { code: alias } }),
      request('GET', '/catalog/:code', { params: { code: canonical } }),
    );
  }
  for (const code of ['AGRI_LAND_SUBSIDY', 'AGRI_MACHINE_SUBSIDY', 'CLINIC_APPOINT', 'MI_ENROLL', 'DEMO_CERT']) {
    assert.throws(() => request('GET', '/catalog/:code', { params: { code } }), { status: 404 });
  }
});

test('stores new submissions under the canonical code and validates the right form', () => {
  const application = { applicantName: '演示申请人', contactPhone: '13800000001', handlingMode: 'self' };
  const created = request('POST', '/orders', { body: { itemCode: 'SS_PENSION_CERT', application } });
  const { order } = request('GET', '/orders/:no', { params: { no: created.orderNo } });
  assert.equal(created.itemCode, 'SOCIAL_CERT');
  assert.equal(order.itemCode, 'SOCIAL_CERT');
  assert.equal(order.canonicalItemCode, 'SOCIAL_CERT');
  assert.equal(order.category, 'social');
  assert.deepEqual(order.application, application);
  assert.throws(
    () => request('POST', '/orders', { body: { itemCode: 'MI_REIMBURSE', application } }),
    { status: 422 },
  );

  const generic = request('POST', '/orders', { body: { itemCode: 'IND_TECH_REQUEST' } });
  assert.equal(generic.itemCode, 'IND_TECH');
  assert.equal(generic.category, 'general');
  assert.equal(
    request('GET', '/orders/:no', { params: { no: generic.orderNo } }).order.itemName,
    request('GET', '/catalog/:code', { params: { code: 'IND_TECH' } }).name,
  );
});

test('keeps old work order numbers and codes while resolving their catalog context', () => {
  const created = request('POST', '/orders', { body: { itemCode: 'MED_REIMB', itemName: '历史报销协助' } });
  const no = created.orderNo;
  run('UPDATE service_order SET item_code = ?, category = ? WHERE no = ?', 'MI_REIMBURSE', 'unclassified', no);

  const { order, item } = request('GET', '/orders/:no/progress', { params: { no } });
  assert.equal(order.no, no);
  assert.equal(order.itemCode, 'MI_REIMBURSE');
  assert.equal(order.itemName, '历史报销协助');
  assert.equal(order.canonicalItemCode, 'MED_REIMB');
  assert.equal(order.category, 'medical');
  assert.equal(item.code, 'MED_REIMB');
  assert.ok(request('GET', '/orders', { query: { category: 'medical' } }).items.some((entry) => entry.no === no));
  assert.ok(request('GET', '/orders/:no/checklist', { params: { no } }).required.length);
  assert.equal(get('SELECT item_code FROM service_order WHERE no = ?', no).item_code, 'MI_REIMBURSE');
});

test('an alias cannot bypass a disabled catalog item', () => {
  run('UPDATE service_item SET active = 0 WHERE code = ?', 'SOCIAL_CERT');
  try {
    assert.throws(() => request('GET', '/catalog/:code', { params: { code: 'SS_PENSION_CERT' } }), { status: 404 });
    assert.throws(() => request('POST', '/orders', { body: { itemCode: 'SS_PENSION_CERT' } }), { status: 404 });
    assert.throws(() => request('POST', '/orders', { body: { itemCode: 'SOCIAL_CERT' } }), { status: 404 });
  } finally {
    run('UPDATE service_item SET active = 1 WHERE code = ?', 'SOCIAL_CERT');
  }
});
