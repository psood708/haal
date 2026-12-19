# Haal — tell your doctor everything, in your own language

A voice agent for India's crowded clinic queues. In the waiting room the patient taps their language
(Hindi, Marathi, Bengali, Tamil, Telugu or English) and talks to Haal, which runs on Gemini Live. Haal reads the story back,
asks at most three follow-ups, and fixed rules (no AI) raise a danger warning for signs like chest pain.
The doctor gets a one-page English card. After the doctor confirms their advice, the family gets a recap and a voice note
in the patient's language through a QR code, dose reminders on Telegram, and a FHIR record is filed. Haal never diagnoses and never invents facts.

![Haal walkthrough: patient picks a language, talks in Hindi, gets a danger warning; doctor sees the English card; family gets the recap](docs/haal-demo.gif)

**Demo video (4 min):** [youtu.be/htSwLqbHshE](https://youtu.be/htSwLqbHshE)  
**Pitch deck:** [docs/Haal-pitch-deck.pdf](docs/Haal-pitch-deck.pdf) (source: [docs/pitch-deck.html](docs/pitch-deck.html), open in a browser; arrow keys to move)  
**Setup, deploy and operations:** [docs/setup.md](docs/setup.md)

## Run it locally

```bash
npm install
cp .env.example .env.local   # fill in, see docs/setup.md
npm run dev                  # PORT=3123 npm run dev if 3000 is taken
npm test
```

## Code

- `server.ts`: Next.js plus the `/live` WebSocket relay to Gemini Live. Checks the kiosk key, caps sessions, runs the danger rules.
- `src/lib/haal.ts`: languages, danger phrases, card and recap schemas, prompts, safety checks.
- `src/lib/ai.ts`: card, recap and voice calls (Vertex AI).
- `src/lib/gcp.ts`: Firestore visits, audio, Telegram, reminders, FHIR, access checks.
- `src/lib/audio.ts`: mic capture and playback in the browser.
- `src/app/page.tsx`: patient screen. `src/app/clinic/page.tsx`: doctor queue. `src/app/v/[id]`: family recap.
- `src/app/api/`: clinic queue, confirm, public recap, reminder task, Telegram bot webhook.
