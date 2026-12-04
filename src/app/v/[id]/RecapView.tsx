'use client';

import { use, useEffect, useState } from 'react';

type Recap = { recap: string; todo: string[]; audio: string | null };

// What the patient/family opens from WhatsApp: the doctor-confirmed recap, spoken.
export function RecapView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [data, setData] = useState<Recap | null | 'missing'>(null);

  useEffect(() => {
    fetch(`/api/recap/${id}`).then((r) => r.json()).then((d) => setData(d.ok ? d : 'missing')).catch(() => setData('missing'));
  }, [id]);

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-5 p-6 text-2xl text-stone-900">
      <h1 className="text-3xl font-extrabold text-purple-800">हाल · आज की विज़िट</h1>
      {data === null && <p>लोड हो रहा है…</p>}
      {data === 'missing' && <p>यह रिकैप नहीं मिला।</p>}
      {data && data !== 'missing' && (
        <>
          {data.audio && <audio controls src={data.audio} className="w-full" aria-label="Recap audio" />}
          <p lang="hi" className="rounded-2xl bg-purple-50 p-5 leading-relaxed ring-1 ring-purple-200">{data.recap}</p>
          <ul className="flex flex-col gap-2 text-xl" lang="en">{data.todo.map((t) => <li key={t}>☐ {t}</li>)}</ul>
        </>
      )}
      <footer className="mt-auto text-base text-stone-600">Doctor-confirmed advice. Haal does not diagnose.</footer>
    </main>
  );
}
