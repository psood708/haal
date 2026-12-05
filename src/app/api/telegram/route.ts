import { addTelegramChat, audioUrl, getVisit, isTelegram, sendTelegram, sendTelegramAudio } from '@/lib/gcp';
import { recapMessage } from '@/lib/haal';

type Update = { message?: { chat?: { id?: number }; text?: string } };

// Bot webhook. The family scans the clinic QR, opens the recap page, taps "reminders on Telegram" → t.me/<bot>?start=<visitId>.
export async function POST(request: Request) {
  if (!isTelegram(request)) return new Response('forbidden', { status: 401 });
  const u = (await request.json().catch(() => ({}))) as Update;
  const chat = u.message?.chat?.id;
  const id = u.message?.text?.match(/^\/start ([A-Za-z0-9]{10,40})$/)?.[1];
  if (typeof chat !== 'number') return new Response('ok');
  const v = id ? await getVisit(id) : null;
  if (!v || v.status !== 'confirmed' || !v.recap) {
    await sendTelegram(chat, 'Haal: open this bot from the QR code at the clinic to get your visit recap and reminders.');
    return new Response('ok');
  }
  await addTelegramChat(v.id, chat);
  await sendTelegram(chat, recapMessage(v.recap, v.lang ?? 'hi', `${process.env.PUBLIC_URL}/v/${v.id}`, v.patientName));
  if (v.audioPath) await sendTelegramAudio(chat, await audioUrl(v.audioPath)).catch(() => console.error('[haal] telegram audio failed'));
  return new Response('ok'); // a throw above → 500 → Telegram retries the update
}
