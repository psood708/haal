import { getVisit, isCloudTask, remindersSent, sendWhatsAppText } from '@/lib/gcp';

// Called by Cloud Tasks at the reminder time.
export async function POST(request: Request) {
  if (!(await isCloudTask(request))) return Response.json({ ok: false }, { status: 401 });
  const { visitId, text } = (await request.json().catch(() => ({}))) as { visitId?: string; text?: string };
  const visit = visitId ? await getVisit(visitId) : null;
  if (!visit?.familyPhone || typeof text !== 'string') return Response.json({ ok: false }, { status: 200 }); // 200: don't retry a bad task
  await sendWhatsAppText(visit.familyPhone, `⏰ Haal: ${text}`); // throws → 500 → Cloud Tasks retries
  await remindersSent(visit.id);
  return Response.json({ ok: true });
}
