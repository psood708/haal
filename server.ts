// Next.js + a WebSocket relay to Gemini Live. Browser never holds Google credentials; the relay runs the danger rules.
import { createServer } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import next from 'next';
import { WebSocketServer, type WebSocket } from 'ws';
import { GoogleGenAI, Modality, type LiveServerMessage, type Session } from '@google/genai';
import { checkDanger, isLang, livePrompt, type Lang } from './src/lib/haal.ts';
import { summarize } from './src/lib/ai.ts';
import { createVisit, isKiosk, updateVisit } from './src/lib/gcp.ts';

const port = Number(process.env.PORT || 3000);
const dev = process.env.NODE_ENV !== 'production';
const LIVE_MODEL = process.env.LIVE_MODEL ?? 'gemini-3.8-live';
const MAX_SESSION_MS = 10 * 60 * 1000;
const MAX_FRAME = 64 * 1024;
const MAX_LIVE = 5; // open Gemini sessions per instance; Cloud Run --max-instances caps the total
const IDLE_MS = 60 * 1000; // a session that sends no audio this long is closed
const AUDIO_BPS = 32000; // 16 kHz PCM16 = real-time speech; Live bills by audio length
let live = 0;

const genai = () => new GoogleGenAI({ vertexai: true, project: process.env.GOOGLE_CLOUD_PROJECT, location: process.env.LIVE_LOCATION || 'us-central1' });

const httpServer = createServer();
const app = next({ dev, httpServer, port });
await app.prepare();
const handle = app.getRequestHandler();
const nextUpgrade = app.getUpgradeHandler();
httpServer.on('request', (req, res) => handle(req, res));

const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_FRAME });
httpServer.on('upgrade', (req, socket, head) => {
  if (req.url?.startsWith('/live')) {
    const q = new URL(req.url, 'http://x').searchParams;
    // Checked before the upgrade, so a refused caller never costs a Gemini session or a Firestore write.
    if (!isKiosk(q.get('k') ?? '')) return void socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
    if (live >= MAX_LIVE) return void socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
    const lang = q.get('lang');
    wss.handleUpgrade(req, socket, head, (ws) => relay(ws, isLang(lang) ? lang : 'hi'));
  }
  else nextUpgrade(req, socket, head); // dev HMR
});

const send = (ws: WebSocket, msg: object) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(msg));

async function relay(ws: WebSocket, lang: Lang) {
  let transcript = '';
  let danger: string | null = null;
  let finished = false;
  let session: Session | null = null;
  let visitId = '';
  let lastHeard = 0;

  const close = () => { session?.close(); if (ws.readyState === ws.OPEN) ws.close(); };
  const timer = setTimeout(close, MAX_SESSION_MS);
  const idle = setTimeout(close, IDLE_MS);
  const started = Date.now();
  let audioBytes = 0;
  live++;
  ws.once('close', () => { live--; clearTimeout(timer); clearTimeout(idle); session?.close(); });

  async function finish(callId?: string) {
    if (finished) return;
    finished = true;
    send(ws, { type: 'thinking' });
    // Live sends the patient's words only once it decides their turn is over, so a quick "Done" tap would summarize nothing.
    // End the audio stream to make it transcribe now, then wait until the words stop arriving (min 1.5 s, max 5 s).
    if (!callId) {
      session?.sendRealtimeInput({ audioStreamEnd: true });
      const t0 = Date.now();
      while (Date.now() - t0 < 5000 && (Date.now() - t0 < 1500 || Date.now() - lastHeard < 1200)) await sleep(200);
    }
    try {
      if (!transcript.trim()) throw new Error('empty_transcript'); // a blank card would read as "patient said nothing"
      const card = await summarize(transcript.trim());
      await updateVisit(visitId, { status: 'card', card, transcript: transcript.trim() });
      send(ws, { type: 'card', card });
    } catch (e) {
      console.error('[haal] live summarize failed:', e instanceof Error ? e.name : 'unknown'); // never log the transcript
      await updateVisit(visitId, { status: 'failed', transcript: transcript.trim() }).catch(() => {});
      send(ws, { type: 'failed', transcript: transcript.trim() });
    }
    if (callId) session?.sendToolResponse({ functionResponses: [{ id: callId, name: 'finish_intake', response: { result: 'Card sent to the doctor.' } }] });
  }

  function onMessage(m: LiveServerMessage) {
    const sc = m.serverContent;
    const heard = sc?.inputTranscription?.text;
    if (heard) {
      transcript += heard;
      lastHeard = Date.now();
      send(ws, { type: 'heard', text: heard });
      // Rules run on the whole transcript so a phrase split across chunks still matches.
      const hit = danger ? null : checkDanger(transcript);
      if (hit) {
        danger = hit;
        send(ws, { type: 'danger', phrase: hit });
        updateVisit(visitId, { danger: hit }).catch(() => {});
      }
    }
    if (sc?.outputTranscription?.text) send(ws, { type: 'said', text: sc.outputTranscription.text });
    for (const p of sc?.modelTurn?.parts ?? []) {
      if (p.inlineData?.data && ws.readyState === ws.OPEN) ws.send(Buffer.from(p.inlineData.data, 'base64'));
    }
    if (sc?.interrupted) send(ws, { type: 'interrupted' });
    for (const call of m.toolCall?.functionCalls ?? []) {
      if (call.name === 'finish_intake') finish(call.id);
    }
  }

  try {
    visitId = await createVisit({ lang });
    send(ws, { type: 'visit', id: visitId });
    session = await genai().live.connect({
      model: LIVE_MODEL,
      config: {
        responseModalities: [Modality.AUDIO],
        systemInstruction: livePrompt(lang),
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        tools: [{ functionDeclarations: [{ name: 'finish_intake', description: 'Call once the story is read back and follow-ups are done. Sends the card to the doctor.' }] }],
      },
      callbacks: {
        onmessage: onMessage,
        onerror: () => { console.error('[haal] live error'); send(ws, { type: 'live_error' }); },
        onclose: () => { if (!finished) send(ws, { type: 'live_closed' }); },
      },
    });
    if (ws.readyState !== ws.OPEN) return close(); // caller left while we were connecting
    // Nudge the model to greet first.
    session.sendClientContent({ turns: [{ role: 'user', parts: [{ text: '(patient has tapped Start)' }] }], turnComplete: true });
  } catch (e) {
    console.error('[haal] live connect failed:', e instanceof Error ? e.message.slice(0, 200) : 'unknown');
    send(ws, { type: 'live_error' });
    return close();
  }

  ws.on('message', (data, isBinary) => {
    if (isBinary) {
      idle.refresh();
      audioBytes += (data as Buffer).length;
      // Allow 2x real time plus a 10 s burst; anything faster is a script buying billed audio.
      if (audioBytes > ((Date.now() - started) / 1000) * AUDIO_BPS * 2 + AUDIO_BPS * 10) return close();
      session?.sendRealtimeInput({ audio: { data: (data as Buffer).toString('base64'), mimeType: 'audio/pcm;rate=16000' } });
      return;
    }
    let msg: { type?: string } = {};
    try { msg = JSON.parse(data.toString()); } catch { return; }
    if (msg.type === 'end') finish(); // patient tapped "Done"
  });
}

httpServer.listen(port, () => console.log(`> Haal on http://localhost:${port} (${dev ? 'dev' : 'production'})`));
