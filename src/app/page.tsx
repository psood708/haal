'use client';

import { useEffect, useRef, useState } from 'react';
import { LANGS, type Card, type Lang } from '@/lib/haal';
import { createPlayer, startMic } from '@/lib/audio';
import { DoctorCard, Token } from './DoctorCard';

type Line = { who: 'patient' | 'haal'; text: string };
type Phase = 'start' | 'live' | 'thinking' | 'card' | 'failed' | 'micBlocked' | 'liveDown';

// The fixed danger warning never depends on the AI. shortcut: uses the device's voice for the language; if it has none the banner still shows.
function speak(text: string, bcp: string) {
  const synth = window.speechSynthesis;
  if (!synth) return;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = bcp;
  u.rate = 0.9;
  const voice = synth.getVoices().find((v) => v.lang === bcp);
  if (voice) u.voice = voice;
  synth.speak(u);
}

// Loudest sample in a 100 ms chunk, 0..1. Drives the "your voice is reaching Haal" meter.
function peak(pcm: ArrayBuffer) {
  const a = new Int16Array(pcm);
  let m = 0;
  for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i]));
  return m / 0x8000;
}

export default function Home() {
  const [phase, setPhase] = useState<Phase>('start');
  const [lang, setLang] = useState<Lang>('hi');
  const [card, setCard] = useState<Card | null>(null);
  const [danger, setDanger] = useState<string | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [transcript, setTranscript] = useState('');
  const [token, setToken] = useState('');
  const [level, setLevel] = useState(0);
  const ws = useRef<WebSocket | null>(null);
  const stopMic = useRef<() => void>(undefined);
  const muted = useRef(false);
  const [kiosk, setKiosk] = useState<string | null>(null); // null until read from storage
  const L = LANGS[lang];

  // Staff set up a device once with /?k=<KIOSK_KEY>; the key is kept on the device and taken out of the address bar.
  useEffect(() => {
    const k = new URLSearchParams(location.search).get('k');
    if (k) { localStorage.setItem('haal-kiosk', k); history.replaceState(null, '', '/'); }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage only exists after hydration
    setKiosk(localStorage.getItem('haal-kiosk') ?? '');
  }, []);

  useEffect(() => () => { stopMic.current?.(); ws.current?.close(); }, []);
  useEffect(() => { window.speechSynthesis?.getVoices(); }, []); // starts async voice loading early

  // Consecutive chunks from the same speaker join into one line.
  const addLine = (who: Line['who'], text: string) =>
    setLines((ls) => (ls.at(-1)?.who === who ? [...ls.slice(0, -1), { who, text: ls.at(-1)!.text + text }] : [...ls, { who, text }]));

  function liveDown() {
    stopMic.current?.();
    setPhase((p) => (p === 'live' || p === 'thinking' ? 'liveDown' : p));
  }

  async function startLive(code: Lang) {
    setLang(code);
    setPhase('live');
    const player = createPlayer(); // created inside the tap, or mobile browsers stay silent
    let sock: WebSocket | null = null;
    try {
      stopMic.current = await startMic((pcm) => {
        setLevel(peak(pcm));
        if (sock?.readyState === WebSocket.OPEN) sock.send(pcm);
      });
    } catch {
      player.close();
      return setPhase('micBlocked');
    }
    player.resume();
    sock = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${process.env.NEXT_PUBLIC_LIVE_HOST || location.host}/live?lang=${code}&k=${encodeURIComponent(kiosk ?? '')}`);
    sock.binaryType = 'arraybuffer';
    ws.current = sock;
    sock.onerror = liveDown;
    sock.onclose = liveDown; // server restart, deploy or 10-min cap: no message arrives, so the close itself must end 'listening'
    sock.onmessage = (e) => {
      if (typeof e.data !== 'string') { if (!muted.current) player.play(e.data); return; }
      const m = JSON.parse(e.data);
      switch (m.type) {
        case 'visit': return setToken(m.id);
        case 'heard': setTranscript((t) => t + m.text); return addLine('patient', m.text);
        case 'said': return addLine('haal', m.text);
        case 'interrupted': return player.stop();
        case 'danger':
          player.stop();
          muted.current = true;
          setDanger(m.phrase);
          speak(LANGS[code].danger, LANGS[code].bcp);
          setTimeout(() => { muted.current = false; }, 8000); // let the fixed warning finish before Haal talks again
          return;
        case 'thinking': stopMic.current?.(); return setPhase('thinking');
        case 'card':
          setCard(m.card);
          setPhase('card');
          setTimeout(() => sock?.close(), 8000); // let Haal finish its last sentence
          return;
        case 'failed': setTranscript(m.transcript); sock?.close(); return setPhase('failed');
        case 'live_error': case 'live_closed': return liveDown();
      }
    };
  }

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-5 py-6 text-2xl text-ink sm:px-8">
      <header className="border-b border-line pb-4">
        <h1 className="text-4xl font-semibold text-teal-800">हाल <span className="font-normal text-ink-3">· Haal</span></h1>
        <p className="mt-1 text-base text-ink-2">Tell your doctor everything, in your own language</p>
      </header>

      {danger && (
        <div role="alert" className="flex gap-4 rounded-2xl bg-red-700 p-5 text-white">
          <AlertIcon />
          <div>
            <p className="font-semibold" lang={lang}>{L.danger}</p>
            <p className="mt-1 text-lg text-white/90">Possible emergency sign mentioned: “{danger}”. Tell the doctor now.</p>
          </div>
        </div>
      )}

      {phase === 'start' && kiosk === '' && (
        <p role="alert" className="rounded-2xl bg-amber-50 p-5 text-amber-950 ring-1 ring-amber-200">
          This device is not set up for Haal yet. Ask clinic staff to open the setup link on it.
        </p>
      )}

      {phase === 'start' && kiosk && (
        <section aria-labelledby="pick" className="flex flex-1 flex-col justify-center gap-4 py-4">
          <h2 id="pick" className="text-lg text-ink-2"><span lang="hi">अपनी भाषा चुनें</span> · Choose your language</h2>
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
            {(Object.keys(LANGS) as Lang[]).map((code) => (
              <button key={code} lang={code} onClick={() => startLive(code)} className={TILE}>
                <span className="flex flex-col">
                  <span className="text-3xl font-semibold leading-tight text-ink sm:text-4xl">{LANGS[code].name}</span>
                  <span className="text-sm text-ink-3" lang="en">{code === 'en' ? '\u00a0' : LANGS[code].english}</span>
                </span>
                <span className="inline-flex shrink-0 sm:mt-4 items-center gap-2 rounded-full sm:self-start bg-teal-700 py-2 pl-3 pr-4 text-base font-medium text-white transition-colors duration-150 group-hover:bg-teal-800">
                  <MicIcon />{LANGS[code].start}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {phase === 'live' && (
        <section className="flex flex-1 flex-col gap-4" lang={lang}>
          <div className="flex items-center gap-4 rounded-2xl bg-card p-5 ring-1 ring-line">
            <Meter level={level} />
            <p className="flex-1 font-medium text-teal-900">{L.listening}</p>
            {token && <span className="text-base"><Token id={token} /></span>}
          </div>
          <ol aria-live="polite" className="flex flex-col gap-3">
            {lines.slice(-4).map((l, i) => (
              <li key={i} className={`max-w-[85%] rounded-2xl p-4 leading-snug ${l.who === 'haal' ? 'self-start bg-card ring-1 ring-line' : 'self-end bg-raised'}`}>{l.text}</li>
            ))}
          </ol>
          <button onClick={() => ws.current?.send(JSON.stringify({ type: 'end' }))} className={`mt-auto self-end ${PRIMARY}`}>
            {L.done}
          </button>
        </section>
      )}

      {phase === 'thinking' && (
        <div role="status" className="flex flex-1 flex-col items-center justify-center gap-4 py-16 text-teal-800">
          <span className="haal-bars" aria-hidden><span /><span /><span /></span>
          <p className="text-3xl" lang={lang}>{L.thinking}</p>
        </div>
      )}

      {phase === 'card' && card && (
        <>
          {token && <p className="text-xl text-ink-2" lang={lang}>{L.sent} · sent to the doctor</p>}
          <DoctorCard card={card} token={token || undefined} />
        </>
      )}

      {phase === 'failed' && (
        <section className="flex flex-col gap-4">
          <p className="font-medium">Summary unavailable — patient&apos;s own words</p>
          <p className="whitespace-pre-wrap rounded-2xl bg-card p-5 text-3xl leading-snug ring-1 ring-line" lang={lang}>{transcript}</p>
        </section>
      )}

      {(phase === 'micBlocked' || phase === 'liveDown') && (
        <p role="alert" lang={lang} className="rounded-2xl bg-amber-50 p-5 text-amber-950 ring-1 ring-amber-200">
          {phase === 'micBlocked' ? L.micBlocked : L.liveDown}
        </p>
      )}

      {phase !== 'start' && phase !== 'live' && phase !== 'thinking' && (
        <button onClick={() => window.location.reload()} lang={lang} className={`self-start ${phase === 'card' || phase === 'failed' ? LINK : PRIMARY}`}>
          {phase === 'card' || phase === 'failed' ? L.newPatient : L.retry}
        </button>
      )}

      <footer className="mt-auto border-t border-line pt-4 text-base text-ink-2">Haal does not diagnose or give medical advice</footer>
    </main>
  );
}

// Phones: one row per language. Wider: signboard cards. Each tile is a signboard: the language in its own script is what the patient recognises; one teal pill says "tap to talk".
const TILE = 'group flex items-center justify-between gap-3 rounded-2xl bg-card p-4 sm:flex-col sm:items-start sm:justify-start sm:p-5 text-left ring-1 ring-line shadow-[0_1px_2px_rgb(31_27_22/0.06)] transition-[box-shadow,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:shadow-[0_6px_18px_rgb(31_27_22/0.1)] hover:ring-teal-700/40 active:scale-[0.98] focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-teal-600';
const PRIMARY = 'rounded-xl bg-teal-700 px-8 py-4 font-medium text-white transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-teal-800 active:scale-[0.98] focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-teal-300';
const LINK = 'rounded-lg px-2 py-1 text-lg text-teal-800 underline underline-offset-4 transition-colors duration-150 hover:bg-teal-700/5 focus-visible:outline-4 focus-visible:outline-teal-300';

// Five bars that rise with the mic level, so the patient sees their voice is being picked up.
function Meter({ level }: { level: number }) {
  const v = Math.min(1, Math.sqrt(level) * 1.4); // sqrt: quiet speech still moves the bars
  return (
    <span aria-hidden className="flex h-8 w-12 shrink-0 items-center gap-1">
      {[0.5, 0.8, 1, 0.8, 0.5].map((w, i) => (
        <span key={i} className="w-1.5 rounded-full bg-teal-600 transition-[height] duration-100" style={{ height: `${Math.max(15, v * w * 100)}%` }} />
      ))}
    </span>
  );
}

// Line icons (lucide paths), sized for the patient screen.
function MicIcon() {
  return (
    <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /><line x1="12" x2="12" y1="19" y2="22" />
    </svg>
  );
}

function AlertIcon() {
  return (
    <svg aria-hidden width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
      <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" />
    </svg>
  );
}
