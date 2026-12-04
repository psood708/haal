'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { checkDanger, confirmMedicines, decideAnswer, isEndOfStory, isOnlyEnding, type Card } from '@/lib/haal';
import { createPlayer, startMic } from '@/lib/audio';
import { DoctorCard } from './DoctorCard';

// Wait for input to settle so letter-by-letter typing (keyboard, or Flow typing per character) doesn't trigger early.
const SETTLE_MS = 800;

// Spoken lines are in Devanagari: hi-IN voices mispronounce Hinglish written in Latin letters.
const SAY = {
  greet: 'नमस्ते, मैं हाल हूँ। बताइए, क्या तकलीफ़ है? जो याद है, सब बोलिए। आख़िर में "बस" कहिए।',
  notHeard: 'ठीक से सुनाई नहीं दिया। माइक के पास आकर दोबारा बोलिए।',
  someoneElse: 'क्या कोई और आपकी तरफ़ से बोल सकता है?',
  danger: 'यह ज़रूरी हो सकता है। अभी डॉक्टर को बताइए, या एक सौ आठ या एक सौ बारह पर कॉल कीजिए।',
  whatWrong: 'क्या ग़लत है? बताइए।',
  askAgain: 'माफ़ कीजिए, हाँ या नहीं में बताइए।',
  ready: 'आपकी पर्ची तैयार है। डॉक्टर को यह स्क्रीन दिखाइए।',
  failed: 'पर्ची अभी नहीं बन पाई, पर आपकी बात सेव है। डॉक्टर को यह दिखाइए।',
  liveDown: 'आवाज़ वाला सहायक अभी नहीं चल रहा। आप बोलकर या लिखकर बताइए।',
};

type Line = { who: 'patient' | 'haal'; text: string };

type Phase = 'start' | 'live' | 'story' | 'thinking' | 'readback' | 'correction' | 'card' | 'fallback';

function speak(text: string): Promise<void> {
  const synth = window.speechSynthesis;
  if (!synth) return Promise.resolve();
  synth.cancel();
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'hi-IN';
    u.rate = 0.9;
    const voices = synth.getVoices();
    const voice = voices.find((v) => v.lang === 'hi-IN') ?? voices.find((v) => v.lang.startsWith('hi'));
    if (voice) u.voice = voice;
    // Some browsers never fire 'end'; never leave the patient stuck behind a silent "speaking" state.
    const timer = setTimeout(resolve, Math.max(4000, text.length * 120));
    u.onend = u.onerror = () => { clearTimeout(timer); resolve(); };
    synth.speak(u);
  });
}

async function summarize(transcript: string, correction?: string): Promise<{ card?: Card; reason?: string }> {
  try {
    const res = await fetch('/api/summarize', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ transcript, correction }),
      signal: AbortSignal.timeout(20000),
    });
    const data = await res.json();
    return data.ok ? { card: data.card } : { reason: data.reason };
  } catch {
    return { reason: 'network' };
  }
}

export default function Home() {
  const [phase, setPhase] = useState<Phase>('start');
  const [story, setStory] = useState('');
  const [answer, setAnswer] = useState('');
  const [card, setCard] = useState<Card | null>(null);
  const [danger, setDanger] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [misses, setMisses] = useState(0);
  const [askedAgain, setAskedAgain] = useState(false);
  const [failReason, setFailReason] = useState<string>();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const settleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const dangerSpeech = useRef<Promise<void>>(Promise.resolve());
  const [lines, setLines] = useState<Line[]>([]);
  const [token, setToken] = useState('');
  const ws = useRef<WebSocket | null>(null);
  const stopMic = useRef<() => void>(undefined);
  const muted = useRef(false);

  useEffect(() => () => { stopMic.current?.(); ws.current?.close(); }, []);

  // Consecutive chunks from the same speaker join into one line.
  const addLine = (who: Line['who'], text: string) =>
    setLines((ls) => (ls.at(-1)?.who === who ? [...ls.slice(0, -1), { who, text: ls.at(-1)!.text + text }] : [...ls, { who, text }]));

  function liveDown() {
    stopMic.current?.();
    setPhase((p) => (p === 'live' ? 'story' : p));
    say(SAY.liveDown);
  }

  async function startLive() {
    setPhase('live');
    const player = createPlayer();
    await player.resume(); // must start inside the tap, or mobile browsers stay silent
    const sock = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/live`);
    sock.binaryType = 'arraybuffer';
    ws.current = sock;
    sock.onopen = async () => {
      try {
        stopMic.current = await startMic((pcm) => sock.readyState === WebSocket.OPEN && sock.send(pcm));
      } catch {
        sock.close();
        liveDown(); // mic blocked: fall back to typing/Flow
      }
    };
    sock.onerror = liveDown;
    sock.onmessage = (e) => {
      if (typeof e.data !== 'string') { if (!muted.current) player.play(e.data); return; }
      const m = JSON.parse(e.data);
      switch (m.type) {
        case 'visit': return setToken(m.id.slice(-4).toUpperCase());
        case 'heard': setStory((s) => s + m.text); return addLine('patient', m.text);
        case 'said': return addLine('haal', m.text);
        case 'interrupted': return player.stop();
        case 'danger':
          player.stop();
          muted.current = true;
          setDanger(m.phrase);
          dangerSpeech.current = say(SAY.danger).then(() => { muted.current = false; });
          return;
        case 'thinking': stopMic.current?.(); return setPhase('thinking');
        case 'card':
          setCard(m.card);
          setPhase('card');
          setTimeout(() => sock.close(), 8000); // let Haal finish its last sentence
          return;
        case 'failed': setStory(m.transcript); sock.close(); return void fail('ai_failed');
        case 'live_error': case 'live_closed': return liveDown();
      }
    };
  }

  function afterSettle(action: () => void) {
    clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(action, SETTLE_MS);
  }

  const say = useCallback(async (text: string) => {
    setSpeaking(true);
    await speak(text);
    setSpeaking(false);
  }, []);

  useEffect(() => { window.speechSynthesis?.getVoices(); }, []); // starts async voice loading early

  // Keep the box focused so Flow types into it.
  useEffect(() => { if (!speaking) inputRef.current?.focus(); }, [speaking, phase]);

  // Nothing heard after 8s: prompt once, then suggest someone else speaks, then wait.
  useEffect(() => {
    if (phase !== 'story' || speaking || story.trim() || misses >= 2) return;
    const id = setTimeout(() => {
      setMisses(misses + 1);
      say(misses === 0 ? SAY.notHeard : SAY.someoneElse);
    }, 8000);
    return () => clearTimeout(id);
  }, [phase, speaking, story, misses, say]);

  async function fail(reason?: string) {
    setFailReason(reason);
    setPhase('fallback');
    await say(SAY.failed);
  }

  async function finish(next: Card) {
    setCard(next);
    setPhase('card');
    await say(SAY.ready);
  }

  async function submitStory(text: string) {
    if (isOnlyEnding(text)) {
      setStory('');
      return say(SAY.notHeard);
    }
    setPhase('thinking');
    const { card: result, reason } = await summarize(text);
    await dangerSpeech.current; // never cut off the danger warning
    if (!result) return fail(reason);
    setCard(result);
    setPhase('readback');
    await say(result.readback);
  }

  async function correct(text: string) {
    setPhase('thinking');
    const { card: result, reason } = await summarize(story, text);
    return result ? finish(result) : fail(reason);
  }

  // Checked instantly on every input, story or answer — no settle delay for safety.
  function warnIfDanger(value: string) {
    const hit = danger ? null : checkDanger(value);
    if (!hit) return;
    setDanger(hit);
    dangerSpeech.current = say(SAY.danger);
  }

  function onStoryChange(value: string) {
    setStory(value);
    warnIfDanger(value);
    afterSettle(() => { if (isEndOfStory(value)) submitStory(value); });
  }

  function onAnswerChange(value: string) {
    setAnswer(value);
    warnIfDanger(value);
    if (!value.trim() || !card || (phase !== 'readback' && phase !== 'correction')) return clearTimeout(settleTimer.current);
    afterSettle(() => handleAnswer(value, card, phase));
  }

  async function handleAnswer(value: string, current: Card, at: 'readback' | 'correction') {
    await dangerSpeech.current;
    switch (decideAnswer(value, at, askedAgain)) {
      case 'confirm':
        return finish(confirmMedicines(current, story));
      case 'correct':
        return correct(value);
      case 'askWhatWrong':
        setAnswer('');
        setPhase('correction');
        return say(SAY.whatWrong);
      case 'askAgain':
        setAskedAgain(true);
        setAnswer('');
        return say(SAY.askAgain);
      case 'finish':
        return finish(current);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-5 py-6 text-2xl text-stone-900 sm:px-8">
      <header className="flex items-baseline justify-between gap-4 border-b-2 border-stone-300 pb-4">
        <div>
          <h1 className="text-4xl font-extrabold tracking-tight text-teal-800">हाल <span className="text-stone-500">· Haal</span></h1>
          <p className="text-base text-stone-600">Tell your doctor everything, in your own language</p>
        </div>
        <Steps phase={phase} />
      </header>
      <p className="sr-only" aria-live="polite">{speaking ? 'Haal is speaking' : ''}</p>

      {danger && (
        <div role="alert" className="flex gap-4 rounded-2xl border-l-8 border-red-900 bg-red-700 p-5 text-white shadow-lg">
          <span aria-hidden className="text-4xl leading-none">⚠</span>
          <div>
            <p className="font-bold">अभी डॉक्टर को बताइए या 108 / 112 पर कॉल कीजिए।</p>
            <p className="mt-1 text-lg">Possible emergency sign mentioned: “{danger}”. Tell the doctor now.</p>
          </div>
        </div>
      )}

      {phase === 'start' && (
        <section className="flex flex-1 flex-col items-center justify-center gap-8 py-8 text-center">
          <button
            onClick={startLive}
            className="haal-pulse flex size-56 flex-col items-center justify-center gap-2 rounded-full bg-teal-700 text-white shadow-xl transition hover:bg-teal-800 focus-visible:outline-8 focus-visible:outline-offset-4 focus-visible:outline-teal-300"
          >
            <span aria-hidden className="text-6xl">🎤</span>
            <span className="text-4xl font-bold">शुरू करें</span>
            <span className="text-lg opacity-90">Start</span>
          </button>
          <p className="max-w-md text-xl text-stone-600">अपनी तकलीफ़ अपनी भाषा में बोलिए। डॉक्टर को साफ़ पर्ची मिलेगी।</p>
          <button onClick={() => { setPhase('story'); say(SAY.greet); }} className="text-lg text-teal-800 underline underline-offset-4">
            Type or use Wispr Flow instead
          </button>
        </section>
      )}

      {phase === 'live' && (
        <section className="flex flex-1 flex-col gap-5">
          <div className="flex items-center gap-4 rounded-2xl bg-teal-50 p-5 ring-1 ring-teal-200">
            <span className="haal-pulse inline-block size-6 shrink-0 rounded-full bg-teal-600" aria-hidden />
            <p className="font-semibold text-teal-900">बोलिए, हाल सुन रहा है · Haal is listening{token && <span className="ml-3 text-base font-normal text-stone-600">Token #{token}</span>}</p>
          </div>
          <ol aria-live="polite" className="flex flex-col gap-3">
            {lines.slice(-4).map((l, i) => (
              <li key={i} className={`max-w-[85%] rounded-2xl p-4 leading-snug shadow-sm ${l.who === 'haal' ? 'self-start bg-white ring-1 ring-stone-200' : 'self-end bg-orange-50 italic ring-1 ring-orange-200'}`}>{l.text}</li>
            ))}
          </ol>
          <button onClick={() => ws.current?.send(JSON.stringify({ type: 'end' }))} className="mt-auto self-end rounded-2xl bg-teal-700 px-8 py-4 font-bold text-white shadow-md transition hover:bg-teal-800 focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-teal-300">
            हो गया · Done
          </button>
        </section>
      )}

      {phase === 'story' && (
        <>
          <Prompt speaking={speaking} text="Flow से बोलिए, आख़िर में “बस” कहिए।" />
          <textarea
            ref={inputRef}
            aria-label="Patient's story"
            readOnly={speaking}
            value={story}
            onChange={(e) => onStoryChange(e.target.value)}
            rows={7}
            placeholder="यहाँ आपकी बात दिखेगी…"
            className="w-full rounded-2xl border-4 border-teal-700 bg-white p-5 text-stone-900 text-3xl leading-snug shadow-inner outline-none placeholder:text-stone-500 focus:border-teal-600 focus:ring-8 focus:ring-teal-200 read-only:border-stone-300 read-only:bg-stone-100"
          />
          <button onClick={() => { clearTimeout(settleTimer.current); submitStory(story); }} className="self-end rounded-2xl bg-teal-700 px-8 py-4 font-bold text-white shadow-md transition hover:bg-teal-800 focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-teal-300">
            हो गया · Done
          </button>
        </>
      )}

      {phase === 'thinking' && (
        <div role="status" className="flex flex-1 flex-col items-center justify-center gap-4 py-16 text-teal-800">
          <span className="haal-bars" aria-hidden><span /><span /><span /></span>
          <p className="text-3xl">समझ रहा हूँ…</p>
        </div>
      )}

      {(phase === 'readback' || phase === 'correction') && card && (
        <>
          <blockquote className="rounded-2xl border-l-8 border-teal-700 bg-white p-6 text-3xl leading-snug text-stone-900 shadow-md">
            {phase === 'readback' ? card.readback : SAY.whatWrong}
          </blockquote>
          <Prompt speaking={speaking} text={phase === 'readback' ? '“हाँ” या “नहीं” बोलिए।' : 'बताइए क्या ग़लत है।'} />
          <textarea
            ref={inputRef}
            aria-label="Patient's answer"
            readOnly={speaking}
            value={answer}
            onChange={(e) => onAnswerChange(e.target.value)}
            rows={2}
            className="w-full rounded-2xl border-4 border-teal-700 bg-white p-5 text-stone-900 text-3xl shadow-inner outline-none focus:ring-8 focus:ring-teal-200 read-only:border-stone-300 read-only:bg-stone-100"
          />
        </>
      )}

      {phase === 'card' && card && (
        <>
          {token && <p className="rounded-xl bg-teal-50 p-4 text-teal-900">Token #{token}: डॉक्टर के पास भेज दिया गया · sent to the doctor</p>}
          <DoctorCard card={card} />
        </>
      )}

      {phase === 'fallback' && (
        <section className="flex flex-col gap-4">
          {failReason === 'no_key' && (
            <p role="status" className="rounded-xl bg-amber-100 p-4 text-lg text-amber-950">
              AI key not set. Copy <code>.env.example</code> to <code>.env</code>, add <code>GOOGLE_GENERATIVE_AI_API_KEY</code>, and restart.
              The danger warning and this fallback work without a key.
            </p>
          )}
          <p className="font-bold">Summary unavailable — patient&apos;s own words:</p>
          <p className="whitespace-pre-wrap rounded-2xl border-2 border-stone-300 bg-white p-5 text-stone-900 text-3xl leading-snug shadow-sm">{story}</p>
          {answer && <p className="rounded-2xl border-2 border-stone-300 bg-white p-5 text-stone-900 text-3xl shadow-sm">Correction: {answer}</p>}
          <button onClick={() => submitStory(story)} className="self-start rounded-2xl bg-teal-700 px-8 py-4 font-bold text-white shadow-md transition hover:bg-teal-800 focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-teal-300">
            दोबारा कोशिश · Try again
          </button>
        </section>
      )}

      {(phase === 'card' || phase === 'fallback') && (
        <button onClick={() => window.location.reload()} className="self-start rounded-xl px-2 py-1 text-lg text-teal-800 underline underline-offset-4 hover:bg-teal-50 focus-visible:outline-4 focus-visible:outline-teal-300">
          नया मरीज़ · New patient
        </button>
      )}

      <footer className="mt-auto border-t border-stone-300 pt-3 text-base text-stone-600">Haal does not diagnose or give medical advice.</footer>
    </main>
  );
}

const STEPS = ['बोलिए', 'पक्का', 'पर्ची'];

// Where the patient is: speak → confirm → card.
function Steps({ phase }: { phase: Phase }) {
  const at = phase === 'start' || phase === 'story' || phase === 'live' ? 0 : phase === 'card' || phase === 'fallback' ? 2 : 1;
  return (
    <ol aria-label="Progress" className="flex shrink-0 gap-1.5 text-sm">
      {STEPS.map((s, i) => (
        <li key={s} aria-current={i === at ? 'step' : undefined}
          className={`rounded-full px-3 py-1 font-semibold ${i === at ? 'bg-teal-700 text-white' : i < at ? 'bg-teal-100 text-teal-900' : 'bg-stone-200 text-stone-700'}`}>
          {s}
        </li>
      ))}
    </ol>
  );
}

// Tells the patient whether to wait (Haal speaking) or talk now.
function Prompt({ speaking, text }: { speaking: boolean; text: string }) {
  return speaking ? (
    <p className="flex items-center gap-3 text-stone-600"><span className="haal-bars text-teal-700" aria-hidden><span /><span /><span /></span> हाल बोल रहा है… रुकिए</p>
  ) : (
    <p className="flex items-center gap-3 font-semibold text-teal-900"><span aria-hidden className="haal-pulse inline-block size-4 rounded-full bg-teal-600" /> {text}</p>
  );
}
