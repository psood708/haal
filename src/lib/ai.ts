import { GoogleGenAI, Modality } from '@google/genai';
import { z } from 'zod';
import { cardSchema, ground, LANGS, recapSchema, RECAP_PROMPT, sanitizeReminders, SYSTEM_PROMPT, type Card, type Lang, type Recap } from './haal.ts';

const project = process.env.GOOGLE_CLOUD_PROJECT;
// Card/recap/TTS models are served from "global"; the Live model's region is set separately in server.ts.
// Lazy: the app must still boot before GCP is configured.
const genai = () => new GoogleGenAI({ vertexai: true, project, location: 'global' });

export const CARD_MODEL = process.env.CARD_MODEL ?? 'gemini-3.5-flash';
export const TTS_MODEL = process.env.TTS_MODEL ?? 'gemini-3.1-flash-tts-preview';

// Gemini fills the zod schema as JSON; zod checks the answer before anyone sees it.
async function structured<T>(schema: z.ZodType<T>, system: string, prompt: string): Promise<T> {
  const res = await genai().models.generateContent({
    model: CARD_MODEL,
    contents: prompt,
    config: {
      systemInstruction: system,
      responseMimeType: 'application/json',
      responseJsonSchema: z.toJSONSchema(schema),
      httpOptions: { timeout: 20000, retryOptions: { attempts: 2 } },
    },
  });
  return schema.parse(JSON.parse(res.text ?? ''));
}

export async function summarize(transcript: string): Promise<Card> {
  return ground(await structured(cardSchema, SYSTEM_PROMPT, `Transcript:\n${transcript}`), transcript);
}

export async function makeRecap(card: Card, advice: string, lang: Lang): Promise<Recap> {
  const now = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'full', timeStyle: 'short' });
  const recap = await structured(recapSchema, RECAP_PROMPT,
    `Patient's language: ${LANGS[lang].english}\nCurrent time in India: ${now}\nPatient's complaint (context only): ${card.mainComplaint ?? 'not mentioned'}\n\nDoctor's advice:\n${advice}`);
  return { ...recap, reminders: sanitizeReminders(recap.reminders) };
}

// Returns raw PCM16 mono 24 kHz.
export async function speak(text: string, lang: Lang): Promise<Buffer> {
  const res = await genai().models.generateContent({
    model: TTS_MODEL,
    contents: [{ role: 'user', parts: [{ text: `Read slowly and clearly, like a kind nurse talking to an elderly patient:\n${text}` }] }],
    config: {
      httpOptions: { timeout: 30000 }, // on timeout Confirm still sends the recap, without voice
      responseModalities: [Modality.AUDIO],
      speechConfig: { languageCode: LANGS[lang].bcp, voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } },
    },
  });
  const data = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData?.data;
  if (!data) throw new Error('tts_empty');
  return Buffer.from(data, 'base64');
}
