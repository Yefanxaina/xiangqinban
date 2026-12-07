'use strict';

const assert = require('node:assert/strict');
const { test, after } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xqb-handoff-'));
process.env.XQB_DB = ':memory:';
process.env.XQB_UPLOAD_DIR = uploadDir;
const { db, initSchema, get, run } = require('../db');
const { seed } = require('../seed');
const { routes } = require('../api');

initSchema();
seed();
initSchema();
after(() => {
  db.close();
  for (const name of fs.readdirSync(uploadDir)) fs.unlinkSync(path.join(uploadDir, name));
  fs.rmdirSync(uploadDir);
});

const user = (id) => get('SELECT * FROM app_user WHERE id=?', id);
const elder = user('U1001');
const family = user('U1004');
const village = user('U1003');
const town = user('U1012');
assert.ok(town, 'a separate town account is provisioned for the sample');
run(`INSERT INTO app_user(id, phone, name, role, org, village, status, created_at)
  VALUES('other-town','13800009003','外辖区经办人','town','外辖区服务中心','柳林村','active',?)`, Date.now());
run("INSERT INTO town_village_scope(org,village) VALUES('外辖区服务中心','柳林村')");
const unauthorizedTown = user('other-town');

function request(method, relativePath, actor, params = {}, body = {}, query = {}) {
  const route = routes.find((candidate) => candidate.method === method && candidate.path === '/api/v1' + relativePath);
  assert.ok(route, `${method} ${relativePath}`);
  assert.ok(route.roles.includes(actor.role), `role ${actor.role} exposed for ${relativePath}`);
  return route.handler({ actor, body, params, query });
}

const application = {
  applicantName: '样板申请人', contactPhone: '13800000001', visitPlace: '样板医疗机构',
  visitDate: '2024-02-29', expense: 200.25,
};
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jFXkAAAAASUVORK5CYII=';
const upload = (actor, no, body) => request('POST', '/evidence/upload', actor, {},
  { orderNo: no, mime: 'image/png', dataBase64: png, ...body });
const detail = (actor, no) => request('GET', '/orders/:no/progress', actor, { no });
const checklist = (actor, no) => request('GET', '/orders/:no/checklist', actor, { no });

function createOrder(actor = elder) {
  const result = request('POST', '/orders', actor, {}, {
    itemCode: 'MED_REIMB', elderId: elder.elder_id, application,
  });
  const { orderNo } = result;
  request('POST', '/orders/:no/accept', village, { no: orderNo });
  return orderNo;
}

test('keeps MED_REIMB, material requests, town signature and result on the same order', () => {
  const auth = get('SELECT id FROM family_authorization WHERE user_id=? AND elder_id=?', family.id, elder.elder_id);
  for (const scope of ['ORDER_CREATE', 'ORDER_VIEW', 'MEDICAL_ASSIST', 'ORDER_MATERIAL']) {
    run('INSERT OR IGNORE INTO family_authorization_scope(auth_id,scope_code) VALUES(?,?)', auth.id, scope);
  }
  const no = createOrder(family);
  const original = detail(elder, no);
  assert.equal(original.order.applicantId, family.id);
  assert.equal(original.assignment.assignee.id, village.id);

  const oldProof = upload(elder, no, { material: '医疗票据' });
  request('POST', '/evidence/:id/verify', village, { id: oldProof.evidenceId });
  const { items } = request('POST', '/orders/:no/need-materials', village, { no }, {
    missing: ['医疗票据', '费用清单'], note: '核对报销所需材料',
  });
  assert.equal(detail(elder, no).nextAction.key, 'supplement_materials');
  assert.deepEqual(checklist(family, no).missing, ['医疗票据', '费用清单']);
  assert.throws(() => request('POST', '/orders/:no/materials-complete', village, { no }), { status: 409 });

  const unrelatedOrder = createOrder();
  assert.throws(() => upload(elder, unrelatedOrder, { requestItemId: items[0].id }), { status: 409 });
  const newProof = upload(family, no, { requestItemId: items[0].id });
  assert.notEqual(newProof.evidenceId, oldProof.evidenceId);
  assert.equal(upload(family, no, { requestItemId: items[0].id }).evidenceId, newProof.evidenceId);
  assert.equal(checklist(elder, no).items[0].status, 'pending');
  request('POST', '/evidence/:id/verify', village, { id: newProof.evidenceId });
  assert.throws(() => request('POST', '/orders/:no/materials-complete', village, { no }), { status: 409 });
  const expenseProof = upload(elder, no, { requestItemId: items[1].id });
  request('POST', '/evidence/:id/verify', village, { id: expenseProof.evidenceId });
  request('POST', '/orders/:no/materials-complete', village, { no });
  assert.equal(checklist(elder, no).requests.every((item) => item.resolvedAt), true);
  assert.equal(detail(elder, no).order.platformState, 'processing');

  assert.deepEqual(request('GET', '/orders/:no/handoff-targets', village, { no }).items, [{ org: town.org }]);
  assert.throws(() => request('POST', '/orders/:no/handoffs', village, { no }, {
    toOrg: unauthorizedTown.org, note: '应拒绝跨辖区转交',
  }), { status: 403 });
  const task = request('POST', '/orders/:no/handoffs', village, { no }, { toOrg: town.org, note: '请签收预审后材料' });
  assert.equal(task.status, 'pending');
  assert.equal(detail(elder, no).order.platformState, 'processing');
  assert.equal(detail(elder, no).assignment.assignee.id, village.id);
  assert.equal(detail(elder, no).nextAction.key, 'sign_handoff');
  assert.deepEqual(request('GET', '/handoffs', unauthorizedTown).items, []);
  assert.equal(request('GET', '/handoffs', town).items.find((record) => record.id === task.id).itemName, original.order.itemName);
  assert.throws(() => detail(town, no), { status: 403 });
  assert.throws(() => request('POST', '/orders/:no/submit-external', village, { no }), { status: 409 });
  assert.throws(() => request('POST', '/orders/:no/handoffs/:id/accept', unauthorizedTown, { no, id: task.id }), { status: 403 });
  assert.equal(request('POST', '/orders/:no/handoffs/:id/accept', town, { no, id: task.id }).status, 'accepted');
  assert.throws(() => request('POST', '/orders/:no/handoffs/:id/accept', town, { no, id: task.id }), { status: 409 });
  assert.equal(detail(town, no).assignment.assignee.id, town.id);
  assert.throws(() => request('POST', '/orders/:no/need-materials', village, { no }, { missing: ['其他'] }), { status: 403 });

  assert.throws(() => request('POST', '/orders/:no/receipts', town, { no }, {
    source: '样板医保机构', bizNo: 'ERR-001', result: 'success', evidenceId: newProof.evidenceId,
  }), { status: 422 });
  const file = upload(town, no, { material: '报销结果回执', type: 'receipt' });
  const { receiptId } = request('POST', '/orders/:no/receipts', town, { no }, {
    source: '样板医保机构', bizNo: 'TEST-001', result: 'success', evidenceId: file.evidenceId,
  });
  assert.equal(detail(elder, no).order.officialReceipt, null);
  const result = { resultSource: 'official', businessConclusion: 'success', evidenceId: file.evidenceId };
  assert.throws(() => request('POST', '/orders/:no/complete', town, { no }, result), { status: 403 });
  request('POST', '/receipts/:id/verify', town, { id: receiptId }, { note: '测试环境核对回执' });
  assert.equal(detail(elder, no).order.officialReceipt.id, receiptId);
  assert.equal(request('POST', '/orders/:no/complete', town, { no }, result).platformState, 'done');
  assert.equal(detail(elder, no).confirmation, null);
  assert.throws(() => request('POST', '/orders/:no/confirm-result', family, { no }), { status: 403 });
  const confirmation = request('POST', '/orders/:no/confirm-result', elder, { no }).confirmation;
  assert.equal(confirmation.actorId, elder.id);
  assert.deepEqual(request('POST', '/orders/:no/confirm-result', elder, { no }).confirmation, confirmation);
});

test('returns a pending handoff with reason, leaves village ownership and allows a new task', () => {
  const no = createOrder();
  const task = request('POST', '/orders/:no/handoffs', village, { no }, { toOrg: town.org, note: '预审完成' });
  assert.throws(() => request('POST', '/orders/:no/handoffs/:id/return', town, { no, id: task.id }), { status: 422 });
  const returned = request('POST', '/orders/:no/handoffs/:id/return', town, { no, id: task.id }, { reason: '请检查申报概要' });
  assert.equal(returned.status, 'returned');
  assert.equal(returned.reason, '请检查申报概要');
  assert.equal(detail(elder, no).assignment.assignee.id, village.id);
  assert.throws(() => detail(town, no), { status: 403 });
  const redo = request('POST', '/orders/:no/handoffs', village, { no }, { toOrg: town.org, note: '概要已核对' });
  assert.notEqual(redo.id, task.id);
  assert.equal(request('GET', '/handoffs', village).items.filter((record) => record.orderNo === no).length, 2);
});
