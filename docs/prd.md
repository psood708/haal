# Haal — Voice-first Doctor-Visit Companion (India)

> **Historical hackathon plan, not the current setup.** Haal runs on Cloud Run (Vercel can't carry the voice WebSocket) and families get recaps through the QR code and Telegram, not WhatsApp. See [README.md](../README.md) and [setup.md](setup.md).

## Problem Statement

In crowded government hospital and clinic OPDs in India, consultations are often over in a few minutes. Patients — especially elderly, chronically ill, regional-language speakers who can't comfortably read or type — forget half of what they meant to say (onset, medicines, worries) and leave with instructions they only half understood. The cost: incomplete histories for doctors, medicine mix-ups, and repeat visits caused by misunderstood advice.

## Evidence

- Short OPD consultations in India — widely reported; exact figures are **assumption, needs a cited source** before use in the pitch.
- ~100M+ people with diabetes and ~300M+ with hypertension in India (ICMR-INDIAB 2023, quoted from memory — **verify**).
- Voice notes are the default way Indian families communicate on WhatsApp — observation, not measured.
- No user interviews yet — **assumption, needs validation through 5–10 conversations with patients/caregivers in an OPD queue and 2–3 doctors**.

## Proposed Solution

Haal lets a patient (or family member) ramble about their problem in their own language — Hindi, Hinglish, later Tamil/Marathi — using Wispr Flow for dictation. Haal reads its understanding back aloud, confirms unclear medicines with spoken yes/no questions, and produces a one-page English card for the doctor. The patient never reads or types; only the doctor reads text. We chose this over a form or chatbot because the target users cannot use forms, and over a clinician scribe because that market is crowded (Abridge, Nuance DAX) and not patient-facing.

## Key Hypothesis

We believe a spoken ramble → spoken read-back → doctor card flow will get patients' full story in front of the doctor for regional-language, low-literacy patients.
We'll know we're right when doctors read the card in ≥70% of pilot visits and patients' main concern is raised in ≥80% of those visits.

## What We're NOT Building

- Diagnosis or medicine suggestions — safety and liability; Haal only organises what the patient said.
- Accounts, login, server-side storage of health data — privacy; demo data on-device only.
- Hospital EHR / ABHA integration — partnership work, not a hackathon build (pitch only).
- Clinician ambient scribe — crowded market, wrong user.
- WhatsApp voice-note bot — biggest post-hackathon bet, but too large for now (pitch only).

## Success Metrics

| Metric | Target | How Measured |
|--------|--------|--------------|
| Live demo completes end-to-end with Flow | 5/5 rehearsal runs | Rehearsal log |
| Danger phrases trigger warning | 100% of test phrases | Fixed phrase list run before demo |
| Card accuracy on hero scripts | 0 invented facts; all meds correct or flagged "?" | Manual check vs. transcript |
| Doctor reads the card (pilot) | ≥70% of visits | Observation in 2-week, ~100-patient pilot |
| Patient recalls dosage next day (pilot) | ≥60% | Phone follow-up (teach-back) |
| Repeat use at next visit (pilot) | ≥40% | Pilot tracking |

## Open Questions

- [ ] How accurate is Wispr Flow on Hinglish rambles with medicine names, with the personal dictionary loaded?
- [ ] Does Flow's command mode / snippets behave as assumed? (unverified)
- [ ] In the real world, whose phone runs Flow — patient, family member, or clinic helper?
- [ ] Will busy doctors look at a card inside a 2-minute consultation?
- [ ] Speech quality for Tamil/Marathi in a noisy OPD?
- [ ] Who pays — patients, hospitals, or government programmes?

---

## Users & Context

**Primary User**
- **Who**: Elderly patient with diabetes/BP at a government OPD, speaks Hindi or a regional language, limited reading/typing; often accompanied by a family member.
- **Current behavior**: Tries to remember on the spot, carries a bag of old prescriptions, relies on a relative to explain.
- **Trigger**: Sitting in the OPD queue before a (monthly) follow-up visit.
- **Success state**: The doctor hears the full story; the patient walks out knowing exactly what to do, in their own language.

**Job to Be Done**
When I'm waiting to see the doctor, I want to just say everything that's been happening in my own words, so I can be sure the doctor knows it all and I understand what to do next.

**Non-Users**
Doctors as primary users (they only read the card); urban patients already comfortable with telemedicine apps; anyone seeking a diagnosis.

---

## Solution Detail

### Core Capabilities (MoSCoW)

Must = prototype (Phase 1) · Should/Could = finale (Phases 2–5) · Won't = cut.

| Priority | Capability | Rationale |
|----------|------------|-----------|
| Must | Wispr Flow dictates the story into Haal's text box | Core input; judges must see Flow |
| Must | Doctor card with "Not mentioned" + "?" for uncertain meds | The output; never invents |
| Must | Deterministic danger-sign warning (spoken + red banner, works without AI) | Non-negotiable safety |
| Must | Offline/AI-failure fallback: show patient's words | Live demo must never dead-end |
| Must | Spoken read-back with yes/no, incl. uncertain-medicine confirmation | ICE #1 (10.0); voice-only clarification |
| Must | Hinglish / mixed-language handling | ICE #2 (7.5); strongest India story |
| Must | Flow personal dictionary pre-loaded with medicine names | Zero-code setup; protects the demo |
| Should | Spoken after-visit recap + WhatsApp share | Completes before/after story (ICE 5.3 as pair) |
| Should | Tap a card item to see the patient's original words | Proves no hallucination (ICE 6.0) |
| Should | Full follow-up questions (allergies, severity; max 3) | Completes the card (ICE 5.0) |
| Could | Family member speaks for the patient | Honest answer to "elderly won't have Flow" (ICE 8.0, low impact) |
| Could | Tamil language support | Only if speech test passes (ICE 2.7) |
| Could | Flow snippets / command mode ("make this simpler") | Flow showcase, unverified (ICE 4.0) |
| Won't | "Since last visit" history | Needs repeat use to show value (ICE 3.0) |
| Won't | WhatsApp voice-note bot | Too large; pitch as roadmap (ICE 3.0) |
| Won't | ABHA / hospital record integration | Partnership work (ICE 1.0) |
| Won't | Diagnosis, medicine suggestions, accounts | Safety, privacy |

### MVP Scope

Phase 1 only: Hinglish ramble via Flow → danger check → spoken read-back with one medicine yes/no → doctor card → (demo close) Flow dictating a WhatsApp message outside Haal.

### User Flow

1. Haal (spoken): "Batayiye, kya takleef hai? Jo yaad hai, sab boliye."
2. Patient holds Flow hotkey and rambles in Hinglish, self-correcting.
3. Danger-word check runs; on match → spoken + red warning, then continue.
4. Haal reads back: "Aapko paanch din se bukhar hai, aur aap Amlodipine lete hain, BP wali. Sahi hai?" → "Haan" / "Nahi, …"
5. Haal: "Aapki parchi taiyaar hai. Doctor ko phone dikhaiye." → English doctor card.

---

## Technical Approach

**Feasibility**: HIGH for Phase 1 — one AI call producing a fixed set of fields, spoken replies, plain text input that Flow types into. Hand-coded in this repo.

**Stack**
- Next.js (App Router) + TypeScript, deployed on Vercel.
- AI SDK with Claude via Vercel AI Gateway (`anthropic/claude-sonnet-5-5`), structured output validated with Zod.
- Spoken replies: browser `speechSynthesis` (`hi-IN` voice).
- Tests: Vitest for pure logic; a corpus eval script for the AI step.

**Architecture Notes**
- Flow is the capture layer (no Flow SDK assumed): Haal only needs a focused textarea Flow types into. Haal itself never opens the microphone in Phase 1.
- Danger-sign check is a pure function over a word list, run client-side before and independently of the AI.
- AI rules: use only what the patient said; blank if unknown; keep original phrase per item. A grounding check rejects any item whose original phrase is not in the transcript.
- One API route (`/api/summarize`) with input length limit and 15s timeout; client falls back to showing the transcript on any failure.
- No login, no database; demo data in `localStorage` only.

**Technical Risks**

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Flow mis-hears medicine names in Hinglish | M | Pre-load Flow dictionary; read-back confirms meds by yes/no |
| Venue noise / Wi-Fi fails during live demo | M | Headset mic, phone hotspot, fallback shows patient's words |
| AI invents a fact on the card | M | Strict "only what was said" rules; "Not mentioned"; manual check of hero scripts |
| Spoken read-back adds lag / stumbles live | M | Keep to one read-back + one med question; rehearse 5× |
| Tamil/Marathi speech quality too low | H | Hindi first; Tamil only after test |

---

## Implementation Phases

| # | Phase | Description | Status | Parallel | Depends | PRP Plan |
|---|-------|-------------|--------|----------|---------|----------|
| 1 | **Prototype (Must)** | Flow capture, danger warning, spoken read-back w/ med yes/no, Hinglish handling, doctor card, offline fallback, Flow dictionary setup | in-progress | - | - | `.claude/PRPs/plans/haal-prototype.plan.md` |
| 2 | After-visit loop (Should) | Spoken recap in patient's language + WhatsApp share | pending | with 3 | 1 | - |
| 3 | Trust & completeness (Should) | Tap-to-source on card; full follow-up questions (allergies, severity) | pending | with 2 | 1 | - |
| 4 | Reach (Could) | Family-member mode, Tamil (if test passes), Flow snippets/command mode | pending | with 2, 3 | 1 | - |
| 5 | Finale hardening | End-to-end rehearsal, demo script, pitch slides for Won't items (WhatsApp bot, ABHA) | pending | - | 2, 3, 4 | - |

### Phase Details

**Phase 1: Prototype (Must)**
- **Goal**: A live, voice-only demo that shows Flow and never dead-ends.
- **Scope**: All Must capabilities above; Hindi/Hinglish only; demo data.
- **Success signal**: 5/5 rehearsal runs complete; danger phrases trigger 100%; hero-script cards have 0 invented facts.

**Phase 2: After-visit loop (Should)**
- **Goal**: Complete the before → after story.
- **Scope**: "Doctor ne kya kaha?" → spoken recap + to-dos in patient's language → WhatsApp share.
- **Success signal**: Recap read aloud correctly for 3 test scripts; WhatsApp opens with recap ready.

**Phase 3: Trust & completeness (Should)**
- **Goal**: Show judges Haal doesn't make things up, and fill the card properly.
- **Scope**: Tap any card item → original words; up to 3 spoken follow-ups (meds, allergies, severity).
- **Success signal**: Every card item links to a transcript phrase; follow-ups stop at 3.

**Phase 4: Reach (Could)**
- **Goal**: Widen who can use Haal.
- **Scope**: Family-member wording; Tamil if speech test passes; Flow snippets/command mode if verified.
- **Success signal**: Tamil hero script produces a correct card, or Tamil is cut with a recorded reason.

**Phase 5: Finale hardening**
- **Goal**: A reliable finale demo and pitch.
- **Scope**: Locked demo script, rehearsals, slides for roadmap (WhatsApp bot, ABHA).
- **Success signal**: Full demo under 3 minutes, 5 clean rehearsals.

### Parallelism Notes

Phases 2, 3 and 4 all build on the Phase 1 flow but touch different parts (after-visit screen, card detail, language/wording), so they can run in parallel. Phase 4's Tamil work is gated on a speech-quality test and can be dropped without affecting 2 or 3. Phase 5 waits for whatever of 2–4 ships.

---

## Decisions Log

| Decision | Choice | Alternatives | Rationale |
|----------|--------|--------------|-----------|
| Idea | Doctor-visit companion (India) | Baby log, caregiver log, bill fighter, family history | Unanimous dev-team pick; strongest 90-second demo |
| Market | India, regional-language patients | US/global consumers | Voice is essential, not optional, for these users |
| Flow visibility | Judges see Flow itself | Own speech capture | User decision |
| Clarification | Voice only | On-screen chips | User decision; voice flow scored most |
| Demo | Live, no recording | Recorded backup | User decision; mitigated with headset, hotspot, fallback |
| Builder | Hand-coded in this repo (Next.js + AI SDK) | Emergent (AI app builder) | User decision; full control over safety logic and tests |
| Capture | Wispr Flow types into Haal's textarea; Haal opens no mic | In-app speech recognition | Judges must see Flow; fewer moving parts live |
| Prototype scope | Top 2 ICE + safety baseline | Wider feature set | ICE split: Must = prototype, rest = finale |

---

## Research Summary

**Market Context** (from prior knowledge, not freshly researched — verify)
- Clinician scribes (Abridge, Nuance DAX) serve doctors, not patients.
- Indian health apps (Practo, Apollo 24/7, Eka Care) focus on booking, teleconsults and records, mostly text/app-first.
- Government language AI (Bhashini) and WhatsApp voice bots (e.g. Jugalbandi) show voice-in-Indian-languages is viable.
- Gap: no patient-side, voice-only "tell the doctor everything" tool for OPD queues.

**Technical Context**
- No codebase yet; prototype to be hand-coded here per `.claude/PRPs/plans/haal-prototype.plan.md`.
- Wispr Flow assumed to have no developer SDK — it types into any text box.

---

*Generated: 2026-11-29*
*Status: DRAFT - needs validation*
