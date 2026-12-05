import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkDanger, ground, isLang, LANGS, matchesVisit } from './haal.ts';

test('danger phrases hit in Latin and Devanagari, any case/punctuation', () => {
  for (const s of [
    'Seene mein dard ho raha hai',
    'SEENE  MEIN   DARD!',
    'kal saans nahi aa rahi thi',
    'papa kal behosh ho gaye',
    'muh tedha ho gaya',
    'main marna chahta hoon',
    'मुझे सीने में दर्द है',
  ]) assert.ok(checkDanger(s), s);
});

test('grounding flags medicines the patient never said', () => {
  const card = {
    mainComplaint: 'Fever', onset: '5 days ago', severity: null, timeline: [], allergies: null,
    questionsForDoctor: ['a', 'b', 'c', 'd'],
    medicines: [
      { name: 'Paracetamol', dose: null, frequency: null, originalWords: 'Paracetamol li thi', certain: true },
      { name: 'Atorvastatin', dose: null, frequency: null, originalWords: 'Atorvastatin', certain: true },
    ],
  };
  const out = ground(card, 'Mujhe bukhar hai. paracetamol li thi.');
  assert.equal(out.medicines[0].certain, true);
  assert.equal(out.medicines[1].certain, false);
  assert.equal(out.questionsForDoctor.length, 3);
});

import { sanitizeReminders, unsupportedNumbers } from './haal.ts';

test('danger matches when a phrase is split across Live transcript chunks', () => {
  let transcript = '';
  const hits = [' Kal raat se seene', ' mein dard hai'].map((chunk) => checkDanger((transcript += chunk)));
  assert.equal(hits[0], null);
  assert.equal(hits[1], 'seene mein dard');
});

test('reminders: past, far-future and excess entries are dropped', () => {
  const now = Date.parse('2026-12-04T10:00:00+05:30');
  const r = (iso) => ({ atISO: iso, text: 'दवा' });
  const kept = sanitizeReminders([r('2026-12-04T09:00:00+05:30'), r('2026-12-04T20:00:00+05:30'), r('2027-03-01T08:00:00+05:30'), r('not a date')], now);
  assert.deepEqual(kept.map((k) => k.atISO), ['2026-12-04T20:00:00+05:30']);
  assert.equal(sanitizeReminders(Array.from({ length: 20 }, () => r('2026-12-05T08:00:00+05:30')), now).length, 10);
});

test('recap may not contain numbers the doctor never wrote, in any script or unit spelling', () => {
  const advice = 'Paracetamol 650 mg three times a day for 3 days';
  assert.deepEqual(unsupportedNumbers('पैरासिटामोल 650 एमजी दिन में तीन बार, 3 दिन', advice), []);
  assert.deepEqual(unsupportedNumbers('பாராசிட்டமால் 500 மி.கி', advice), ['500']);
  assert.deepEqual(unsupportedNumbers('প্যারাসিটামল ৬৫০ মিগ্রা', advice), []);
  assert.deepEqual(unsupportedNumbers('पैरासिटामोल ५०० एमजी', advice), ['500']);
  assert.deepEqual(unsupportedNumbers('ஒரு நாளைக்கு 2 முறை, 3 நாள்', 'Paracetamol 650 mg twice a day for three days'), []);
  assert.deepEqual(unsupportedNumbers('दिन में 3 बार', 'twice a day'), ['3']);
});

test('danger phrases hit in every supported language', () => {
  for (const s of [
    'I have been short of breath since morning',
    'काल रात्रीपासून छातीत दुखतंय',
    'আমার বুকে ব্যথা করছে',
    'எனக்கு நெஞ்சு வலி இருக்கு',
    'నాకు ఛాతీ నొప్పి గా ఉంది',
  ]) assert.ok(checkDanger(s), s);
  assert.equal(checkDanger('நேற்று முதல் காய்ச்சல்'), null); // plain fever is not a danger sign
});

test('language codes are validated', () => {
  assert.deepEqual(Object.keys(LANGS), ['hi', 'mr', 'bn', 'ta', 'te', 'en']);
  assert.ok(isLang('ta'));
  assert.ok(!isLang('xx'));
  assert.ok(!isLang('toString')); // prototype keys are not languages
});

test('clinic search matches token, name, complaint and medicine', () => {
  const v = { id: 'x9Qk7aB12', patientName: 'Sunita Devi', card: { mainComplaint: 'Fever for 3 days', medicines: [{ name: 'Paracetamol' }] } };
  for (const q of ['#ab12', 'ab12', 'sunita', 'fever', 'paracet']) assert.ok(matchesVisit(v, q), q);
  assert.ok(!matchesVisit(v, 'cough'));
  assert.ok(matchesVisit({ id: 'abcd' }, 'abcd')); // listening visit: no name or card yet
});

test('reminder times without an offset are read as India time', () => {
  const now = Date.parse('2026-12-06T12:00:00+05:30');
  const [r] = sanitizeReminders([{ atISO: '2026-12-07T08:00:00', text: 'x' }], now);
  assert.equal(Date.parse(r.atISO), Date.parse('2026-12-07T08:00:00+05:30'));
  assert.equal(sanitizeReminders([{ atISO: '2026-12-07T02:30:00Z', text: 'x' }], now)[0].atISO, '2026-12-07T02:30:00Z'); // offset kept as given
});
