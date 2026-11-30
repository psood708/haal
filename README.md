# Haal — tell your doctor everything, in your own language

A voice-first companion for patients in India's crowded clinic queues. The patient speaks in Hindi or Hinglish
through **Wispr Flow**; Haal checks for danger signs, reads its understanding back aloud, confirms unclear
medicines by voice ("haan" / "nahi"), and shows a one-page English card for the doctor.
The patient never reads or types. Haal never diagnoses and never invents facts.

**Try it live:** https://haal-pi.vercel.app (no AI key on the live site yet, so the summary step shows "AI key not set").
**Pitch deck:** [docs/Haal-pitch-deck.pdf](docs/Haal-pitch-deck.pdf)

## Run it

```bash
docker compose up --build
```

Open http://localhost:3000. No keys are needed to start.

Without a key, the AI summary step shows **"AI key not set"** and falls back to showing the patient's own words.
The danger-sign warning, voice prompts and fallback all work without a key.

To enable the AI summary, copy `.env.example` to `.env`, set `GOOGLE_GENERATIVE_AI_API_KEY` (free at aistudio.google.com), and restart.

### Without Docker

```bash
npm install
npm run dev     # http://localhost:3000
npm test        # unit tests (Node's built-in test runner)
```

## How it works

1. Tap **शुरू करें · Start** — Haal greets the patient in Hindi.
2. The patient holds the Wispr Flow hotkey and rambles, ending with "bas".
3. A fixed word list (no AI) checks for danger signs → red banner + spoken warning.
4. Gemini (via the AI SDK) turns the story into structured fields.
   Any medicine whose words the patient never said is marked uncertain.
5. Haal reads back a summary in Hindi and asks "सही है?" — the patient answers by voice.
6. The doctor card shows "Not mentioned" for missing fields and "?" for unclear medicines.

Best in Chrome (Hindi speech voice). Demo data only; nothing is stored on a server.

## Code

- `src/lib/haal.ts` — danger check, yes/no parsing, card schema, AI rules, grounding
- `src/lib/haal.test.mjs` — unit tests
- `src/app/api/summarize/route.ts` — AI call with input validation and timeout
- `src/app/page.tsx` — voice flow and doctor card
