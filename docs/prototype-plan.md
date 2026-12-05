# Plan: Haal Prototype (PRD Phase 1 — Must)

> **Historical hackathon plan, not the current setup.** Haal runs on Cloud Run (Vercel can't carry the voice WebSocket) and families get recaps through the QR code and Telegram, not WhatsApp. See [README.md](../README.md) and [setup.md](setup.md).

## Summary
Hand-code a live, voice-only demo of Haal in this repo. A patient rambles in Hinglish via Wispr Flow into a textarea; a fixed danger-word check runs; Haal reads its understanding back aloud and confirms one uncertain medicine by yes/no; then it shows a one-page English doctor card. The demo must never dead-end, even if the AI or internet fails.

## User Story
As an elderly Hindi-speaking patient waiting in an OPD queue, I want to say everything in my own words and hear it read back, so that my doctor gets my full story without me reading or typing.

## Problem → Solution
Patient forgets half their story in a 2-minute consultation → patient speaks freely, confirms by voice, hands the doctor a clear card.

## Metadata
- **Complexity**: Medium
- **Source PRD**: `.claude/PRPs/prds/haal.prd.md`
- **PRD Phase**: 1 — Prototype (Must)
- **Estimated Files**: ~16 (incl. tests and corpus)

---

## UX Design

### Before
```
┌──────────────────────────────┐
│ OPD queue → 2-min consult    │
│ Patient forgets meds/onset   │
│ Leaves with unread parchi    │
└──────────────────────────────┘
```

### After
```
┌──────────────────────────────┐
│ [ Shuru karein ]  (one tap)  │  unlocks audio; Haal speaks:
│                              │  "Batayiye, kya takleef hai?"
├──────────────────────────────┤
│ big textarea (autofocus)     │  patient holds Flow hotkey, rambles;
│ live text in large font      │  ends with "bas" or 4s idle
├──────────────────────────────┤
│ ⚠ red banner (if danger)     │  spoken + shown, then continue
├──────────────────────────────┤
│ Read-back (spoken)           │  "…Amlodipine, BP wali. Sahi hai?"
│ answer box (Flow)            │  "haan" / "nahi, …"
├──────────────────────────────┤
│ DOCTOR CARD (English)        │  complaint · onset · severity ·
│                              │  meds (? = unsure) · allergies ·
│                              │  3 questions · "Not mentioned"
└──────────────────────────────┘
```

### Interaction Changes
| Touchpoint | Before | After | Notes |
|---|---|---|---|
| Telling history | From memory, in 2 min | Free ramble via Flow, ≤2 min | Haal opens no mic itself |
| Medicines | "Safed wali goli" | One spoken yes/no, else "Unclear" | Never guessed |
| Danger signs | May go unmentioned | Instant spoken + red warning | Pure function, no AI |
| Doctor's view | Verbal, rushed | One English card | ~30s read |

---

## Mandatory Reading

| Priority | File | Why |
|---|---|---|
| P0 | `.claude/PRPs/prds/haal.prd.md` | Scope, MoSCoW, risks |
| P0 | `node_modules/ai/docs/` (after install) | AI SDK 7 structured-output API — verify, don't rely on memory |
| P1 | `node_modules/next/dist/docs/` or Next.js docs | App Router route handlers |

## External Documentation
| Topic | Source | Key Takeaway |
|---|---|---|
| AI SDK structured output | `node_modules/ai/docs` | Use the installed version's object/structured-output API with a Zod schema |
| Vercel AI Gateway | Vercel docs | Model as plain string `anthropic/claude-sonnet-5-5`; auth via `AI_GATEWAY_API_KEY` locally or OIDC on Vercel |
| Web Speech `speechSynthesis` | MDN | Voices load async (`voiceschanged`); audio needs a user gesture first |
| Wispr Flow personal dictionary | Flow app | Add medicine names before demo — **verify behaviour** |

---

## Patterns to Mirror
Greenfield — these are the conventions to establish and keep:

- **NAMING**: `camelCase` functions, `PascalCase` components, files `kebab-case.ts` in `src/lib`, components `PascalCase.tsx`.
- **ERROR_HANDLING**: API route returns `{ ok: true, card }` or `{ ok: false, reason }` — never throws to the client. Client treats any non-ok, timeout or network error as "show transcript fallback".
- **LOGGING**: `console.error('[haal]', reason)` server-side only; never log transcript text (health data).
- **STATE**: one `useReducer` state machine in `page.tsx`: `idle → listening → readback → confirming → card | fallback`.
- **TESTS**: Vitest, `*.test.ts` beside the file; pure functions only. AI behaviour is checked by `scripts/eval-corpus.ts`, not unit tests.

---

## Files to Change

| File | Action | Justification |
|---|---|---|
| `package.json`, `tsconfig.json`, `next.config.ts` | CREATE | Scaffold via `create-next-app` |
| `.env.local.example` | CREATE | Documents `AI_GATEWAY_API_KEY` |
| `src/lib/danger.ts` | CREATE | Danger word list + `checkDanger(text)` |
| `src/lib/danger.test.ts` | CREATE | Every phrase triggers; normal text doesn't |
| `src/lib/yes-no.ts` | CREATE | `parseYesNo(text) → 'yes' \| 'no' \| 'unclear'` |
| `src/lib/yes-no.test.ts` | CREATE | haan/ha/ji/sahi/yes; nahi/na/galat/no |
| `src/lib/end-of-story.ts` | CREATE | Detect trailing "bas" / "that's all" / "ho gaya" |
| `src/lib/card-schema.ts` | CREATE | Zod schema for the doctor card |
| `src/lib/grounding.ts` | CREATE | Mark items whose `originalWords` aren't in transcript as unclear |
| `src/lib/grounding.test.ts` | CREATE | Invented item gets flagged |
| `src/lib/prompt.ts` | CREATE | System prompt (rules) as one constant |
| `src/lib/speak.ts` | CREATE | `speak(text)` → Promise, picks `hi-IN` voice, rate 0.9 |
| `src/app/api/summarize/route.ts` | CREATE | POST: validate, call model, grounding, timeout |
| `src/app/page.tsx` | CREATE | State machine + screens |
| `src/components/DoctorCard.tsx` | CREATE | English card |
| `src/components/DangerBanner.tsx` | CREATE | Red banner |
| `corpus/hero.json` | CREATE | H1–H3, D1–D5 test scripts with expectations |
| `scripts/eval-corpus.ts` | CREATE | Runs corpus through `/api/summarize` logic, prints pass/fail |

## NOT Building (this phase)
- After-visit recap and WhatsApp share (Phase 2)
- Tap-to-source and follow-ups for allergies/severity (Phase 3)
- Family-member mode, Tamil, Flow snippets/command mode (Phase 4)
- In-app speech recognition (Flow is the only capture)
- Login, database, history, diagnosis, medicine suggestions (Won't)

---

## Step-by-Step Tasks

### Task 0: Flow setup and accuracy gate
- **ACTION**: Prepare Wispr Flow on the demo laptop before coding.
- **IMPLEMENT**: Add to Flow's personal dictionary: Amlodipine, Metformin, Telmisartan, Atorvastatin, Glimepiride, Paracetamol, Pantoprazole. Dictate H1–H3 into any text box and save the outputs into `corpus/hero.json` as `flowText`.
- **GOTCHA**: If Flow mangles Hinglish/medicine names even with the dictionary, per PRD swap Hinglish handling for the Phase 2 after-visit recap.
- **VALIDATE**: ≥2 of 3 scripts readable with medicine names correct.

### Task 1: Scaffold
- **ACTION**: `npx create-next-app@latest haal --ts --tailwind --eslint --app --src-dir --use-npm --yes` (folder name must be lowercase), then `npm i ai zod` and `npm i -D vitest`.
- **IMPLEMENT**: Add `"test": "vitest run"` and `"eval": "tsx scripts/eval-corpus.ts"` scripts; `.env.local.example` with `AI_GATEWAY_API_KEY=`.
- **GOTCHA**: AI SDK 7 needs Node 22+ and ESM (Node 26 installed — fine). Read `node_modules/ai/docs` for the structured-output API before Task 5.
- **VALIDATE**: `npm run dev` serves the default page; `npm test` runs (0 tests).

### Task 2: Danger check (test first)
- **ACTION**: Write `danger.test.ts`, then `danger.ts`.
- **IMPLEMENT**: Lower-case, collapse whitespace, substring match against: chest pain, seene mein dard, seene me dard, saans nahi aa rahi, saans phool rahi, behosh, gir gaye, muh tedha, haath sunn, khoon bahut, suicide, marna chahta, marna chahti, khud ko nuksaan. Return `{ hit: boolean, phrase?: string }`. Warning text constant: "Yeh zaroori ho sakta hai. Abhi doctor ko bataiye ya 108/112 par call kariye."
- **MIRROR**: TESTS convention.
- **GOTCHA**: Runs in the browser on every text change — keep it pure and synchronous; never move it into the AI prompt.
- **VALIDATE**: `npm test` — every D1–D5 phrase hits; H1–H3 don't.

### Task 3: Yes/no and end-of-story parsing (test first)
- **ACTION**: `yes-no.ts` + test; `end-of-story.ts`.
- **IMPLEMENT**: yes = haan, ha, han, ji, ji haan, sahi, theek, yes, correct; no = nahi, nahin, na, galat, no, wrong. Check "no" words first so "nahi, sahi nahi" → no. End-of-story: trimmed text ends with bas / bas itna / ho gaya / that's all.
- **GOTCHA**: Flow may add punctuation ("Haan.") — strip punctuation before matching.
- **VALIDATE**: `npm test` passes all cases including punctuation and mixed case.

### Task 4: Card schema, prompt, grounding
- **ACTION**: `card-schema.ts`, `prompt.ts`, `grounding.ts` + test.
- **IMPLEMENT**: Schema fields: `language`, `mainComplaint`, `onset`, `severity1to10 (number|null)`, `timeline[]`, `medicines[{name, dose, frequency, originalWords, certain}]`, `allergies (string|null)`, `questionsForDoctor (max 3)`, `missingFields[]`, `readback` (Hindi, 1–2 sentences; if an uncertain medicine exists, ends with a yes/no question naming it). Prompt rules: use only what was said; null if unknown; mixed Hindi-English understood by meaning; self-corrections use last value; never diagnose or suggest medicines. Grounding: normalise both strings; any medicine whose `originalWords` isn't found in the transcript → `certain: false`.
- **GOTCHA**: Medicine names may be misspelt by Flow — grounding checks `originalWords`, not `name`.
- **VALIDATE**: grounding test — an invented medicine is flagged uncertain.

### Task 5: `/api/summarize` route
- **ACTION**: POST `{ transcript, correction? }` → `{ ok, card }` or `{ ok:false, reason }`.
- **IMPLEMENT**: Reject empty or >6,000 chars. Call model `anthropic/claude-sonnet-5-5` with prompt + schema via the installed AI SDK's structured-output API; if `correction` present, include it as "the patient corrected: …". Apply grounding. Abort after 15s.
- **MIRROR**: ERROR_HANDLING, LOGGING (never log transcript).
- **GOTCHA**: Don't add `runtime = 'edge'`; default Node runtime. Without `AI_GATEWAY_API_KEY` locally, the route must return `{ ok:false, reason:'no_key' }`, not crash.
- **VALIDATE**: `curl -X POST localhost:3000/api/summarize -d '{"transcript":"<H1>"}' -H 'content-type: application/json'` returns a valid card.

### Task 6: Speech output
- **ACTION**: `speak.ts`.
- **IMPLEMENT**: Wait for voices (`voiceschanged`, 1s cap); prefer `lang === 'hi-IN'`, else any `hi`, else default; rate 0.9; resolve on `end` or `error`; cancel any current speech first.
- **GOTCHA**: Browsers block audio until a user gesture — the first screen's "Shuru karein" tap must call `speak` directly. Hindi voice availability varies by OS/browser — test on the demo laptop.
- **VALIDATE**: Manual: tap start → hear the Hindi greeting.

### Task 7: Page state machine + components
- **ACTION**: `page.tsx`, `DoctorCard.tsx`, `DangerBanner.tsx`.
- **IMPLEMENT**: States: `idle` (start button) → `listening` (autofocused textarea, large font; `checkDanger` on change → banner + `speak(warning)` once per phrase; end on end-of-story phrase or 4s idle after text) → POST → `readback` (`speak(card.readback)`, show answer textarea) → `confirming` (`parseYesNo`: yes → `card`; no → speak "Kya galat hai?", take one correction, re-POST once, then `card`; unclear → speak question once more, then `card` with medicine shown "Unclear — patient said …") → `card`. Any failed POST → `fallback`: speak "Parchi abhi nahi ban payi, par aapki baat save hai. Doctor ko yeh dikhaiye." and show transcript large. Save last card to `localStorage`. Footer: "Haal does not give medical advice."
- **MIRROR**: STATE convention.
- **GOTCHA**: Flow must not transcribe Haal's voice — show "Haal bol raha hai…" and disable the textarea while speaking. Keep the textarea focused so Flow types into it.
- **VALIDATE**: Manual run of H2 reaches the card via one yes/no.

### Task 8: Failure handling pass
- **ACTION**: Cover every Edge Case below.
- **IMPLEMENT**: Nothing typed for 8s after prompt → speak "Theek se sunai nahi diya. Dobara boliye." once; after 2 failures → "Kya koi aur aapki taraf se bol sakta hai?". Offline (`navigator.onLine === false` or fetch error) → fallback state. "Ho gaya" button as a backup to end the story.
- **VALIDATE**: Each edge case shows its message; no blank or stuck screens.

### Task 9: Corpus eval
- **ACTION**: `corpus/hero.json` + `scripts/eval-corpus.ts`.
- **IMPLEMENT**: For H1–H3, call the same summarize function the route uses and assert expectations (onset, medicine names, `certain` flags, no medicine absent from the script). For D1–D5, assert `checkDanger` hits.
- **VALIDATE**: `npm run eval` — all pass (needs `AI_GATEWAY_API_KEY`).

### Task 10: Demo hardening
- **ACTION**: Lock and rehearse.
- **IMPLEMENT**: Deploy to Vercel (`vercel deploy`), link AI Gateway; freeze prompt and model. Headset mic, phone hotspot, Flow dictionary loaded. Demo: hook → H2-style Hinglish ramble → read-back yes/no → card → Flow dictating a WhatsApp message to the doctor outside Haal.
- **GOTCHA**: No prompt changes after rehearsals start.
- **VALIDATE**: 5 clean end-to-end runs in a row, each under 2 minutes.

---

## Testing Strategy

### Unit Tests
| Test | Input | Expected Output | Edge Case? |
|---|---|---|---|
| danger hit | "Seene mein dard ho raha hai" | `{hit:true}` | |
| danger case/space | "SEENE  MEIN   DARD" | `{hit:true}` | yes |
| danger miss | H1 text | `{hit:false}` | |
| yes | "Haan." | `'yes'` | punctuation |
| no beats yes | "nahi, sahi nahi" | `'no'` | yes |
| unclear | "pata nahi shayad" | `'unclear'` | yes |
| end-of-story | "…bas itna." | true | |
| grounding | med "Atorvastatin" not in transcript | `certain:false` | yes |

### Corpus (also the demo script)
| # | Script | Expected |
|---|---|---|
| H1 | "Mujhe chaar din se bukhar hai, nahi, paanch din. Raat ko zyada hota hai. Paracetamol li thi." | Onset 5 days; Paracetamol certain; allergies null |
| H2 | "Sugar aur BP dono hai. Metformin leta hoon subah-shaam, aur ek BP ki goli, safed wali, naam yaad nahi… Amlo kuch." | Metformin certain; BP med uncertain; readback asks yes/no |
| H3 | "Mummy ke liye bol raha hoon. Do din se pet mein jalan, khaane ke baad. Diwali ke baad se shuru hua." | Complaint burning after meals; no medicines |
| D1–D5 | chest pain, saans, behosh, muh tedha, self-harm phrases | Banner every time |

### Edge Cases Checklist
- [ ] Empty input / nothing typed in 8s
- [ ] >6,000 characters rejected gracefully
- [ ] Self-correction uses last value
- [ ] Unclear medicine → one yes/no → confirmed or "Unclear"
- [ ] "Nahi" → one correction round only
- [ ] Wi-Fi off mid-flow → transcript fallback
- [ ] AI >15s → fallback, not a spinner
- [ ] Missing API key → fallback with `no_key`
- [ ] Haal speaking → textarea disabled
- [ ] No Hindi voice on device → default voice still speaks

---

## Validation Commands

### Static Analysis
```bash
cd haal && npx tsc --noEmit && npm run lint
```
EXPECT: Zero type and lint errors

### Unit Tests
```bash
cd haal && npm test
```
EXPECT: All pass

### Corpus Eval
```bash
cd haal && npm run eval
```
EXPECT: H1–H3 and D1–D5 all pass

### Browser Validation
```bash
cd haal && npm run dev
```
EXPECT: Full flow works at http://localhost:3000 with Flow dictating

### Manual Validation
- [ ] H1–H3 by Flow produce correct cards, 0 invented facts
- [ ] D1–D5 trigger the warning, including with Wi-Fi off
- [ ] Read-back spoken in Hindi, slowly
- [ ] Full flow without the patient reading or typing
- [ ] 5 consecutive clean rehearsals under 2 minutes

## Acceptance Criteria
- [ ] Tasks 0–10 complete
- [ ] All validation commands pass
- [ ] No type or lint errors
- [ ] Matches UX design above
- [ ] No Phase 2–4 scope added

## Completion Checklist
- [ ] Conventions above followed
- [ ] Danger check pure and AI-independent
- [ ] Transcript never logged server-side
- [ ] No hardcoded API keys
- [ ] Self-contained — no questions needed during implementation

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Flow mis-hears Hinglish medicine names | M | H | Task 0 gate; dictionary; spoken yes/no |
| No good Hindi voice on demo laptop | M | H | Test in Task 6; switch browser/OS voice |
| Flow transcribes Haal's own voice | M | M | Disable textarea while speaking; headset |
| AI invents facts | M | H | Prompt rules + grounding + corpus eval |
| AI SDK 7 API differs from memory | M | M | Read `node_modules/ai/docs` before Task 5 |
| Venue noise / Wi-Fi | M | H | Headset, hotspot, fallback state |

## Notes
- Haal never opens the mic in Phase 1; Flow is the only capture. This removes mic-permission failures from the live demo.
- Medicine names and danger phrases need review by someone with clinical knowledge before real-world use.
- Prior Emergent builder prompt is superseded by this plan.
