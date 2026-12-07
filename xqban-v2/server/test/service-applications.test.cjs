'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');

process.env.XQB_DB = ':memory:';
const { db, initSchema, get, run } = require('../db');
const { seed } = require('../seed');
const { routes } = require('../api');

initSchema();
seed();

const elder = get('SELECT * FROM app_user WHERE id = ?', 'U1001');
const family = get('SELECT * FROM app_user WHERE id = ?', 'U1004');
const village = get('SELECT * FROM app_user WHERE id = ?', 'U1003');

function request(method, path, { actor = elder, body = {}, params = {}, query = {} } = {}) {
  const route = routes.find((candidate) => candidate.method === method && candidate.path === '/api/v1' + path);
  assert.ok(route, `${method} ${path}`);
  assert.ok(route.roles.includes(actor.role));
  return route.handler({ actor, body, params, query });
}

const contact = { applicantName: '演示申请人', contactPhone: '13800000001' };
const applications = [
  ['SOCIAL_CERT', 'social', { ...contact, handlingMode: 'assisted' }],
  ['MED_REIMB', 'medical', { ...contact, visitPlace: '演示医疗机构', visitDate: '2024-02-29', expense: 200.25 }],
  ['AGRI_SUBSIDY', 'life', { ...contact, subsidyType: 'machinery', village: '演示村', question: '请问今年去哪里咨询？' }],
];

test('upgrades an existing order table without losing older records', () => {
  const oldOrder = request('POST', '/orders', {
    body: { itemCode: 'SOCIAL_CERT', itemName: '旧登记', line: 'social' },
  });
  db.exec('ALTER TABLE service_order DROP COLUMN application_data');
  initSchema();
  initSchema();
  const { order } = request('GET', '/orders/:no', { params: { no: oldOrder.orderNo } });
  assert.equal(order.itemName, '旧登记');
  assert.equal(order.application, null);
  const checklist = request('GET', '/orders/:no/checklist', { params: { no: oldOrder.orderNo } });
  assert.deepEqual(checklist.required, ['身份证', '社保卡']);
});

test('persists the three applications under their catalog items and exposes real order stages', () => {
  const steps = new Set();
  for (const [code, line, application] of applications) {
    const item = request('GET', '/catalog/:code', { params: { code } });
    assert.equal(item.code, code);
    assert.ok(item.policy.url.startsWith('https://'));
    assert.ok(item.workflow.some((step) => step.key === 'processing'));
    const created = request('POST', '/orders', {
      body: { itemCode: code, itemName: '不应采用客户端名称', line: 'social', source: 'village', application },
    });
    const params = { no: created.orderNo };
    let { order, timeline } = request('GET', '/orders/:no', { params });
    assert.equal(order.itemCode, code);
    assert.equal(order.itemName, item.name);
    assert.equal(order.line, line);
    assert.equal(order.source, 'system');
    assert.deepEqual(order.application, application);
    assert.deepEqual(order.policy, item.policy);
    assert.equal(order.applicantId, elder.id);
    assert.equal(order.currentStep, '等待村委受理');
    assert.equal(order.officialReceipt, null);
    assert.equal(timeline[0].to, 'pending_accept');

    const checklist = request('GET', '/orders/:no/checklist', { params });
    assert.deepEqual(checklist.required, []);
    assert.deepEqual(checklist.suggested, item.materials);
    request('POST', '/orders/:no/accept', { actor: village, params });
    ({ order, timeline } = request('GET', '/orders/:no/progress', { params }));
    assert.equal(order.platformState, 'processing');
    assert.equal(order.assignmentState, 'assigned');
    assert.equal(order.assignee, village.name);
    assert.equal(order.currentStep, item.workflow.find((step) => step.key === 'processing').label);
    assert.equal(order.officialReceipt, null);
    assert.equal(timeline.at(-1).to, 'processing');
    steps.add(order.currentStep);
  }
  assert.equal(steps.size, applications.length);
  const orders = request('GET', '/orders').items;
  assert.ok(orders.some((order) => order.itemCode === 'MED_REIMB'));
  assert.ok(orders.every((order) => !Object.hasOwn(order, 'application')));
});

test('rejects invalid dates, amounts, and unauthorized structured submissions', () => {
  const [, , reimbursement] = applications[1];
  const count = get('SELECT COUNT(*) AS count FROM service_order').count;
  for (const application of [{ ...reimbursement, visitDate: '2025-02-29' }, { ...reimbursement, expense: 7.001 }]) {
    assert.throws(() => request('POST', '/orders', {
      body: { itemCode: 'MED_REIMB', application },
    }), { status: 422 });
  }
  run("INSERT INTO family_authorization_scope (auth_id, scope_code) VALUES ('AUTH1', 'ORDER_VIEW')");
  assert.throws(() => request('POST', '/orders', {
    actor: family, body: { elderId: elder.elder_id, itemCode: 'MED_REIMB', application: reimbursement },
  }), { status: 403 });
  const no = get("SELECT no FROM service_order WHERE item_code = 'MED_REIMB' AND application_data IS NOT NULL").no;
  assert.equal(request('GET', '/orders/:no', { actor: family, params: { no } }).order.application, null);
  assert.equal(get('SELECT COUNT(*) AS count FROM service_order').count, count);
});
