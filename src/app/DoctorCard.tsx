import type { ReactNode } from 'react';
import type { Card } from '@/lib/haal';

// Shared by the patient screen and /clinic. Missing = "Not mentioned", unclear medicine = "?" with the patient's words.
export function DoctorCard({ card }: { card: Card }) {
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
            {!m.certain && <span className="ml-2 rounded-md bg-amber-100 px-2 py-0.5 text-base text-amber-900">Unclear: patient said “{m.originalWords}”</span>}
          </li>
        ))}
      </ul>
    ) : null],
    ['Allergies', card.allergies],
    ['Patient asks', card.questionsForDoctor.length ? <ol className="list-decimal pl-6">{card.questionsForDoctor.map((q) => <li key={q}>{q}</li>)}</ol> : null],
  ];
  return (
    <section aria-label="Doctor summary" lang="en" className="overflow-hidden rounded-2xl bg-white text-xl text-stone-900 shadow-lg ring-1 ring-stone-300">
      <header className="flex items-center justify-between bg-teal-800 px-6 py-4 text-white">
        <h2 className="text-2xl font-bold">Patient summary · for doctor</h2>
        <span className="text-base opacity-90">{new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
      </header>
      <dl className="divide-y divide-stone-200 px-6">
        {rows.map(([label, value]) => (
          <div key={label} className="grid gap-1 py-3 sm:grid-cols-[11rem_1fr] sm:gap-4">
            <dt className="text-base font-bold uppercase tracking-wide text-stone-600">{label}</dt>
            <dd className="text-stone-900">{value ?? <span className="italic text-stone-600">Not mentioned</span>}</dd>
          </div>
        ))}
      </dl>
      <p className="border-t border-stone-200 bg-stone-50 px-6 py-3 text-base text-stone-600">“?” = unclear, check with patient. Summary of what the patient said; not a diagnosis.</p>
    </section>
  );
}
