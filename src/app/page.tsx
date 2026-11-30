'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { checkDanger, confirmMedicines, decideAnswer, isEndOfStory, isOnlyEnding, type Card } from '@/lib/haal';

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
};

type Phase = 'start' | 'story' | 'thinking' | 'readback' | 'correction' | 'card' | 'fallback';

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
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 p-6 text-2xl">
      <h1 className="text-4xl font-bold">हाल · Haal</h1>
      <p className="sr-only" aria-live="polite">{speaking ? 'Haal is speaking' : ''}</p>

      {danger && (
        <div role="alert" className="rounded-xl bg-red-700 p-5 font-bold text-white">
          ⚠ अभी डॉक्टर को बताइए या 108 / 112 पर कॉल कीजिए।
          <div className="mt-1 text-lg font-normal">Possible emergency sign mentioned: “{danger}”. Tell the doctor now.</div>
        </div>
      )}

      {phase === 'start' && (
        <button
          onClick={() => { setPhase('story'); say(SAY.greet); }}
          className="rounded-full bg-emerald-700 px-8 py-16 text-4xl font-bold text-white focus:outline-4 focus:outline-emerald-300"
        >
          🎤 शुरू करें · Start
        </button>
      )}

      {phase === 'story' && (
        <>
          <p>{speaking ? '🔊 हाल बोल रहा है…' : '🎤 Flow से बोलिए, आख़िर में “बस” कहिए।'}</p>
          <textarea
            ref={inputRef}
            aria-label="Patient's story"
            readOnly={speaking}
            value={story}
            onChange={(e) => onStoryChange(e.target.value)}
            rows={8}
            className="w-full rounded-xl border-4 border-emerald-700 p-4 text-3xl"
          />
          <button onClick={() => { clearTimeout(settleTimer.current); submitStory(story); }} className="self-end rounded-xl bg-emerald-700 px-6 py-3 font-bold text-white">
            हो गया · Done
          </button>
        </>
      )}

      {phase === 'thinking' && <p className="text-3xl">⏳ समझ रहा हूँ…</p>}

      {(phase === 'readback' || phase === 'correction') && card && (
        <>
          <p className="rounded-xl bg-emerald-50 p-4 text-3xl text-emerald-950">
            🔊 {phase === 'readback' ? card.readback : SAY.whatWrong}
          </p>
          <p>{speaking ? '🔊 हाल बोल रहा है…' : phase === 'readback' ? '🎤 “हाँ” या “नहीं” बोलिए।' : '🎤 बताइए क्या ग़लत है।'}</p>
          <textarea
            ref={inputRef}
            aria-label="Patient's answer"
            readOnly={speaking}
            value={answer}
            onChange={(e) => onAnswerChange(e.target.value)}
            rows={2}
            className="w-full rounded-xl border-4 border-emerald-700 p-4 text-3xl"
          />
        </>
      )}

      {phase === 'card' && card && <DoctorCard card={card} />}

      {phase === 'fallback' && (
        <section className="flex flex-col gap-4">
          {failReason === 'no_key' && (
            <p role="status" className="rounded-xl bg-amber-100 p-4 text-lg text-amber-950">
              AI key not set. Copy <code>.env.example</code> to <code>.env</code>, add <code>GOOGLE_GENERATIVE_AI_API_KEY</code>, and restart.
              The danger warning and this fallback work without a key.
            </p>
          )}
          <p className="font-bold">Summary unavailable — patient&apos;s own words:</p>
          <p className="whitespace-pre-wrap rounded-xl border-4 border-zinc-400 p-4 text-3xl">{story}</p>
          {answer && <p className="rounded-xl border-4 border-zinc-400 p-4 text-3xl">Correction: {answer}</p>}
          <button onClick={() => submitStory(story)} className="self-start rounded-xl bg-emerald-700 px-6 py-3 font-bold text-white">
            दोबारा कोशिश · Try again
          </button>
        </section>
      )}

      {(phase === 'card' || phase === 'fallback') && (
        <button onClick={() => window.location.reload()} className="self-start text-lg underline">
          नया मरीज़ · New patient
        </button>
      )}

      <footer className="mt-auto text-base text-zinc-500">Haal does not give medical advice.</footer>
    </main>
  );
}

function DoctorCard({ card }: { card: Card }) {
  const rows: [string, ReactNode][] = [
    ['Main complaint', card.mainComplaint],
    ['Started', card.onset],
    ['Severity', card.severity == null ? null : `${card.severity}/10`],
    ['Timeline', card.timeline.length ? <ul className="list-disc pl-6">{card.timeline.map((t) => <li key={t}>{t}</li>)}</ul> : null],
    ['Medicines', card.medicines.length ? (
      <ul className="list-disc pl-6">
        {card.medicines.map((m) => (
          <li key={m.originalWords + m.name}>
            {m.certain ? '' : '? '}{m.name}{m.dose ? `, ${m.dose}` : ''}{m.frequency ? `, ${m.frequency}` : ''}
            {!m.certain && <span className="text-amber-700"> — Unclear, patient said “{m.originalWords}”</span>}
          </li>
        ))}
      </ul>
    ) : null],
    ['Allergies', card.allergies],
    ['Patient asks', card.questionsForDoctor.length ? <ol className="list-decimal pl-6">{card.questionsForDoctor.map((q) => <li key={q}>{q}</li>)}</ol> : null],
  ];
  return (
    <section aria-label="Doctor summary" className="rounded-xl border-4 border-zinc-800 p-5 text-xl" lang="en">
      <h2 className="mb-3 text-2xl font-bold">Patient summary (for doctor)</h2>
      <dl className="grid grid-cols-[10rem_1fr] gap-x-4 gap-y-3">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="font-bold">{label}</dt>
            <dd>{value ?? <span className="text-zinc-500">Not mentioned</span>}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
