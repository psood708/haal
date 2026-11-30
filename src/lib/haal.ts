import { z } from 'zod';

// Lowercase, drop punctuation (keep Devanagari marks), collapse spaces — Flow adds punctuation and capitals.
export function normalize(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

const DANGER_PHRASES = [
  'chest pain', 'seene mein dard', 'seene me dard', 'seene main dard', 'chhati mein dard',
  'सीने में दर्द', 'छाती में दर्द',
  'saans nahi aa rahi', 'saans phool rahi', 'can t breathe', 'cannot breathe', 'सांस नहीं', 'साँस नहीं',
  'behosh', 'बेहोश',
  'muh tedha', 'munh tedha', 'मुंह टेढ़ा', 'मुँह टेढ़ा',
  'haath sunn', 'हाथ सुन्न',
  'khoon bahut', 'bahut khoon', 'बहुत खून',
  'suicide', 'marna chahta', 'marna chahti', 'मरना चाहता', 'मरना चाहती', 'khud ko nuksaan', 'खुद को नुकसान',
].map(normalize);

// Runs on every keystroke, before and independent of the AI.
export function checkDanger(text: string): string | null {
  const t = normalize(text);
  return DANGER_PHRASES.find((p) => t.includes(p)) ?? null;
}

const UNSURE = ['pata nahi', 'pata nahin', 'yaad nahi', 'maloom nahi', 'don t know', 'पता नहीं', 'याद नहीं'].map(normalize);
// No bare "na": Hinglish uses it as a tag ("theek hai na"), not a refusal.
const NO = ['nahi', 'nahin', 'galat', 'no', 'wrong', 'नहीं', 'गलत', 'ग़लत'];
const YES = ['haan', 'han', 'ha', 'haa', 'ji', 'sahi', 'theek', 'yes', 'correct', 'हाँ', 'हां', 'जी', 'सही', 'ठीक'];

// "No" wins over "yes" so "nahi, sahi nahi" is a no; "pata nahi" is unsure, not a no.
export function parseYesNo(text: string): 'yes' | 'no' | 'unclear' {
  const t = normalize(text);
  if (UNSURE.some((p) => t.includes(p))) return 'unclear';
  const words = t.split(' ');
  if (words.some((w) => NO.includes(w))) return 'no';
  if (words.some((w) => YES.includes(w))) return 'yes';
  return 'unclear';
}

const ENDINGS = ['bas', 'bas itna', 'bas itna hi', 'ho gaya', 'that s all', 'बस', 'बस इतना', 'बस इतना ही', 'हो गया'].map(normalize);

export function isEndOfStory(text: string): boolean {
  const t = normalize(text);
  return ENDINGS.some((e) => t === e || t.endsWith(' ' + e));
}

// Nothing usable was said: empty, or only "bas" / "ho gaya".
export function isOnlyEnding(text: string): boolean {
  const t = normalize(text);
  return !t || ENDINGS.includes(t);
}

export const cardSchema = z.object({
  mainComplaint: z.string().nullable().describe('English. Null if not said.'),
  onset: z.string().nullable().describe('English, e.g. "5 days ago". Null if not said.'),
  severity: z.number().nullable().describe('1-10 only if the patient gave a number or clear word; else null.'),
  timeline: z.array(z.string()).describe('English, short events in order.'),
  medicines: z.array(
    z.object({
      name: z.string().describe('Best English medicine name, or a plain description like "white BP tablet".'),
      dose: z.string().nullable(),
      frequency: z.string().nullable(),
      originalWords: z.string().describe("The patient's exact words for this medicine, copied from the transcript."),
      certain: z.boolean().describe('False if the name was unclear, partial or guessed.'),
    }),
  ),
  allergies: z.string().nullable().describe('Null if not said.'),
  questionsForDoctor: z.array(z.string()).describe("Up to 3, English, from the patient's own worries."),
  readback: z.string().describe(
    'Hindi in Devanagari script, 1-2 short sentences summarising what you understood. If any medicine is uncertain, name your best guess in it. Always end with "सही है?"',
  ),
});

export type Card = z.infer<typeof cardSchema>;

export const SYSTEM_PROMPT = `You organise what an Indian patient said before a doctor's visit.
The transcript may mix Hindi and English, in Latin or Devanagari script, with filler words and self-corrections.
Rules:
- Use ONLY what the patient said. Never add symptoms, conditions or medicines. Unknown = null.
- Understand meaning, do not translate word by word.
- Self-corrections ("chaar din, nahi, paanch din"): use the last value.
- Never diagnose. Never suggest medicines or treatment.
- If the speaker is a family member, describe the patient, not the speaker.
- If a correction from the patient is given, it overrides the transcript.`;

// True only if the patient really said these words.
export function isGrounded(words: string, transcript: string): boolean {
  const w = normalize(words);
  return w.length > 0 && normalize(transcript).includes(w);
}

// shortcut: only medicines are checked against the transcript; extend to other fields if the AI starts inventing them.
export function ground(card: Card, transcript: string): Card {
  return {
    ...card,
    questionsForDoctor: card.questionsForDoctor.slice(0, 3),
    medicines: card.medicines.map((m) => ({ ...m, certain: m.certain && isGrounded(m.originalWords, transcript) })),
  };
}

// "Haan" confirms only medicines the patient actually said, never ones the AI made up.
export function confirmMedicines(card: Card, transcript: string): Card {
  return { ...card, medicines: card.medicines.map((m) => ({ ...m, certain: isGrounded(m.originalWords, transcript) })) };
}

export type AnswerStep = 'confirm' | 'correct' | 'askWhatWrong' | 'askAgain' | 'finish';

// What to do with the patient's spoken answer to the read-back.
export function decideAnswer(value: string, phase: 'readback' | 'correction', askedAgain: boolean): AnswerStep {
  if (phase === 'correction') return 'correct';
  const reply = parseYesNo(value);
  if (reply === 'yes') return 'confirm';
  if (reply === 'no') return normalize(value).split(' ').length > 2 ? 'correct' : 'askWhatWrong'; // "nahi, chaar din" carries its own correction
  return askedAgain ? 'finish' : 'askAgain';
}
