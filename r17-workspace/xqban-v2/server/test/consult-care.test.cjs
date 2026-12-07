'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
process.env.XQB_DB = ':memory:';
process.env.XQB_DEMO_LOGIN = '1';
const { initSchema, get, run } = require('../db');
const { seed } = require('../seed');
const { routes } = require('../api');

initSchema();
seed();
const user = id => get('SELECT * FROM app_user WHERE id=?', id);
const elder = user('U1001');
const family = user('U1004');
const doctor = user('U1005');
const village = user('U1003');
const nurse = user('U1011');
const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format();
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jFXkAAAAASUVORK5CYII=';

function request(method, endpoint, actor, { params = {}, body = {}, query = {} } = {}) {
  const handler = routes.find(row => row.method === method && row.path === '/api/v1' + endpoint);
  assert.ok(handler?.roles.includes(actor.role), method + ' ' + endpoint);
  return handler.handler({ actor, params, body, query });
}

test('visit feedback and prescription reminders go to the assigned nurse and authorized household', () => {
  request('POST', '/authorizations', elder, { body: {
    elderId: elder.elder_id, userId: family.id, scopes: ['ORDER_VIEW', 'CONSULT_ASSIST', 'HEALTH_VIEW'], days: 3,
  } });
  const slots = request('GET', '/consult/slots', family, { query: { doctorId: doctor.id, date } });
  const topic = request('GET', '/consult/topics', family).items[0];
  const payload = { elderId: elder.elder_id, slotId: slots.items[0].id, symptom: '联调咨询内容', topic };
  assert.throws(() => request('POST', '/consult/appointments', family, { body: {
    ...payload, photo: { mime: 'image/jpeg', dataBase64: png },
  } }), /JPG 或 PNG/);
  const { appointmentNo: no } = request('POST', '/consult/appointments', family, { body: {
    ...payload, photo: { mime: 'image/png', dataBase64: png },
  } });
  request('POST', '/consult/appointments/:no/confirm', village, { params: { no } });
  const note = '联调接诊记录';
  const prescription = { note, prescriptionRef: 'TEST-RX', instructions: '虚构测试文本', nurseId: nurse.id };
  assert.throws(() => request('POST', '/consult/appointments/:no/complete', doctor, { params: { no }, body: prescription }), /截止日期/);
  request('POST', '/consult/appointments/:no/complete', doctor, { params: { no }, body: { ...prescription, prescriptionUntil: date } });
  const input = { params: { no }, body: { time: '08:30' } };
  assert.throws(() => request('POST', '/medication-reminders/:no', nurse, { ...input, params: { no: 'CA-NOT-ASSIGNED' } }), /未交给/);
  request('POST', '/medication-reminders/:no', nurse, input);
  request('POST', '/medication-reminders/:no', nurse, { params: { no }, body: { reminded: true } });
  const context = { query: { elderId: elder.elder_id } };
  assert.equal(request('GET', '/medication-reminders', family, context).items[0].reminded_day, date);
  assert.equal(request('GET', '/medication-reminders', elder).items[0].reminder_time, '08:30');
  assert.equal(request('GET', '/consult/appointments/:no', family, { params: { no } }).followup.note, note);
  assert.equal(request('GET', '/consult/appointments/:no', village, { params: { no } }).followup, null);
  const view = { params: { no } };
  assert.equal(request('GET', '/consult/appointments/:no', doctor, view).photo, 'data:image/png;base64,' + png);
  assert.equal(request('GET', '/consult/appointments/:no', family, view).photo, 'data:image/png;base64,' + png);
  assert.equal(request('GET', '/consult/appointments/:no', village, view).photo, null);
  assert.throws(() => request('GET', '/consult/appointments/:no', user('U1006'), view), /无权/);
});

test('elder photos are read by authorized family only', () => {
  const context = { query: { elderId: elder.elder_id } };
  request('POST', '/elder-avatar', elder, { body: { mime: 'image/png', dataBase64: png } });
  assert.throws(() => request('GET', '/elder-avatar', family, context), { status: 403 });
  const { id } = request('POST', '/authorizations', elder, { body: {
    elderId: elder.elder_id, userId: family.id, scopes: ['ELDER_PROFILE'], days: 3,
  } });
  assert.equal(request('GET', '/elder-avatar', family, context).avatar, 'data:image/png;base64,' + png);
  request('DELETE', '/authorizations/:id', elder, { params: { id } });
  assert.throws(() => request('GET', '/elder-avatar', family, context), { status: 403 });
});

test('personal schedules use the logged-in worker and role', () => {
  const start = Date.parse(date + 'T09:00:00+08:00');
  run('INSERT INTO staff_duty_schedule VALUES(?,?,?,?,?,?,?)', 'duty-nursing-test', nurse.id, 'nurse', date, 'day', start, start + 3600_000);
  const duty = request('GET', '/staff/schedule', nurse).items;
  assert.deepEqual(duty.map(row => row.startAt), [start]);
  assert.ok(!request('GET', '/staff/schedule', doctor).items.some(row => row.startAt === start));
  assert.ok(!request('GET', '/staff/schedule', village).items.some(row => row.startAt === start));
});
