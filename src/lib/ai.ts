import { createVertex } from '@ai-sdk/google-vertex';
import { GoogleGenAI, Modality } from '@google/genai';
import { generateText, Output } from 'ai';
import { cardSchema, ground, LANGS, recapSchema, RECAP_PROMPT, sanitizeReminders, SYSTEM_PROMPT, type Card, type Lang, type Recap } from './haal.ts';

const project = process.env.GOOGLE_CLOUD_PROJECT;
// Card/recap/TTS models are served from "global"; the Live model's region is set separately in server.ts.
const vertex = createVertex({ project, location: 'global' });
// Lazy: the app must still boot before GCP is configured.
const genai = () => new GoogleGenAI({ vertexai: true, project, location: 'global' });

export const CARD_MODEL = process.env.CARD_MODEL ?? 'gemini-3.5-flash';
export const TTS_MODEL = process.env.TTS_MODEL ?? 'gemini-3.1-flash-tts-preview';


export async function summarize(transcript: string): Promise<Card> {
  const { output } = await generateText({
    model: vertex(CARD_MODEL),
    system: SYSTEM_PROMPT,
    prompt: `Transcript:\n${transcript}`,
    output: Output.object({ schema: cardSchema }),
    timeout: 20000,
    maxRetries: 1,
  });
  return ground(output, transcript);
}

export async function makeRecap(card: Card, advice: string, lang: Lang): Promise<Recap> {
  const now = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'full', timeStyle: 'short' });
  const { output } = await generateText({
    model: vertex(CARD_MODEL),
    system: RECAP_PROMPT,
    prompt: `Patient's language: ${LANGS[lang].english}\nCurrent time in India: ${now}\nPatient's complaint (context only): ${card.mainComplaint ?? 'not mentioned'}\n\nDoctor's advice:\n${advice}`,
    output: Output.object({ schema: recapSchema }),
    timeout: 20000,
    maxRetries: 1,
  });
  return { ...output, reminders: sanitizeReminders(output.reminders) };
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
