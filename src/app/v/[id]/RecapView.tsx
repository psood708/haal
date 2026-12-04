'use client';

import { use, useEffect, useState } from 'react';
import { Token } from '../../DoctorCard';

type Recap = { recap: string; todo: string[]; audio: string | null };

// What the patient/family opens from WhatsApp: the doctor-confirmed recap, spoken.
export function RecapView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [data, setData] = useState<Recap | null | 'missing'>(null);

  useEffect(() => {
    fetch(`/api/recap/${id}`).then((r) => r.json()).then((d) => setData(d.ok ? d : 'missing')).catch(() => setData('missing'));
  }, [id]);

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 p-6 text-2xl text-ink">
      <header className="flex items-center justify-between gap-4 border-b border-line pb-4">
        <h1 className="text-3xl font-semibold text-teal-800">हाल <span className="font-normal text-ink-3">· आज की विज़िट</span></h1>
        <span className="text-lg"><Token id={id} /></span>
      </header>
      {data === null && <p className="text-ink-3">लोड हो रहा है…</p>}
      {data === 'missing' && <p>यह रिकैप नहीं मिला।</p>}
      {data && data !== 'missing' && (
        <>
          {data.audio && <audio controls src={data.audio} className="w-full" aria-label="Recap audio" />}
          <p lang="hi" className="rounded-2xl border-t-4 border-teal-700 bg-card p-6 leading-relaxed ring-1 ring-line">{data.recap}</p>
          <ul className="flex flex-col gap-3 text-xl" lang="en">
            {data.todo.map((t) => <li key={t} className="flex gap-3"><span aria-hidden className="mt-1.5 size-5 shrink-0 rounded-md border-2 border-ink-3" />{t}</li>)}
          </ul>
        </>
      )}
      <footer className="mt-auto border-t border-line pt-4 text-base text-ink-2">Doctor-confirmed advice. Haal does not diagnose.</footer>
    </main>
  );
}
