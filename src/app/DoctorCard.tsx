import type { ReactNode } from 'react';
import type { Card } from '@/lib/haal';

// The visit token, set like a stamped OPD token. Same mark on the phone, the queue and the family recap.
export function Token({ id }: { id: string }) {
  return (
    <span className="inline-block rounded-md border border-teal-800/30 px-1.5 font-mono text-[0.85em] tabular-nums text-teal-800">
      #{id.slice(-4).toUpperCase()}
    </span>
  );
}

// Shared by the patient screen and /clinic. Missing = "Not mentioned", unclear medicine = "?" with the patient's words.
export function DoctorCard({ card, token }: { card: Card; token?: string }) {
  const rows: [string, ReactNode][] = [
    ['Main complaint', card.mainComplaint],
    ['Started', card.onset],
    ['Severity', card.severity == null ? null : <span className="tabular-nums">{card.severity}/10</span>],
    ['Timeline', card.timeline.length ? <ul className="list-disc pl-6">{card.timeline.map((t) => <li key={t}>{t}</li>)}</ul> : null],
    ['Medicines', card.medicines.length ? (
      <ul className="flex list-disc flex-col gap-1 pl-6">
        {card.medicines.map((m) => (
          <li key={m.originalWords + m.name}>
            {m.certain ? '' : '? '}{m.name}{m.dose ? `, ${m.dose}` : ''}{m.frequency ? `, ${m.frequency}` : ''}
            {!m.certain && <span className="ml-2 inline-block rounded-md bg-amber-50 px-2 py-0.5 text-base text-amber-900 ring-1 ring-amber-200">Unclear: patient said “{m.originalWords}”</span>}
          </li>
        ))}
      </ul>
    ) : null],
    ['Allergies', card.allergies],
    ['Patient asks', card.questionsForDoctor.length ? <ol className="list-decimal pl-6">{card.questionsForDoctor.map((q) => <li key={q}>{q}</li>)}</ol> : null],
  ];
  return (
    <section aria-label="Doctor summary" lang="en" className="overflow-hidden rounded-2xl border-t-4 border-teal-700 bg-card text-xl text-ink shadow-[0_8px_24px_rgb(31_27_22/0.06)] ring-1 ring-line">
      <header className="flex items-center justify-between gap-4 border-b border-line px-6 py-4">
        <h2 className="text-2xl font-medium">Patient summary · for doctor</h2>
        <span className="flex items-center gap-3 text-base text-ink-2">
          {token && <Token id={token} />}
          <span className="font-mono tabular-nums">{new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
        </span>
      </header>
      <dl className="divide-y divide-line px-6">
        {rows.map(([label, value]) => (
          <div key={label} className="grid gap-1 py-4 sm:grid-cols-[11rem_1fr] sm:gap-4">
            <dt className="text-base font-medium text-ink-2 sm:pt-1">{label}</dt>
            <dd>{value ?? <span className="text-ink-3">Not mentioned</span>}</dd>
          </div>
        ))}
      </dl>
      <p className="border-t border-line bg-raised/50 px-6 py-3 text-base text-ink-2">“?” = unclear, check with patient. Summary of what the patient said; not a diagnosis.</p>
    </section>
  );
}
