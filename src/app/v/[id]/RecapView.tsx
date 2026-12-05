'use client';

import { use, useEffect, useState } from 'react';
import { Token } from '../../DoctorCard';
import { LANGS, type Lang } from '@/lib/haal';

type Recap = { recap: string; lang: Lang; todo: string[]; audio: string | null; telegram: string | null };

// What the patient/family opens from the clinic QR code: the doctor-confirmed recap, spoken.
export function RecapView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [data, setData] = useState<Recap | null | 'missing'>(null);

  useEffect(() => {
    fetch(`/api/recap/${id}`).then((r) => r.json()).then((d) => setData(d.ok ? d : 'missing')).catch(() => setData('missing'));
  }, [id]);

  const L = LANGS[data && data !== 'missing' ? data.lang : 'hi'];
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 p-6 text-2xl text-ink">
      <header className="flex items-center justify-between gap-4 border-b border-line pb-4">
        <h1 className="text-3xl font-semibold text-teal-800">Haal <span className="font-normal text-ink-3">· {L.visit}</span></h1>
        <span className="text-lg"><Token id={id} /></span>
      </header>
      {data === null && <p className="text-ink-3" role="status">…</p>}
      {data === 'missing' && <p>{L.missing}</p>}
      {data && data !== 'missing' && (
        <>
          {data.audio && <audio controls src={data.audio} className="w-full" aria-label="Recap audio" />}
          <p lang={data.lang} className="rounded-2xl border-t-4 border-teal-700 bg-card p-6 leading-relaxed ring-1 ring-line">{data.recap}</p>
          <ul className="flex flex-col gap-3 text-xl" lang="en">
            {data.todo.map((t) => <li key={t} className="flex gap-3"><span aria-hidden className="mt-1.5 size-5 shrink-0 rounded-md border-2 border-ink-3" />{t}</li>)}
          </ul>
          {data.telegram && (
            <a href={`https://t.me/${data.telegram}?start=${id}`} lang={data.lang} className="self-start rounded-xl bg-teal-700 px-6 py-4 text-xl font-medium text-white transition-colors duration-150 hover:bg-teal-800 focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-teal-300">
              {L.telegram}
            </a>
          )}
        </>
      )}
      <footer className="mt-auto border-t border-line pt-4 text-base text-ink-2">Doctor-confirmed advice. Haal does not diagnose.</footer>
    </main>
  );
}
