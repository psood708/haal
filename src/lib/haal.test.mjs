import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkDanger, parseYesNo, isEndOfStory, isOnlyEnding, ground, confirmMedicines, decideAnswer } from './haal.ts';

test('short real stories are not treated as silence', () => {
  assert.ok(isOnlyEnding(''));
  assert.ok(isOnlyEnding('Bas.'));
  assert.ok(isOnlyEnding('bas itna hi'));
  assert.ok(!isOnlyEnding('sar dard, bas'));
});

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

test('normal stories do not hit danger', () => {
  for (const s of [
    'Mujhe chaar din se bukhar hai, nahi, paanch din. Paracetamol li thi.',
    'Do din se pet mein jalan, khaane ke baad.',
  ]) assert.equal(checkDanger(s), null, s);
});

test('yes/no parsing', () => {
  assert.equal(parseYesNo('Haan.'), 'yes');
  assert.equal(parseYesNo('ji haan, sahi hai'), 'yes');
  assert.equal(parseYesNo('theek hai na'), 'yes');
  assert.equal(parseYesNo('हाँ'), 'yes');
  assert.equal(parseYesNo('Nahi, sahi nahi'), 'no');
  assert.equal(parseYesNo('nahi, chaar din'), 'no');
  assert.equal(parseYesNo('pata nahi shayad'), 'unclear');
  assert.equal(parseYesNo('hmm'), 'unclear');
});

test('end of story', () => {
  assert.ok(isEndOfStory('...Paracetamol li thi. Bas.'));
  assert.ok(isEndOfStory('bas itna hi'));
  assert.ok(isEndOfStory('हो गया।'));
  assert.ok(!isEndOfStory('bas stop pe gir gaye the'));
});

test('grounding flags medicines the patient never said', () => {
  const card = {
    mainComplaint: 'Fever', onset: '5 days ago', severity: null, timeline: [], allergies: null,
    questionsForDoctor: ['a', 'b', 'c', 'd'], readback: 'सही है?',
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

test('"haan" confirms said medicines but never a made-up one', () => {
  const transcript = 'BP ki goli, safed wali, Amlo kuch. Bas.';
  const card = {
    mainComplaint: null, onset: null, severity: null, timeline: [], allergies: null, questionsForDoctor: [], readback: '',
    medicines: [
      { name: 'Amlodipine', dose: null, frequency: null, originalWords: 'Amlo kuch', certain: false },
      { name: 'Atorvastatin', dose: null, frequency: null, originalWords: 'Atorvastatin', certain: false },
    ],
  };
  const out = confirmMedicines(card, transcript);
  assert.equal(out.medicines[0].certain, true);
  assert.equal(out.medicines[1].certain, false);
});

test('answer decisions', () => {
  assert.equal(decideAnswer('Haan.', 'readback', false), 'confirm');
  assert.equal(decideAnswer('nahi', 'readback', false), 'askWhatWrong');
  assert.equal(decideAnswer('nahi, chaar din', 'readback', false), 'correct');
  assert.equal(decideAnswer('hmm', 'readback', false), 'askAgain');
  assert.equal(decideAnswer('hmm', 'readback', true), 'finish');
  assert.equal(decideAnswer('do din se', 'correction', false), 'correct');
});

import { sanitizeReminders, unsupportedDoses } from './haal.ts';

test('danger matches when a phrase is split across Live transcript chunks', () => {
  let transcript = '';
  const hits = [' Kal raat se seene', ' mein dard hai'].map((chunk) => checkDanger((transcript += chunk)));
  assert.equal(hits[0], null);
  assert.equal(hits[1], 'seene mein dard');
});

test('reminders: past, far-future and excess entries are dropped', () => {
  const now = Date.parse('2026-12-04T10:00:00+05:30');
  const r = (iso) => ({ atISO: iso, textHindi: 'दवा' });
  const kept = sanitizeReminders([r('2026-12-04T09:00:00+05:30'), r('2026-12-04T20:00:00+05:30'), r('2027-03-01T08:00:00+05:30'), r('not a date')], now);
  assert.deepEqual(kept.map((k) => k.atISO), ['2026-12-04T20:00:00+05:30']);
  assert.equal(sanitizeReminders(Array.from({ length: 20 }, () => r('2026-12-05T08:00:00+05:30')), now).length, 10);
});

test('recap may not contain doses the doctor never wrote', () => {
  const advice = 'Paracetamol 650 mg three times a day for 3 days';
  assert.deepEqual(unsupportedDoses('पैरासिटामोल 650mg दिन में तीन बार', advice), []);
  assert.deepEqual(unsupportedDoses('पैरासिटामोल 500 mg दिन में तीन बार', advice), ['500 mg']);
});
