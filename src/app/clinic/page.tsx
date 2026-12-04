'use client';

import { useEffect, useState } from 'react';
import type { Visit } from '@/lib/gcp';
import { DoctorCard } from '../DoctorCard';

const token = (id: string) => `#${id.slice(-4).toUpperCase()}`;

function chip(v: Visit): [string, string] {
  if (v.danger) return [`Danger: “${v.danger}” · staff alerted`, 'bg-red-100 text-red-900 ring-red-300'];
  if (v.status === 'confirmed') return [`Recap ${v.delivery?.whatsapp === 'sent' ? 'sent to family' : 'ready'}`, 'bg-purple-100 text-purple-900 ring-purple-300'];
  if (v.status === 'card') return [v.card?.medicines.some((m) => !m.certain) ? 'Card ready · medicine unclear' : 'Card ready', 'bg-teal-100 text-teal-900 ring-teal-300'];
  if (v.status === 'failed') return ['Summary failed · see words', 'bg-amber-100 text-amber-900 ring-amber-300'];
  return ['Listening…', 'bg-orange-100 text-orange-900 ring-orange-300'];
}

export default function Clinic() {
  const [key, setKey] = useState('');
  const [visits, setVisits] = useState<Visit[] | null>(null);
  const [denied, setDenied] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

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
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 p-8 text-stone-900">
        <h1 className="text-3xl font-extrabold text-teal-800">Haal clinic</h1>
        <form className="flex flex-col gap-3" onSubmit={(e) => {
          e.preventDefault();
          const v = new FormData(e.currentTarget).get('key') as string;
          sessionStorage.setItem('clinic-key', v); setDenied(false); setKey(v);
        }}>
          <label className="text-lg font-semibold" htmlFor="key">Clinic passcode</label>
          <input id="key" name="key" type="password" required className="rounded-xl border-2 border-stone-300 p-3 text-xl" />
          {denied && <p role="alert" className="text-red-800">Wrong passcode.</p>}
          <button className="rounded-xl bg-teal-700 p-3 text-xl font-bold text-white">Open queue</button>
        </form>
      </main>
    );
  }

  const open = visits?.find((v) => v.id === openId);
  const alerts = visits?.filter((v) => v.danger && v.status !== 'confirmed').length ?? 0;
  const unclear = visits?.filter((v) => v.status === 'card' && v.card?.medicines.some((m) => !m.certain)).length ?? 0;

  return (
    <main className="mx-auto grid w-full max-w-6xl flex-1 gap-6 p-6 text-stone-900 lg:grid-cols-[22rem_1fr]">
      <aside className="flex flex-col gap-3">
        <h1 className="text-2xl font-extrabold text-teal-800">Haal clinic agent · OPD queue</h1>
        {alerts > 0 && <p role="alert" className="rounded-xl bg-red-700 p-3 font-bold text-white">⚠ {alerts} patient{alerts > 1 ? 's' : ''} with danger signs</p>}
        {visits === null && <p className="text-stone-600">Loading…</p>}
        {visits?.length === 0 && <p className="text-stone-600">No patients yet. Open Haal on a phone and tap Start.</p>}
        <ul className="flex flex-col gap-2">
          {visits?.map((v) => {
            const [label, cls] = chip(v);
            return (
              <li key={v.id}>
                <button onClick={() => setOpenId(v.id)} aria-current={v.id === openId}
                  className={`w-full rounded-xl p-3 text-left ring-1 ${cls} ${v.id === openId ? 'outline-4 outline-teal-600' : ''}`}>
                  <span className="font-bold">{token(v.id)} {v.patientName}</span>
                  <span className="block text-sm">{label}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="mt-auto rounded-xl bg-stone-100 p-3 text-sm text-stone-700">
          Agent inbox: {unclear} medicine{unclear === 1 ? '' : 's'} marked unclear · {visits?.reduce((n, v) => n + (v.delivery?.scheduled ?? 0), 0) ?? 0} reminders scheduled · {visits?.filter((v) => v.delivery?.fhirId).length ?? 0} FHIR filings
        </p>
      </aside>
      <section>{open ? <VisitPanel key={open.id} visit={open} clinicKey={key} /> : <p className="text-stone-600">Select a patient.</p>}</section>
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
    if (!data?.ok) setError({ recap_mismatch: `Recap mentioned doses not in your advice (${data?.invented?.join(', ')}). Nothing was sent. Rephrase and try again.`, bad_phone: 'Phone must be 10-15 digits with country code.', bad_abha: 'ABHA number must be 14 digits.' }[data?.reason as string] ?? `Could not confirm (${data?.reason ?? 'network'}).`);
  }

  return (
    <div className="flex flex-col gap-5">
      {visit.danger && <p role="alert" className="rounded-xl bg-red-700 p-4 text-lg font-bold text-white">⚠ Danger sign mentioned: “{visit.danger}”. Patient was told to alert staff / call 108-112.</p>}
      {visit.card ? <DoctorCard card={visit.card} /> : <p className="rounded-xl bg-orange-50 p-4">{visit.status === 'listening' ? 'Patient is still talking to Haal…' : 'No card.'}</p>}
      {visit.transcript && (
        <details className="rounded-xl bg-white p-4 ring-1 ring-stone-200">
          <summary className="cursor-pointer font-semibold">Patient&apos;s own words</summary>
          <p className="mt-2 whitespace-pre-wrap italic">{visit.transcript}</p>
        </details>
      )}
      {visit.status === 'confirmed' ? (
        <div className="rounded-2xl bg-purple-50 p-5 ring-1 ring-purple-200">
          <h2 className="text-xl font-bold text-purple-900">Recap sent</h2>
          <p className="mt-2 text-lg" lang="hi">{visit.recap?.recapHindi}</p>
          <ul className="mt-2 list-disc pl-6">{visit.recap?.todo.map((t) => <li key={t}>{t}</li>)}</ul>
          <p className="mt-3 text-sm text-stone-700">
            WhatsApp: {visit.delivery?.whatsapp ?? '—'} · FHIR: {visit.delivery?.fhirId || 'not filed'} · Reminders: {visit.delivery?.reminders ?? 0}/{visit.delivery?.scheduled ?? 0} sent ·{' '}
            <a className="underline" href={`/v/${visit.id}`} target="_blank">patient recap page</a>
          </p>
        </div>
      ) : visit.card && (
        <form action={confirm} className="flex flex-col gap-3 rounded-2xl bg-white p-5 ring-1 ring-stone-300">
          <h2 className="text-xl font-bold">Your advice</h2>
          <textarea name="advice" required rows={4} placeholder="e.g. Paracetamol 650 mg three times a day for 3 days. CBC blood test tomorrow morning. Review in 5 days." className="rounded-xl border-2 border-stone-300 p-3 text-lg" />
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex flex-col text-sm font-semibold">Patient name<input name="patientName" className="rounded-lg border-2 border-stone-300 p-2 text-base font-normal" /></label>
            <label className="flex flex-col text-sm font-semibold">Family WhatsApp<input name="familyPhone" inputMode="tel" placeholder="+91…" className="rounded-lg border-2 border-stone-300 p-2 text-base font-normal" /></label>
            <label className="flex flex-col text-sm font-semibold">ABHA number<input name="abhaId" inputMode="numeric" placeholder="14 digits" className="rounded-lg border-2 border-stone-300 p-2 text-base font-normal" /></label>
          </div>
          {error && <p role="alert" className="rounded-lg bg-amber-100 p-3 text-amber-950">{error}</p>}
          <button disabled={busy} className="self-start rounded-xl bg-teal-700 px-6 py-3 text-lg font-bold text-white disabled:opacity-60">
            {busy ? 'Sending…' : 'Confirm advice · send recap'}
          </button>
          <p className="text-sm text-stone-600">Nothing goes to the patient or family until you confirm. Haal only rephrases your advice; it never adds medicines.</p>
        </form>
      )}
    </div>
  );
}
