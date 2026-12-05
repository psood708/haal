import { makeRecap, speak } from '@/lib/ai';
import { claimVisit, fileFhir, telegramConfigured, isClinic, saveAudio, scheduleReminder, sendWhatsAppText, sendWhatsAppVoice, transcode, updateVisit, whatsappConfigured, type Visit } from '@/lib/gcp';
import { recapMessage, unsupportedNumbers } from '@/lib/haal';

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

// Doctor confirms advice → recap, voice note, FHIR record, WhatsApp to family, reminders. Nothing leaves before this call.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isClinic(request)) return Response.json({ ok: false }, { status: 401 });
  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  const advice = str(body.advice, 3000);
  const familyPhone = str(body.familyPhone, 20).replace(/[^\d+]/g, '');
  const abhaId = str(body.abhaId, 20).replace(/\D/g, '');
  const patientName = str(body.patientName, 100);
  if (!advice) return Response.json({ ok: false, reason: 'advice_required' }, { status: 400 });
  if (familyPhone && !/^\+?\d{10,15}$/.test(familyPhone)) return Response.json({ ok: false, reason: 'bad_phone' }, { status: 400 });
  if (abhaId && abhaId.length !== 14) return Response.json({ ok: false, reason: 'bad_abha' }, { status: 400 });

  const visit = await claimVisit(id);
  if (visit === 'missing') return Response.json({ ok: false, reason: 'no_card' }, { status: 404 });
  if (visit === 'busy') return Response.json({ ok: false, reason: 'already_confirmed' }, { status: 409 }); // no double WhatsApp
  const release = () => updateVisit(id, { status: visit.status }); // nothing was sent: let the doctor try again

  const lang = visit.lang ?? 'hi';
  let recap;
  try {
    recap = await makeRecap(visit.card, advice, lang);
  } catch (e) {
    console.error('[haal] recap failed:', e instanceof Error ? e.name : 'unknown');
    await release();
    return Response.json({ ok: false, reason: 'ai_failed' }, { status: 502 });
  }
  const invented = unsupportedNumbers(recap.recapText + ' ' + recap.todo.join(' '), advice);
  if (invented.length) {
    await release();
    return Response.json({ ok: false, reason: 'recap_mismatch', invented }, { status: 422 });
  }

  // Demo knob: an extra reminder N minutes out so the judges see one arrive.
  const demoMin = Number(process.env.DEMO_REMINDER_MINUTES);
  if (demoMin > 0 && recap.reminders[0]) {
    recap.reminders.unshift({ ...recap.reminders[0], atISO: new Date(Date.now() + demoMin * 60000).toISOString() });
  }

  const delivery: NonNullable<Visit['delivery']> = { whatsapp: 'not sent', fhirId: '', scheduled: 0, reminders: 0 };
  let pcm: Buffer | null = null;
  let audioPath = '';
  try {
    pcm = await speak(recap.recapText, lang);
    audioPath = `recaps/${id}.mp3`;
    await saveAudio(audioPath, await transcode(pcm, 'mp3'));
  } catch (e) {
    console.error('[haal] tts failed:', e instanceof Error ? e.message.slice(0, 120) : 'unknown');
    audioPath = '';
  }

  const confirmed: Partial<Visit> = { status: 'confirmed', advice, recap, patientName, familyPhone, abhaId, audioPath };
  await updateVisit(id, confirmed);
  const full = { ...visit, ...confirmed };

  try { delivery.fhirId = await fileFhir(full); } catch (e) { console.error('[haal] fhir failed:', e instanceof Error ? e.message.slice(0, 120) : 'unknown'); }

  if (familyPhone && whatsappConfigured()) {
    try {
      await sendWhatsAppText(familyPhone, recapMessage(recap, lang, `${process.env.PUBLIC_URL}/v/${id}`, patientName));
      if (pcm) await sendWhatsAppVoice(familyPhone, await transcode(pcm, 'ogg'));
      delivery.whatsapp = 'sent';
    } catch (e) {
      delivery.whatsapp = 'failed';
      console.error('[haal] whatsapp failed:', e instanceof Error ? e.message.slice(0, 200) : 'unknown');
    }
  }
  // Telegram families subscribe later (QR → recap page → Start), so reminders are queued whenever Telegram is set up.
  if ((familyPhone && whatsappConfigured()) || telegramConfigured()) {
    for (const r of recap.reminders) {
      try { await scheduleReminder(id, r); delivery.scheduled++; } catch (e) { console.error('[haal] task failed:', e instanceof Error ? e.message.slice(0, 120) : 'unknown'); }
    }
  }
  await updateVisit(id, { delivery });

  return Response.json({ ok: true, recap, audio: Boolean(audioPath), delivery });
}
