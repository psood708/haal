import { aiConfigured, summarize } from '@/lib/ai';
import { createVisit } from '@/lib/gcp';

// Typed / Wispr Flow fallback path. The Live path builds the card inside server.ts.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const transcript = typeof body?.transcript === 'string' ? body.transcript.trim() : '';
  const correction = typeof body?.correction === 'string' ? body.correction.trim() : '';
  if (!transcript || transcript.length > 6000 || correction.length > 1000) {
    return Response.json({ ok: false, reason: 'bad_input' }, { status: 400 });
  }
  if (!aiConfigured()) {
    return Response.json({ ok: false, reason: 'no_key' }, { status: 503 });
  }
  try {
    const card = await summarize(transcript, correction);
    const full = correction ? `${transcript}\n${correction}` : transcript;
    const id = await createVisit({ status: 'card', card, transcript: full }).catch(() => ''); // card still shows if storage is down
    return Response.json({ ok: true, card, id });
  } catch (error) {
    // Never log the transcript: it is health data.
    console.error('[haal] summarize failed:', error instanceof Error ? error.name : 'unknown');
    return Response.json({ ok: false, reason: 'ai_failed' }, { status: 502 });
  }
}
