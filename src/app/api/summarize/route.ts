import { google } from '@ai-sdk/google';
import { generateText, Output } from 'ai';
import { cardSchema, ground, SYSTEM_PROMPT } from '@/lib/haal';

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const transcript = typeof body?.transcript === 'string' ? body.transcript.trim() : '';
  const correction = typeof body?.correction === 'string' ? body.correction.trim() : '';
  if (!transcript || transcript.length > 6000 || correction.length > 1000) {
    return Response.json({ ok: false, reason: 'bad_input' }, { status: 400 });
  }
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    return Response.json({ ok: false, reason: 'no_key' }, { status: 503 });
  }
  try {
    const { output } = await generateText({
      model: google('gemini-3.5-flash'),
      system: SYSTEM_PROMPT,
      prompt: `Transcript:\n${transcript}${correction ? `\n\nPatient's correction after hearing the read-back:\n${correction}` : ''}`,
      output: Output.object({ schema: cardSchema }),
      timeout: 15000,
      maxRetries: 1,
    });
    return Response.json({ ok: true, card: ground(output, `${transcript} ${correction}`) });
  } catch (error) {
    // Never log the transcript: it is health data.
    console.error('[haal] summarize failed:', error instanceof Error ? error.name : 'unknown');
    return Response.json({ ok: false, reason: 'ai_failed' }, { status: 502 });
  }
}
