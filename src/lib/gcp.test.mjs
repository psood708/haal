import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { fhirBundle, isCloudTask, isClinic, isKiosk, isMetaSignature, isTelegram } from './gcp.ts';

const req = (headers) => new Request('http://x/api/visits', { headers });

test('clinic routes need the exact passcode, and fail closed when none is configured', () => {
  delete process.env.CLINIC_PASSCODE;
  assert.equal(isClinic(req({ 'x-clinic-key': '' })), false);
  process.env.CLINIC_PASSCODE = 'secret-123';
  assert.equal(isClinic(req({})), false);
  assert.equal(isClinic(req({ 'x-clinic-key': 'secret-12' })), false);
  assert.equal(isClinic(req({ 'x-clinic-key': 'secret-123' })), true);
});

test('live sessions need the exact kiosk key, and fail closed when none is configured', () => {
  delete process.env.KIOSK_KEY;
  assert.equal(isKiosk(''), false);
  process.env.KIOSK_KEY = 'kiosk-abc';
  assert.equal(isKiosk(''), false);
  assert.equal(isKiosk('kiosk-ab'), false);
  assert.equal(isKiosk('kiosk-abc'), true);
});

test('WhatsApp webhook accepts only bodies signed with the app secret', () => {
  const body = '{"entry":[]}';
  delete process.env.WA_APP_SECRET;
  assert.equal(isMetaSignature(body, 'sha256=00'), false);
  process.env.WA_APP_SECRET = 'app-secret';
  const good = 'sha256=' + createHmac('sha256', 'app-secret').update(body).digest('hex');
  assert.equal(isMetaSignature(body, good), true);
  assert.equal(isMetaSignature(body + ' ', good), false);
  assert.equal(isMetaSignature(body, null), false);
  assert.equal(isMetaSignature(body, good.replace('sha256=', '')), false);
});

test('reminder endpoint rejects calls without a valid Cloud Tasks token', async () => {
  process.env.TASKS_SA = 'tasks@example.iam.gserviceaccount.com';
  assert.equal(await isCloudTask(req({})), false);
  assert.equal(await isCloudTask(req({ authorization: 'Bearer not-a-jwt' })), false);
});

test('FHIR bundle carries ABHA id, gaps as "Not mentioned", and escapes HTML', () => {
  const b = fhirBundle({
    id: 'v1', createdAt: 0, status: 'confirmed', danger: null, transcript: '', abhaId: '12345678901234', patientName: 'Test Patient',
    advice: 'Rest <2 days>',
    card: { mainComplaint: 'Fever', onset: null, severity: null, timeline: [], medicines: [{ name: 'Amlodipine', dose: null, frequency: null, originalWords: 'BP wali goli', certain: false }], allergies: null, questionsForDoctor: [] },
  });
  assert.equal(b.entry[0].resource.identifier[0].value, '12345678901234');
  const div = b.entry[2].resource.section[0].text.div;
  assert.match(div, /Onset: Not mentioned/);
  assert.match(div, /\? Amlodipine/);
  assert.match(div, /Rest &lt;2 days&gt;/);
});

test('Telegram webhook needs the exact secret token, and fails closed when none is configured', () => {
  const tg = (v) => new Request('http://x/api/telegram', { headers: v === undefined ? {} : { 'x-telegram-bot-api-secret-token': v } });
  delete process.env.TG_SECRET;
  assert.equal(isTelegram(tg('')), false);
  process.env.TG_SECRET = 'tg-secret';
  assert.equal(isTelegram(tg(undefined)), false);
  assert.equal(isTelegram(tg('tg-secre')), false);
  assert.equal(isTelegram(tg('tg-secret')), true);
});
