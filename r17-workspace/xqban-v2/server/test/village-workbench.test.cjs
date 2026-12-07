'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
process.env.XQB_DB = ':memory:';
process.env.XQB_DEMO_LOGIN = '1';
const { initSchema, get } = require('../db');
const { seed } = require('../seed');
const { routes } = require('../api');
initSchema();
seed();
const user = id => get('SELECT * FROM app_user WHERE id=?', id);
const elder = user('U1001');
const village = user('U1003');
const outsider = { ...village, village: '其他村' };
const doctor = user('U1005');

function request(method, path, actor = village, opts = {}) {
  const route = routes.find(row => row.method === method && row.path === '/api/v1' + path);
  assert.ok(route?.roles?.includes(actor.role));
  return route.handler({ actor, params: {}, query: {}, body: {}, ...opts });
}

test('village orders keep real counts, filter by number and reject repeated pension submissions across keys', () => {
  const body = { itemCode: 'SOCIAL_CERT', line: 'social', source: 'system',
    application: { applicantName: '合成测试', contactPhone: '13800000001', handlingMode: 'self' } };
  const one = request('POST', '/orders', elder, { body, idempotencyKey: 'first' });
  const retry = request('POST', '/orders', elder, { body, idempotencyKey: 'new-browser-key' });
  assert.equal(retry.orderNo, one.orderNo);
  assert.equal(retry.duplicate, true);
  const different = request('POST', '/orders', elder, {
    body: { ...body, application: { ...body.application, handlingMode: 'assisted' } },
  });
  assert.notEqual(different.orderNo, one.orderNo);
  const search = request('GET', '/village/orders', village, { query: { q: one.orderNo, scope: 'all' } });
  assert.equal(search.total, 1);
  assert.equal(search.items[0].no, one.orderNo);
  assert.ok(!Object.hasOwn(search.items[0], 'application'));
  const pending = request('GET', '/village/orders', village, { query: { state: 'pending_accept' } });
  assert.equal(pending.stats.pending, pending.total);
  assert.equal(request('GET', '/village/orders', outsider, { query: { q: one.orderNo } }).total, 0);
  assert.equal(request('GET', '/village/residents/:id', village, { params: { id: elder.elder_id } }).resident.id, elder.elder_id);
  assert.throws(() => request('GET', '/village/residents/:id', outsider, { params: { id: elder.elder_id } }), { status: 404 });
});

test('emergency response is scoped, can coordinate with assigned nursing and has an auditable closing note', () => {
  const { eventId: id } = request('POST', '/emergencies', elder, { body: { level: 'urgent' } });
  const params = { id };
  const nurse = user('U1011');
  assert.equal(request('GET', '/village/emergencies').items[0].id, id);
  assert.ok(!request('GET', '/village/emergencies', outsider).items.length);
  assert.throws(() => request('POST', '/emergencies/:id/ack', outsider, { params }), { status: 403 });
  assert.throws(() => request('GET', '/emergencies/:id', nurse, { params }), { status: 403 });
  request('POST', '/emergencies/:id/ack', village, { params });
  assert.throws(() => request('POST', '/emergencies/:id/ack', village, { params }), { status: 409 });
  assert.equal(request('GET', '/emergencies/:id', elder, { params }).event.responseState, 'handling');
  request('POST', '/emergencies/:id/coordinate', village, { params, body: { recipientId: nurse.id, note: '合成测试协调记录' } });
  assert.equal(request('GET', '/notifications/mine', nurse).items[0].ref, id);
  assert.equal(request('GET', '/emergencies/:id', nurse, { params }).timeline.length, 2);
  assert.equal(request('GET', '/emergencies/:id', elder, { params }).timeline.length, 0);
  request('POST', '/emergencies/:id/follow-up', village, { params, body: { note: '合成测试回访' } });
  assert.equal(request('GET', '/emergencies/:id', village, { params }).timeline[2].note, '合成测试回访');
  assert.throws(() => request('POST', '/emergencies/:id/follow-up', village, { params, body: { note: '重复结案' } }), { status: 409 });
});

test('village rescheduling moves capacity and the doctor and elder read the same new slot', () => {
  const date = new Date(Date.now() + 32 * 3600_000).toISOString().slice(0, 10);
  const [old, next] = request('GET', '/consult/slots', elder, { query: { doctorId: doctor.id, date } }).items;
  const { appointmentNo: no } = request('POST', '/consult/appointments', elder,
    { body: { slotId: old.id, symptom: '合成测试咨询' } });
  const params = { no };
  const body = { slotId: next.id, note: '合成测试改约' };
  assert.throws(() => request('POST', '/consult/appointments/:no/reschedule', outsider, { params, body }), { status: 403 });
  assert.equal(request('POST', '/consult/appointments/:no/reschedule', village, { params, body }).slotId, next.id);
  const read = actor => request('GET', '/consult/appointments/:no', actor, { params });
  assert.equal(read(elder).slotId, next.id);
  assert.equal(read(doctor).slotId, next.id);
  assert.equal(read(village).symptom, null);
  assert.equal(get('SELECT booked_count AS n FROM consult_slot WHERE id=?', old.id).n, old.booked);
  assert.equal(get('SELECT booked_count AS n FROM consult_slot WHERE id=?', next.id).n, next.booked + 1);
});
