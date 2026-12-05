import { z } from 'zod';

// The six languages a patient can pick. UI strings are shown to the patient; `english` goes into prompts.
// shortcut: strings and danger phrases were machine-drafted, have native speakers review them before real patients.
export const LANGS = {
  hi: { name: 'हिन्दी', english: 'Hindi', bcp: 'hi-IN', start: 'शुरू करें', listening: 'बोलिए, हाल सुन रहा है', done: 'हो गया', thinking: 'समझ रहा हूँ…', sent: 'डॉक्टर के पास भेज दिया गया', newPatient: 'नया मरीज़', danger: 'यह ज़रूरी हो सकता है। अभी डॉक्टर को बताइए, या 108 या 112 पर कॉल कीजिए।', micBlocked: 'माइक की अनुमति नहीं मिली। ब्राउज़र में माइक चालू करें और फिर कोशिश करें।', liveDown: 'आवाज़ सहायक अभी नहीं चल रहा। फिर से कोशिश करें या स्टाफ़ को बताइए।', retry: 'फिर से कोशिश करें', visit: 'आज की डॉक्टर विज़िट', listen: 'सुनें', missing: 'यह रिकैप नहीं मिला।', telegram: 'Telegram पर दवा की याद पाएँ' },
  mr: { name: 'मराठी', english: 'Marathi', bcp: 'mr-IN', start: 'सुरू करा', listening: 'बोला, हाल ऐकत आहे', done: 'झालं', thinking: 'समजून घेत आहे…', sent: 'डॉक्टरांकडे पाठवले', newPatient: 'नवीन रुग्ण', danger: 'हे गंभीर असू शकते. आत्ता डॉक्टरांना सांगा, किंवा 108 किंवा 112 वर कॉल करा.', micBlocked: 'माइकची परवानगी मिळाली नाही. ब्राउझरमध्ये माइक सुरू करा आणि पुन्हा प्रयत्न करा.', liveDown: 'आवाज सहाय्यक आत्ता चालत नाही. पुन्हा प्रयत्न करा किंवा स्टाफला सांगा.', retry: 'पुन्हा प्रयत्न करा', visit: 'आजची डॉक्टर भेट', listen: 'ऐका', missing: 'हा सारांश सापडला नाही.', telegram: 'Telegram वर औषधाची आठवण मिळवा' },
  bn: { name: 'বাংলা', english: 'Bengali', bcp: 'bn-IN', start: 'শুরু করুন', listening: 'বলুন, হাল শুনছে', done: 'হয়ে গেছে', thinking: 'বুঝছি…', sent: 'ডাক্তারের কাছে পাঠানো হয়েছে', newPatient: 'নতুন রোগী', danger: 'এটা জরুরি হতে পারে। এখনই ডাক্তারকে বলুন, অথবা 108 বা 112-তে ফোন করুন।', micBlocked: 'মাইকের অনুমতি পাওয়া যায়নি। ব্রাউজারে মাইক চালু করে আবার চেষ্টা করুন।', liveDown: 'ভয়েস সহকারী এখন চলছে না। আবার চেষ্টা করুন বা কর্মীদের জানান।', retry: 'আবার চেষ্টা করুন', visit: 'আজকের ডাক্তার দেখানো', listen: 'শুনুন', missing: 'এই সারাংশ পাওয়া যায়নি।', telegram: 'Telegram-এ ওষুধের রিমাইন্ডার পান' },
  ta: { name: 'தமிழ்', english: 'Tamil', bcp: 'ta-IN', start: 'தொடங்குங்கள்', listening: 'பேசுங்கள், ஹால் கேட்கிறது', done: 'முடிந்தது', thinking: 'புரிந்துகொள்கிறேன்…', sent: 'மருத்துவரிடம் அனுப்பப்பட்டது', newPatient: 'புதிய நோயாளி', danger: 'இது அவசரமாக இருக்கலாம். உடனே மருத்துவரிடம் சொல்லுங்கள், அல்லது 108 அல்லது 112-ஐ அழையுங்கள்.', micBlocked: 'மைக் அனுமதி கிடைக்கவில்லை. உலாவியில் மைக்கை இயக்கி மீண்டும் முயற்சிக்கவும்.', liveDown: 'குரல் உதவியாளர் இப்போது இயங்கவில்லை. மீண்டும் முயற்சிக்கவும் அல்லது ஊழியர்களிடம் சொல்லுங்கள்.', retry: 'மீண்டும் முயற்சி', visit: 'இன்றைய மருத்துவர் சந்திப்பு', listen: 'கேளுங்கள்', missing: 'இந்தச் சுருக்கம் கிடைக்கவில்லை.', telegram: 'Telegram-இல் மருந்து நினைவூட்டல் பெறுங்கள்' },
  te: { name: 'తెలుగు', english: 'Telugu', bcp: 'te-IN', start: 'ప్రారంభించండి', listening: 'మాట్లాడండి, హాల్ వింటోంది', done: 'అయిపోయింది', thinking: 'అర్థం చేసుకుంటున్నాను…', sent: 'డాక్టర్‌కి పంపబడింది', newPatient: 'కొత్త రోగి', danger: 'ఇది అత్యవసరం కావచ్చు. వెంటనే డాక్టర్‌కి చెప్పండి, లేదా 108 లేదా 112కి కాల్ చేయండి.', micBlocked: 'మైక్ అనుమతి లభించలేదు. బ్రౌజర్‌లో మైక్ ఆన్ చేసి మళ్ళీ ప్రయత్నించండి.', liveDown: 'వాయిస్ సహాయకుడు ఇప్పుడు పనిచేయడం లేదు. మళ్ళీ ప్రయత్నించండి లేదా సిబ్బందికి చెప్పండి.', retry: 'మళ్ళీ ప్రయత్నించండి', visit: 'ఈరోజు డాక్టర్ సందర్శన', listen: 'వినండి', missing: 'ఈ సారాంశం దొరకలేదు.', telegram: 'Telegram‌లో మందుల రిమైండర్ పొందండి' },
  en: { name: 'English', english: 'English', bcp: 'en-IN', start: 'Start', listening: 'Speak, Haal is listening', done: 'Done', thinking: 'Understanding…', sent: 'Sent to the doctor', newPatient: 'New patient', danger: 'This may be urgent. Tell the doctor now, or call 108 or 112.', micBlocked: 'Microphone access was blocked. Allow the mic in your browser and try again.', liveDown: 'The voice assistant is not working right now. Try again or tell the staff.', retry: 'Try again', visit: "Today's doctor visit", listen: 'Listen', missing: 'This recap was not found.', telegram: 'Get medicine reminders on Telegram' },
} as const;

export type Lang = keyof typeof LANGS;
export const isLang = (v: unknown): v is Lang => typeof v === 'string' && Object.hasOwn(LANGS, v);

// Lowercase, drop punctuation (keep Devanagari marks), collapse spaces — Flow adds punctuation and capitals.
export function normalize(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

// All languages are checked on every transcript: patients mix languages, and a missed warning costs more than a spare one.
const DANGER_PHRASES = [
  // Hindi
  'chest pain', 'seene mein dard', 'seene me dard', 'seene main dard', 'chhati mein dard',
  'सीने में दर्द', 'छाती में दर्द',
  'saans nahi aa rahi', 'saans phool rahi', 'can t breathe', 'cannot breathe', 'सांस नहीं', 'साँस नहीं',
  'behosh', 'बेहोश',
  'muh tedha', 'munh tedha', 'मुंह टेढ़ा', 'मुँह टेढ़ा',
  'haath sunn', 'हाथ सुन्न',
  'khoon bahut', 'bahut khoon', 'बहुत खून',
  'suicide', 'marna chahta', 'marna chahti', 'मरना चाहता', 'मरना चाहती', 'khud ko nuksaan', 'खुद को नुकसान',
  // English
  'short of breath', 'difficulty breathing', 'fainted', 'passed out', 'face drooping', 'heavy bleeding', 'kill myself',
  // Marathi
  'छातीत दुख', 'chhatit dukh', 'श्वास घेता येत नाही', 'दम लागत', 'बेशुद्ध', 'तोंड वाकड', 'हात बधिर', 'खूप रक्त', 'आत्महत्या', 'जीव द्याय',
  // Bengali
  'বুকে ব্যথা', 'buke byatha', 'শ্বাস নিতে পারছি না', 'শ্বাসকষ্ট', 'অজ্ঞান', 'মুখ বেঁকে', 'হাত অবশ', 'অনেক রক্ত', 'আত্মহত্যা', 'মরে যেতে চাই',
  // Tamil
  'நெஞ்சு வலி', 'நெஞ்சுவலி', 'nenju vali', 'மூச்சு விட முடிய', 'மூச்சுத் திணறல்', 'மயங்கி', 'முகம் கோணல்', 'கை மரத்து', 'நிறைய ரத்தம்', 'தற்கொலை', 'சாக வேண்டும்',
  // Telugu
  'ఛాతీ నొప్పి', 'ఛాతి నొప్పి', 'గుండె నొప్పి', 'chathi noppi', 'ఊపిరి ఆడ', 'స్పృహ తప్పి', 'మూతి వంకర', 'చేయి తిమ్మిరి', 'చాలా రక్తం', 'ఆత్మహత్య', 'చనిపోవాల',
].map(normalize);

// Runs on every transcript chunk, before and independent of the AI.
export function checkDanger(text: string): string | null {
  const t = normalize(text);
  return DANGER_PHRASES.find((p) => t.includes(p)) ?? null;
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
});

export type Card = z.infer<typeof cardSchema>;

export const SYSTEM_PROMPT = `You organise what an Indian patient said before a doctor's visit.
The transcript may be in Hindi, Marathi, Bengali, Tamil, Telugu or English, often mixed with English, in native or Latin script, with filler words and self-corrections.
Write the card in English.
Rules:
- Use ONLY what the patient said. Never add symptoms, conditions or medicines. Unknown = null.
- Understand meaning, do not translate word by word.
- Self-corrections ("chaar din, nahi, paanch din"): use the last value.
- Never diagnose. Never suggest medicines or treatment.
- If the speaker is a family member, describe the patient, not the speaker.`;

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

// Spoken by Gemini Live. Danger checks do NOT depend on this prompt: the relay runs checkDanger on every transcript chunk.
export const livePrompt = (lang: Lang) => `You are Haal, a calm voice assistant in an Indian clinic waiting room. You speak to the patient BEFORE they see the doctor.
The patient chose ${LANGS[lang].english}. Speak ${LANGS[lang].english}, mixing in common English words the way people naturally do. If the patient clearly switches language, follow them.
Short, slow, simple sentences. Warm and respectful.
Steps:
1. Greet once: say you are Haal, ask what the problem is, and tell them to take their time. Then LISTEN. Do not interrupt a long story.
2. When they finish, read back what you understood in 1-2 sentences and ask if it is correct.
3. Ask AT MOST 3 short follow-up questions, one at a time, only for real gaps: since when, which medicines (name or what the tablet is for), allergies, what they want to ask the doctor.
4. Then call the tool finish_intake, and after it returns tell them their slip has reached the doctor and to wait a little.
Rules: never diagnose, never suggest or change medicines, never guess a missing detail, never give medical advice. If asked for advice, say the doctor will answer.
If the patient mentions chest pain, breathlessness, fainting, face drooping, heavy bleeding or self-harm, tell them to inform clinic staff now or call 108/112.`;

export const recapSchema = z.object({
  recapText: z.string().describe("In the patient's language (given in the prompt), its native script, slow and simple, 3-6 short sentences, ONLY what the doctor advised. Spoken aloud to the patient and family. Write numbers as digits 0-9."),
  todo: z.array(z.string()).describe('English, short checklist items from the advice (tests, follow-up visit, doses).'),
  reminders: z.array(
    z.object({
      atISO: z.string().describe('ISO 8601 time with +05:30 offset, in the future.'),
      text: z.string().describe("One-line reminder in the patient's language, e.g. \"Time to take your Paracetamol 650 tablet.\""),
    }),
  ).describe('Dose and follow-up reminders implied by the advice. Max 10. Empty if none.'),
});

export type Recap = z.infer<typeof recapSchema>;

// The family message sent by the Telegram bot.
export const recapMessage = (recap: Recap, lang: Lang, link: string, patientName?: string) =>
  `🩺 Haal · ${LANGS[lang].visit}${patientName ? ` · ${patientName}` : ''}\n\n${recap.recapText}\n\nTo do:\n${recap.todo.map((t) => `☐ ${t}`).join('\n')}\n\n${LANGS[lang].listen}: ${link}`;

export const RECAP_PROMPT = `You turn a doctor's advice into a patient recap for an Indian family.
Rules:
- Use ONLY the doctor's advice. Never add, remove or change medicines, doses, tests or instructions.
- If something is unclear in the advice, keep it as the doctor wrote it; do not guess.
- No diagnosis beyond what the doctor wrote.`;

// Keep only reminders in the future and within 30 days; cap the count so a bad model output can't flood a family's phone.
// A time with no offset is India time: servers run on UTC and would fire it 5.5 h late.
export function sanitizeReminders(reminders: Recap['reminders'], now = Date.now()): Recap['reminders'] {
  const max = now + 30 * 24 * 3600 * 1000;
  return reminders
    .map((r) => (/(Z|[+-]\d\d:?\d\d)$/i.test(r.atISO) ? r : { ...r, atISO: `${r.atISO}+05:30` }))
    .filter((r) => { const t = Date.parse(r.atISO); return t > now && t < max; })
    .slice(0, 10);
}

// Indian-script digits → 0-9. Devanagari, Bengali, Tamil and Telugu zeros all sit at offset 6 of their Unicode block.
const asciiDigits = (s: string) => s.replace(/[०-९০-৯௦-௯౦-౯]/g, (d) => String((d.codePointAt(0)! & 0xf) - 6));

// Numbers (doses, days, counts) in the recap that the doctor never wrote. Non-empty = do not send.
// Unit-agnostic on purpose: units come out in every script ("mg", "एमजी", "மி.கி").
const WORDS: Record<string, string> = { once: '1', twice: '2', thrice: '3', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10' };

export function unsupportedNumbers(recap: string, advice: string): string[] {
  const nums = (t: string) => asciiDigits(t).match(/\d+(\.\d+)?/g) ?? [];
  // Doctors write "twice a day"; recaps say "2 முறை". Count the word forms as written numbers.
  const allowed = new Set(nums(advice.toLowerCase().replace(/[a-z]+/g, (w) => WORDS[w] ?? w)));
  return [...new Set(nums(recap))].filter((n) => !allowed.has(n));
}

// Clinic search box. Token as shown (#AB12, with or without #), name, complaint, medicines or the danger phrase; needle is lower-case.
export function matchesVisit(v: { id: string; patientName?: string; danger?: string | null; card?: Card | null }, needle: string) {
  const hay = [`#${v.id.slice(-4)}`, v.patientName, v.card?.mainComplaint, v.danger, ...(v.card?.medicines.map((m) => m.name) ?? [])];
  return hay.some((s) => s?.toLowerCase().includes(needle));
}
