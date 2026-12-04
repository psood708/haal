import { isMetaSignature } from '@/lib/gcp';

// Meta's one-time check when the webhook URL is saved in the app dashboard.
export function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const want = process.env.WA_VERIFY_TOKEN;
  if (want && q.get('hub.mode') === 'subscribe' && q.get('hub.verify_token') === want) return new Response(q.get('hub.challenge') ?? '');
  return new Response('forbidden', { status: 403 });
}

type Status = { id?: string; status?: string; recipient_id?: string; errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[] };

// Delivery reports. Logs status and error codes only: never message text, and only the last 2 digits of the phone.
export async function POST(request: Request) {
  const raw = await request.text();
  if (!isMetaSignature(raw, request.headers.get('x-hub-signature-256'))) return new Response('bad signature', { status: 401 });
  let body: { entry?: { changes?: { value?: { statuses?: Status[]; messages?: unknown[] } }[] }[] } = {};
  try { body = JSON.parse(raw); } catch { return new Response('ok'); }
  for (const change of body.entry?.flatMap((e) => e.changes ?? []) ?? []) {
    for (const s of change.value?.statuses ?? []) {
      const err = s.errors?.[0];
      console.log('[haal] whatsapp status', JSON.stringify({ status: s.status, to: `…${s.recipient_id?.slice(-2) ?? ''}`, id: s.id?.slice(-8), code: err?.code, title: err?.title, details: err?.error_data?.details ?? err?.message }));
    }
    if (change.value?.messages?.length) console.log('[haal] whatsapp inbound', change.value.messages.length); // opens the 24 h window
  }
  return new Response('ok'); // always 200 for signed calls, or Meta retries
}
