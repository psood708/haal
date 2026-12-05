import { audioUrl, getVisit, telegramConfigured } from '@/lib/gcp';

// Public: patient/family recap page. Exposes only the doctor-confirmed recap, never the transcript or card.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[A-Za-z0-9]{10,40}$/.test(id)) return Response.json({ ok: false }, { status: 404 });
  const v = await getVisit(id);
  if (!v || v.status !== 'confirmed' || !v.recap) return Response.json({ ok: false }, { status: 404 });
  return Response.json({ ok: true, recap: v.recap.recapText, lang: v.lang ?? 'hi', todo: v.recap.todo, audio: v.audioPath ? await audioUrl(v.audioPath) : null, telegram: telegramConfigured() ? process.env.TG_BOT : null });
}
