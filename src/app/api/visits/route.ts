import { isClinic, listVisits } from '@/lib/gcp';

export async function GET(request: Request) {
  if (!isClinic(request)) return Response.json({ ok: false }, { status: 401 });
  return Response.json({ ok: true, visits: await listVisits() });
}
