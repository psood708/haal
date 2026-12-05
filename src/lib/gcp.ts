import { spawn } from 'node:child_process';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { Firestore, FieldValue } from '@google-cloud/firestore';
import { Storage } from '@google-cloud/storage';
import { CloudTasksClient } from '@google-cloud/tasks';
import { GoogleAuth, OAuth2Client } from 'google-auth-library';
import type { Card, Lang, Recap } from './haal.ts';

const env = (k: string) => process.env[k] ?? '';
const project = env('GOOGLE_CLOUD_PROJECT');
const region = env('DATA_REGION') || 'asia-south1';

export type Visit = {
  id: string;
  createdAt: number;
  status: 'listening' | 'card' | 'failed' | 'confirming' | 'confirmed';
  danger: string | null;
  transcript: string;
  card: Card | null;
  lang?: Lang; // missing on visits made before languages were added → Hindi
  patientName?: string;
  familyPhone?: string;
  abhaId?: string;
  advice?: string;
  recap?: Recap;
  audioPath?: string;
  delivery?: { whatsapp: string; fhirId: string; scheduled: number; reminders: number }; // reminders = sent so far
  telegramChats?: number[]; // family members who tapped Start in the Haal bot for this visit
};

const db = new Firestore({ projectId: project, ignoreUndefinedProperties: true });
const visits = db.collection('visits');

export async function createVisit(data: Partial<Visit>): Promise<string> {
  // expireAt: Firestore's TTL policy deletes the visit (health data) 30 days after it was made.
  const ref = await visits.add({ createdAt: Date.now(), expireAt: new Date(Date.now() + 30 * 24 * 3600 * 1000), status: 'listening', danger: null, transcript: '', card: null, ...data });
  return ref.id;
}

export const updateVisit = (id: string, data: Partial<Visit>) => visits.doc(id).set(data, { merge: true });

export async function getVisit(id: string): Promise<Visit | null> {
  const snap = await visits.doc(id).get();
  return snap.exists ? ({ id, ...snap.data() } as Visit) : null;
}

// shortcut: today's queue = last 50 visits, add a clinic/date filter when more than one clinic uses it.
export async function listVisits(): Promise<Visit[]> {
  const snap = await visits.orderBy('createdAt', 'desc').limit(50).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Visit);
}

// Atomically flips a carded visit to "confirming", so two Confirm clicks can't both send to the family.
export const claimVisit = (id: string) =>
  db.runTransaction(async (t): Promise<(Visit & { card: Card }) | 'missing' | 'busy'> => {
    const ref = visits.doc(id);
    const v = (await t.get(ref)).data() as Visit | undefined;
    if (!v?.card) return 'missing';
    if (v.status === 'confirming' || v.status === 'confirmed') return 'busy';
    t.update(ref, { status: 'confirming' });
    return { ...v, card: v.card, id };
  });

export const remindersSent = (id: string) => visits.doc(id).update({ 'delivery.reminders': FieldValue.increment(1) });

export const addTelegramChat = (id: string, chat: number) => visits.doc(id).update({ telegramChats: FieldValue.arrayUnion(chat) });

// --- audio ---

// PCM16 24 kHz mono → mp3 (browser playback) or ogg/opus (WhatsApp voice note).
export function transcode(pcm: Buffer, format: 'mp3' | 'ogg'): Promise<Buffer> {
  const codec = format === 'mp3' ? ['-c:a', 'libmp3lame', '-b:a', '64k', '-f', 'mp3'] : ['-c:a', 'libopus', '-b:a', '32k', '-f', 'ogg'];
  return new Promise((resolve, reject) => {
    const ff = spawn('ffmpeg', ['-loglevel', 'error', '-f', 's16le', '-ar', '24000', '-ac', '1', '-i', 'pipe:0', ...codec, 'pipe:1']);
    const out: Buffer[] = [];
    ff.stdout.on('data', (c) => out.push(c));
    ff.on('error', reject);
    ff.on('close', (code) => (code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(`ffmpeg_exit_${code}`))));
    ff.stdin.end(pcm);
  });
}

const bucket = () => new Storage({ projectId: project }).bucket(env('AUDIO_BUCKET'));

export async function saveAudio(path: string, mp3: Buffer) {
  await bucket().file(path).save(mp3, { contentType: 'audio/mpeg', resumable: false });
}

export async function audioUrl(path: string): Promise<string> {
  const [url] = await bucket().file(path).getSignedUrl({ action: 'read', expires: Date.now() + 7 * 24 * 3600 * 1000, version: 'v4' });
  return url;
}

// --- WhatsApp Cloud API (Meta) ---

const wa = (path: string) => `https://graph.facebook.com/${env('WA_API_VERSION') || 'v23.0'}/${env('WA_PHONE_NUMBER_ID')}/${path}`;
const waAuth = () => ({ authorization: `Bearer ${env('WA_TOKEN')}` });
export const whatsappConfigured = () => Boolean(env('WA_TOKEN') && env('WA_PHONE_NUMBER_ID'));

async function waSend(to: string, body: object) {
  const res = await fetch(wa('messages'), {
    method: 'POST',
    headers: { ...waAuth(), 'content-type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to: to.replace(/\D/g, ''), ...body }),
  });
  if (!res.ok) throw new Error(`whatsapp_${res.status}: ${(await res.text()).slice(0, 200)}`);
}

export const sendWhatsAppText = (to: string, text: string) => waSend(to, { type: 'text', text: { body: text } });

export async function sendWhatsAppVoice(to: string, ogg: Buffer) {
  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('type', 'audio/ogg');
  form.append('file', new Blob([new Uint8Array(ogg)], { type: 'audio/ogg' }), 'recap.ogg');
  const res = await fetch(wa('media'), { method: 'POST', headers: waAuth(), body: form });
  if (!res.ok) throw new Error(`whatsapp_media_${res.status}`);
  const { id } = (await res.json()) as { id: string };
  await waSend(to, { type: 'audio', audio: { id } });
}

// --- Telegram Bot API (no business verification; family opts in by tapping Start) ---

export const telegramConfigured = () => Boolean(env('TG_TOKEN') && env('TG_BOT'));

async function tg(method: string, body: object) {
  const res = await fetch(`https://api.telegram.org/bot${env('TG_TOKEN')}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`telegram_${method}_${res.status}`); // never echo the URL: it holds the token
}

export const sendTelegram = (chat: number, text: string) => tg('sendMessage', { chat_id: chat, text: text.slice(0, 4096) });
export const sendTelegramAudio = (chat: number, url: string) => tg('sendAudio', { chat_id: chat, audio: url, title: 'Haal recap' }); // Telegram fetches the signed URL itself

// --- Cloud Tasks reminders ---

export async function scheduleReminder(visitId: string, r: Recap['reminders'][number]) {
  const client = new CloudTasksClient();
  const url = `${env('PUBLIC_URL')}/api/remind`;
  await client.createTask({
    parent: client.queuePath(project, region, env('TASKS_QUEUE') || 'haal-reminders'),
    task: {
      scheduleTime: { seconds: Math.floor(Date.parse(r.atISO) / 1000) },
      httpRequest: {
        httpMethod: 'POST',
        url,
        headers: { 'content-type': 'application/json' },
        body: Buffer.from(JSON.stringify({ visitId, text: r.text })).toString('base64'),
        oidcToken: { serviceAccountEmail: env('TASKS_SA'), audience: url },
      },
    },
  });
}

// --- Cloud Healthcare API (FHIR R4) ---

const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform'] });

export function fhirBundle(v: Visit) {
  const c = v.card;
  const text = [
    `Complaint: ${c?.mainComplaint ?? 'Not mentioned'}`,
    `Onset: ${c?.onset ?? 'Not mentioned'}`,
    `Medicines (patient-reported): ${c?.medicines.map((m) => `${m.certain ? '' : '? '}${m.name}`).join(', ') || 'Not mentioned'}`,
    `Allergies: ${c?.allergies ?? 'Not mentioned'}`,
    `Danger sign: ${v.danger ?? 'none detected'}`,
    `Doctor's advice: ${v.advice ?? ''}`,
  ].join('\n');
  const esc = (s: string) => s.replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]!);
  return {
    resourceType: 'Bundle',
    type: 'transaction',
    entry: [
      {
        fullUrl: 'urn:uuid:patient',
        resource: {
          resourceType: 'Patient',
          name: [{ text: v.patientName || 'Unknown' }],
          // ABHA number per ABDM; prototype stores it, real ABDM linking is out of scope.
          identifier: v.abhaId ? [{ system: 'https://healthid.ndhm.gov.in', value: v.abhaId }] : [],
        },
        request: { method: 'POST', url: 'Patient' },
      },
      {
        fullUrl: 'urn:uuid:encounter',
        resource: { resourceType: 'Encounter', status: 'finished', class: { code: 'AMB' }, subject: { reference: 'urn:uuid:patient' } },
        request: { method: 'POST', url: 'Encounter' },
      },
      {
        resource: {
          resourceType: 'Composition',
          status: 'final',
          type: { text: 'OP consultation summary (Haal)' },
          date: new Date().toISOString(),
          title: 'Haal visit summary',
          author: [{ display: 'Haal clinic agent' }],
          subject: { reference: 'urn:uuid:patient' },
          encounter: { reference: 'urn:uuid:encounter' },
          section: [{ title: 'Summary', text: { status: 'generated', div: `<div xmlns="http://www.w3.org/1999/xhtml"><pre>${esc(text)}</pre></div>` } }],
        },
        request: { method: 'POST', url: 'Composition' },
      },
    ],
  };
}

export async function fileFhir(v: Visit): Promise<string> {
  const base = `https://healthcare.googleapis.com/v1/projects/${project}/locations/${region}/datasets/${env('FHIR_DATASET') || 'haal'}/fhirStores/${env('FHIR_STORE') || 'haal-fhir'}/fhir`;
  const client = await auth.getClient();
  const res = await client.request<{ entry?: { response?: { location?: string } }[] }>({
    url: base,
    method: 'POST',
    headers: { 'content-type': 'application/fhir+json' },
    data: fhirBundle(v),
  });
  return res.data.entry?.[2]?.response?.location?.split('/_history')[0] ?? 'filed';
}

// --- access ---

const digest = (s: string) => createHash('sha256').update(s).digest();

// Fails closed: an unset secret matches nothing.
const sameSecret = (got: string, want: string) => Boolean(want) && timingSafeEqual(digest(got), digest(want));

// Doctor/staff screens. shortcut: one shared clinic passcode, replace with per-user sign-in before real patients.
export const isClinic = (request: Request) => sameSecret(request.headers.get('x-clinic-key') ?? '', env('CLINIC_PASSCODE'));

// Meta signs each webhook body with the app secret (X-Hub-Signature-256: sha256=<hex>). Fails closed without a secret.
export function isMetaSignature(rawBody: string, header: string | null): boolean {
  const secret = env('WA_APP_SECRET');
  if (!secret || !header?.startsWith('sha256=')) return false;
  return sameSecret(header.slice(7), createHmac('sha256', secret).update(rawBody).digest('hex'));
}

// Telegram sends the secret_token given to setWebhook in this header. Fails closed without a secret.
export const isTelegram = (request: Request) => sameSecret(request.headers.get('x-telegram-bot-api-secret-token') ?? '', env('TG_SECRET'));

// Patient devices carry this key; without it /live never opens a paid Gemini session.
export const isKiosk = (key: string) => sameSecret(key, env('KIOSK_KEY'));

// Only Cloud Tasks (signed as our service account) may trigger reminders.
export async function isCloudTask(request: Request): Promise<boolean> {
  const token = request.headers.get('authorization')?.replace(/^Bearer /, '');
  if (!token || !env('TASKS_SA')) return false;
  try {
    const ticket = await new OAuth2Client().verifyIdToken({ idToken: token, audience: `${env('PUBLIC_URL')}/api/remind` });
    const p = ticket.getPayload();
    return p?.email === env('TASKS_SA') && p.email_verified === true;
  } catch {
    return false;
  }
}
