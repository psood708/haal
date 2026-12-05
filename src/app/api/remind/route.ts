import { getVisit, isCloudTask, remindersSent, sendTelegram, sendWhatsAppText, telegramConfigured, whatsappConfigured } from '@/lib/gcp';

// Called by Cloud Tasks at the reminder time. Goes to every channel the family has.
export async function POST(request: Request) {
  if (!(await isCloudTask(request))) return Response.json({ ok: false }, { status: 401 });
  const { visitId, text } = (await request.json().catch(() => ({}))) as { visitId?: string; text?: string };
  const visit = visitId ? await getVisit(visitId) : null;
  if (!visit || typeof text !== 'string') return Response.json({ ok: false }, { status: 200 }); // 200: don't retry a bad task
  const msg = `⏰ Haal: ${text}`;
  const sends = [
    ...(visit.familyPhone && whatsappConfigured() ? [sendWhatsAppText(visit.familyPhone, msg)] : []),
    ...(telegramConfigured() ? (visit.telegramChats ?? []).map((c) => sendTelegram(c, msg)) : []),
  ];
  if (!sends.length) return Response.json({ ok: false, reason: 'no_channel' }); // nobody subscribed: nothing to retry
  const results = await Promise.allSettled(sends);
  // Retry only if every channel failed; a partial retry would send the others twice.
  if (results.every((r) => r.status === 'rejected')) throw new Error('reminder_undelivered');
  await remindersSent(visit.id);
  return Response.json({ ok: true });
}
