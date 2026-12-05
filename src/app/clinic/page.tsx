'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { Visit } from '@/lib/gcp';
import { DoctorCard, Token } from '../DoctorCard';
import { matchesVisit } from '@/lib/haal';

// Status as a quiet dot + label; only danger and "still talking" draw the eye.
function status(v: Visit): [string, string] {
  if (v.danger) return [`Danger: “${v.danger}” · staff alerted`, 'bg-red-600'];
  if (v.status === 'confirmed') return [`Recap ${v.telegramChats?.length ? 'sent to family' : 'ready'}`, 'bg-ink-3'];
  if (v.status === 'card') return v.card?.medicines.some((m) => !m.certain) ? ['Card ready · medicine unclear', 'bg-amber-500'] : ['Card ready', 'bg-teal-600'];
  if (v.status === 'confirming') return ['Sending recap…', 'bg-teal-600'];
  if (v.status === 'failed') return ['Summary failed · see words', 'bg-amber-500'];
  return ['Listening…', 'haal-pulse bg-teal-600'];
}

const FIELD = 'rounded-lg border border-ink/15 bg-card px-3 py-2 text-base font-normal text-ink outline-none transition-colors duration-150 focus:border-teal-700 focus:ring-4 focus:ring-teal-700/15';
const PRIMARY = 'rounded-lg bg-teal-700 px-5 py-3 text-lg font-medium text-white transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-teal-800 active:scale-[0.98] disabled:opacity-60 focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-teal-300';

export default function Clinic() {
  const [key, setKey] = useState('');
  const [visits, setVisits] = useState<Visit[] | null>(null);
  const [denied, setDenied] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [q, setQ] = useState('');

  // sessionStorage only exists after hydration, so read it in an effect.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setKey(sessionStorage.getItem('clinic-key') ?? ''); }, []);

  useEffect(() => {
    if (!key) return;
    let stop = false;
    const load = async () => {
      const res = await fetch('/api/visits', { headers: { 'x-clinic-key': key } }).catch(() => null);
      if (stop || !res) return;
      if (res.status === 401) { setDenied(true); sessionStorage.removeItem('clinic-key'); return setKey(''); }
      const data = await res.json();
      if (data.ok) setVisits(data.visits);
    };
    load();
    const id = setInterval(load, 3000); // shortcut: polling, switch to Firestore listeners if the queue gets busy
    return () => { stop = true; clearInterval(id); };
  }, [key]);

  if (!key) {
    return (
      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 p-8 text-ink">
        <h1 className="text-2xl font-semibold text-teal-800">Haal clinic</h1>
        <form className="flex flex-col gap-3" onSubmit={(e) => {
          e.preventDefault();
          const v = new FormData(e.currentTarget).get('key') as string;
          sessionStorage.setItem('clinic-key', v); setDenied(false); setKey(v);
        }}>
          <label className="text-base font-medium text-ink-2" htmlFor="key">Clinic passcode</label>
          <input id="key" name="key" type="password" required className={`${FIELD} text-lg`} />
          {denied && <p role="alert" className="text-base text-red-700">Wrong passcode</p>}
          <button className={PRIMARY}>Open queue</button>
        </form>
      </main>
    );
  }

  const open = visits?.find((v) => v.id === openId);
  const needle = q.trim().toLowerCase();
  const shown = needle ? visits?.filter((v) => matchesVisit(v, needle)) : visits;
  const alerts = visits?.filter((v) => v.danger && v.status !== 'confirmed').length ?? 0;
  const unclear = visits?.filter((v) => v.status === 'card' && v.card?.medicines.some((m) => !m.certain)).length ?? 0;

  return (
    <main className="mx-auto grid w-full max-w-6xl flex-1 gap-8 p-6 text-ink lg:grid-cols-[20rem_1fr]">
      <aside className="flex min-w-0 flex-col gap-4">
        <h1 className="text-xl font-semibold text-teal-800">Haal clinic agent <span className="font-normal text-ink-3">· OPD queue</span></h1>
        {alerts > 0 && <p role="alert" className="rounded-lg bg-red-700 px-3 py-2 font-medium text-white">{alerts} patient{alerts > 1 ? 's' : ''} with danger signs</p>}
        {visits === null && <p className="text-ink-3">Loading…</p>}
        {visits?.length === 0 && <p className="text-ink-2">No patients yet. Open Haal on a phone and tap Start.</p>}
        {!!visits?.length && (
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search patients"
            placeholder="Search name, token, complaint, medicine" className={`${FIELD} placeholder:text-ink-3`} />
        )}
        {needle && shown?.length === 0 && <p className="text-ink-2">No patient matches “{q}”.</p>}
        {/* 10 rows of h-16 + gap-1, then the list scrolls */}
        <ul className="flex max-h-[42.25rem] flex-col gap-1 overflow-y-auto">
          {shown?.map((v) => {
            const [label, dot] = status(v);
            return (
              <li key={v.id}>
                <button onClick={() => setOpenId(v.id)} aria-current={v.id === openId}
                  className={`flex h-16 w-full flex-col justify-center gap-1 rounded-lg px-3 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-teal-700 ${v.id === openId ? 'bg-card shadow-[0_1px_2px_rgb(0_0_0/0.05)] ring-1 ring-line' : 'hover:bg-raised/60'}`}>
                  <span className="flex items-center gap-2 truncate font-medium"><Token id={v.id} /> {[v.patientName, v.card?.mainComplaint].filter(Boolean).join(' · ')}</span>
                  <span className={`flex items-center gap-2 truncate text-sm ${v.danger ? 'text-red-700' : 'text-ink-2'}`}>
                    <span aria-hidden className={`size-2 shrink-0 rounded-full ${dot}`} />{label}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="mt-auto border-t border-line pt-3 text-sm tabular-nums text-ink-2">
          Agent inbox: {unclear} medicine{unclear === 1 ? '' : 's'} marked unclear · {visits?.reduce((n, v) => n + (v.delivery?.scheduled ?? 0), 0) ?? 0} reminders scheduled · {visits?.filter((v) => v.delivery?.fhirId).length ?? 0} FHIR filings
        </p>
      </aside>
      <section>{open ? <VisitPanel key={open.id} visit={open} clinicKey={key} /> : <p className="pt-1 text-ink-3">Select a patient</p>}</section>
    </main>
  );
}

function VisitPanel({ visit, clinicKey }: { visit: Visit; clinicKey: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function confirm(form: FormData) {
    setBusy(true); setError('');
    const res = await fetch(`/api/visits/${visit.id}/confirm`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-clinic-key': clinicKey },
      body: JSON.stringify(Object.fromEntries(form)),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setBusy(false);
    if (!data?.ok) setError({ recap_mismatch: `Recap mentioned doses not in your advice (${data?.invented?.join(', ')}). Nothing was sent. Rephrase and try again.`, bad_abha: 'ABHA number must be 14 digits' }[data?.reason as string] ?? `Could not confirm (${data?.reason ?? 'network'})`);
  }

  return (
    <div className="flex flex-col gap-6">
      {visit.danger && <p role="alert" className="rounded-xl bg-red-700 p-4 text-lg font-medium text-white">Danger sign mentioned: “{visit.danger}”. Patient was told to alert staff / call 108-112.</p>}
      {visit.card ? <DoctorCard card={visit.card} token={visit.id} /> : <p className="rounded-xl bg-raised p-4 text-ink-2">{visit.status === 'listening' ? 'Patient is still talking to Haal…' : 'No card'}</p>}
      {visit.transcript && (
        <details className="rounded-xl bg-card px-5 py-4 ring-1 ring-line">
          <summary className="cursor-pointer font-medium">Patient&apos;s own words</summary>
          <p className="mt-3 whitespace-pre-wrap text-ink-2">{visit.transcript}</p>
        </details>
      )}
      {visit.status === 'confirmed' ? (
        <div className="flex flex-col gap-3 rounded-2xl bg-card p-6 ring-1 ring-line">
          <h2 className="text-xl font-medium">Recap sent</h2>
          <p className="text-lg" lang={visit.lang ?? 'hi'}>{visit.recap?.recapText}</p>
          <ul className="list-disc pl-6">{visit.recap?.todo.map((t) => <li key={t}>{t}</li>)}</ul>
          <RecapQR id={visit.id} />
          <p className="border-t border-line pt-3 text-sm tabular-nums text-ink-2">
            Telegram: {visit.telegramChats?.length ?? 0} joined · FHIR: {visit.delivery?.fhirId || 'not filed'} · Reminders: {visit.delivery?.reminders ?? 0}/{visit.delivery?.scheduled ?? 0} sent ·{' '}
            <a className="text-teal-800 underline underline-offset-4" href={`/v/${visit.id}`} target="_blank">patient recap page</a>
          </p>
        </div>
      ) : visit.card && (
        <form action={confirm} className="flex flex-col gap-4 rounded-2xl bg-card p-6 ring-1 ring-line">
          <h2 className="text-xl font-medium">Your advice</h2>
          <textarea name="advice" required rows={4} placeholder="e.g. Paracetamol 650 mg three times a day for 3 days. CBC blood test tomorrow morning. Review in 5 days." className={`${FIELD} text-lg placeholder:text-ink-3`} />
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm font-medium text-ink-2">Patient name<input name="patientName" className={FIELD} /></label>
            <label className="flex flex-col gap-1 text-sm font-medium text-ink-2">ABHA number<input name="abhaId" inputMode="numeric" placeholder="14 digits" className={FIELD} /></label>
          </div>
          {error && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-amber-950 ring-1 ring-amber-200">{error}</p>}
          <button disabled={busy} className={`self-start ${PRIMARY}`}>
            {busy ? 'Sending…' : 'Confirm advice · send recap'}
          </button>
          <p className="text-sm text-ink-2">Nothing goes to the patient or family until you confirm. Haal only rephrases your advice; it never adds medicines.</p>
        </form>
      )}
    </div>
  );
}

// Family scans this to open the recap (voice note + Telegram reminders). Generated in the browser: the link never goes to a third party.
function RecapQR({ id }: { id: string }) {
  const [svg, setSvg] = useState('');
  useEffect(() => { QRCode.toString(`${location.origin}/v/${id}`, { type: 'svg', margin: 1 }).then(setSvg).catch(() => setSvg('')); }, [id]);
  if (!svg) return null;
  return (
    <figure className="flex items-center gap-4 border-t border-line pt-3">
      {/* svg comes from the qrcode library, not from user input */}
      <div role="img" aria-label="QR code for the family recap page" className="size-40 shrink-0 bg-white" dangerouslySetInnerHTML={{ __html: svg }} />
      <figcaption className="text-base text-ink-2">Show this to the family: scan for the recap, voice note and reminders on Telegram.</figcaption>
    </figure>
  );
}
