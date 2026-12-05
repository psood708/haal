# Haal: setup and operations

Everything needed to set Haal up from nothing, run it locally, deploy it, and keep it safe and cheap.
No secret values are written here; each step says where to read them.

## What is running now

| Thing | Value |
| --- | --- |
| GCP project | `haal-gemini-2026` (project number `414957547511`) |
| Billing | the account holding your credits, currency INR (`gcloud billing accounts list`) |
| Live URL | https://haal-414957547511.asia-south1.run.app |
| Cloud Run service | `haal`, region `asia-south1`, max 2 instances, 10 connections each, 900 s timeout |
| App service account | `haal-run@haal-gemini-2026.iam.gserviceaccount.com` |
| Firestore | `(default)`, asia-south1, collection `visits`, TTL on `expireAt` (30 days) |
| Audio bucket | `gs://haal-gemini-2026-recaps`, public access blocked, files deleted after 8 days |
| Reminders queue | Cloud Tasks `haal-reminders`, asia-south1 |
| FHIR store | dataset `haal`, store `haal-fhir` (R4), asia-south1 |
| Secrets | `clinic-passcode`, `kiosk-key`, `wa-token`, `wa-verify-token`, `tg-secret`; `wa-app-secret` and `tg-token` once set up |
| Budget | `haal-gemini-2026 monthly`, ₹1,000, emails at 50 / 90 / 100 % and at forecast 100 % |
| Models | Live `gemini-3.8-live` (us-central1), card and recap `gemini-3.5-flash` (global), voice `gemini-3.1-flash-tts-preview` (global) |

Languages: Hindi, Marathi, Bengali, Tamil, Telugu, English. The patient picks one on the start screen.

## 1. Tools (once per machine)

```bash
brew install --cask google-cloud-sdk
brew install ffmpeg
node --version   # needs Node 26+ (it runs server.ts directly)
cd haal && npm install
```

## 2. Log in to Google Cloud

```bash
gcloud auth login                         # for gcloud commands
gcloud auth application-default login     # for the app when it runs on your machine
```

## 3. Create the project and its resources

Only needed for a new project. The script is safe to re-run.

```bash
cd haal
PROJECT_ID=haal-gemini-2026 BILLING_ACCOUNT=<BILLING_ACCOUNT_ID> BUDGET=1000INR scripts/gcp-setup.sh
```

It creates the project, links billing, enables the APIs, and makes Firestore, the bucket, the queue, the FHIR store and the
app service account with narrow roles. It also gives the build account only `run.builder` (not Editor) and creates the budget.

On a brand-new project the first run often fails on Firestore and the queue, because the APIs were enabled seconds earlier.
Run it again; the second run creates them.

Then the data-retention rules (already done for `haal-gemini-2026`):

```bash
echo '{"rule":[{"action":{"type":"Delete"},"condition":{"age":8}}]}' > /tmp/lifecycle.json
gcloud storage buckets update gs://haal-gemini-2026-recaps --public-access-prevention --lifecycle-file=/tmp/lifecycle.json
gcloud firestore fields ttls update expireAt --collection-group=visits --enable-ttl --async
```

## 4. Secrets

Two 32-character random secrets. They never go in git.

```bash
openssl rand -hex 16 | tr -d '\n' | gcloud secrets create clinic-passcode --data-file=-
openssl rand -hex 16 | tr -d '\n' | gcloud secrets create kiosk-key --data-file=-
```

- `clinic-passcode` opens the doctor screen `/clinic`.
- `kiosk-key` lets a patient device start voice sessions. Without it the server refuses the connection before any Gemini cost.

Read them:

```bash
gcloud secrets versions access latest --secret=clinic-passcode
gcloud secrets versions access latest --secret=kiosk-key
```

## 5. Run on your machine

```bash
cp .env.example .env.local     # then fill in, see below
PORT=3123 npm run dev          # port 3000 is taken by another app on this Mac
npm test                       # unit tests
```

`.env.local` (gitignored) needs:

```
GOOGLE_CLOUD_PROJECT=haal-gemini-2026
AUDIO_BUCKET=haal-gemini-2026-recaps
TASKS_SA=haal-run@haal-gemini-2026.iam.gserviceaccount.com
PUBLIC_URL=http://localhost:3123
CLINIC_PASSCODE=<value of the clinic-passcode secret>
KIOSK_KEY=<value of the kiosk-key secret>
```

The other lines in `.env.example` already have the right defaults. Leave `WA_TOKEN` and `WA_PHONE_NUMBER_ID` empty until step 8.

Open `http://localhost:3123/?k=<KIOSK_KEY>` once to set up the browser, then `http://localhost:3123`.

## 6. Deploy to Cloud Run

First deploy (sets everything):

```bash
gcloud run deploy haal --source . --region asia-south1 --quiet \
  --service-account haal-run@haal-gemini-2026.iam.gserviceaccount.com \
  --max-instances 2 --concurrency 10 --timeout 900 --session-affinity --memory 1Gi --allow-unauthenticated \
  --set-env-vars GOOGLE_CLOUD_PROJECT=haal-gemini-2026,LIVE_LOCATION=us-central1,DATA_REGION=asia-south1,AUDIO_BUCKET=haal-gemini-2026-recaps,TASKS_QUEUE=haal-reminders,TASKS_SA=haal-run@haal-gemini-2026.iam.gserviceaccount.com,FHIR_DATASET=haal,FHIR_STORE=haal-fhir,PUBLIC_URL=https://haal-414957547511.asia-south1.run.app,DEMO_REMINDER_MINUTES=2 \
  --set-secrets CLINIC_PASSCODE=clinic-passcode:latest,KIOSK_KEY=kiosk-key:latest
```

`PUBLIC_URL` is known before the first deploy: it is always `https://<service>-<project number>.<region>.run.app`.

Every later deploy (keeps all settings above):

```bash
gcloud run deploy haal --source . --region asia-south1 --quiet
```

`DEMO_REMINDER_MINUTES=2` adds one extra reminder 2 minutes after confirming, so a demo audience sees one arrive. Remove it for real use.

## 7. Use it

- **Patient device** (clinic tablet or phone): open `https://haal-414957547511.asia-south1.run.app/?k=<KIOSK_KEY>` once.
  The key is saved on the device and removed from the address bar. Without it the screen says the device is not set up.
  Then the patient taps their language, allows the microphone, and talks. The bars next to "listening" move when their voice is picked up.
- **Doctor**: open `/clinic` and enter the clinic passcode. The queue refreshes every 3 s. Open a visit, type the advice, confirm.
- **Family**: gets a WhatsApp message (step 8) with a link to `/v/<visit id>`: the recap text and a voice note in the patient's language.

## 8. WhatsApp (Meta accepts messages but has not delivered them yet)

1. In Meta for Developers, create an app with WhatsApp, and note the test number's **Phone number ID** and a **token**.
2. Add the family phone (your phone, for a demo) as a test recipient, and send any message from it to the test number first.
   Without that, Meta blocks the first message unless you use an approved template.
3. Store the token and tell the service:

```bash
printf '%s' '<TOKEN>' | gcloud secrets create wa-token --data-file=-
gcloud run services update haal --region asia-south1 \
  --update-secrets WA_TOKEN=wa-token:latest --update-env-vars WA_PHONE_NUMBER_ID=<PHONE_NUMBER_ID>
```

Delivery reports: the webhook `/api/whatsapp` logs Meta's status and error code (never message text). Store the app secret
(Meta → App settings → Basic) and point Meta's webhook at it:

```bash
printf '%s' '<APP_SECRET>' | gcloud secrets create wa-app-secret --data-file=-
gcloud run services update haal --region asia-south1 --update-secrets WA_APP_SECRET=wa-app-secret:latest
# Meta → WhatsApp → Configuration → Webhook: URL https://haal-414957547511.asia-south1.run.app/api/whatsapp,
# verify token = gcloud secrets versions access latest --secret=wa-verify-token; subscribe to "messages".
gcloud logging read 'textPayload:"whatsapp status"' --limit 10 --format='value(timestamp,textPayload)'
```

## 8b. QR code and Telegram (works without Meta)

After the doctor confirms, the clinic screen shows a QR code for the recap page `/v/<visit id>` (made in the browser, the
link goes to no third party). The family scans it, hears the voice note, and can tap **Get medicine reminders on Telegram**,
which opens `t.me/<bot>?start=<visit id>`. When they tap Start, the bot sends the recap and audio, and every later reminder.

1. In Telegram, message **@BotFather** → `/newbot`, pick a name and a username ending in `bot`. Copy the token.
2. Store it and tell the service (`tg-secret` already exists, a random value Telegram sends back on every webhook call):

```bash
printf '%s' '<BOT_TOKEN>' | gcloud secrets create tg-token --data-file=-
gcloud run services update haal --region asia-south1 \
  --update-secrets TG_TOKEN=tg-token:latest,TG_SECRET=tg-secret:latest --update-env-vars TG_BOT=<bot username without @>
```

3. Point the bot at Haal (reads both secrets, prints only Telegram's answer):

```bash
curl -s "https://api.telegram.org/bot$(gcloud secrets versions access latest --secret=tg-token)/setWebhook" \
  --data-urlencode url=https://haal-414957547511.asia-south1.run.app/api/telegram \
  --data-urlencode secret_token="$(gcloud secrets versions access latest --secret=tg-secret)" \
  --data-urlencode allowed_updates='["message"]'
```

Reminders (Cloud Tasks) are scheduled when Telegram is set up, or when WhatsApp is set up and the doctor entered a family phone.
At reminder time they go to every channel the family has; nobody subscribed means nothing is sent.

## 9. Cost and security guards

| Guard | What it stops |
| --- | --- |
| Kiosk key on `/live` | Strangers starting Gemini Live sessions on your bill. Checked before the WebSocket opens, so a refusal costs nothing. |
| 2 instances × 5 sessions | Worst case is 10 voice sessions at once. A 6th connection on an instance is refused. |
| 60 s idle close, 10 min max | Sessions that stream nothing, or never end. |
| Audio rate cap (2× real time) | Scripts pushing audio faster than speech to buy billed audio. |
| Budget ₹1,000 | Email warnings. It does not stop spending; Gemini on Vertex uses Google's shared quota, so there is no per-project quota to cap. The limits above are the hard cap. |
| Clinic passcode, 32 chars | Guessing the doctor screen, which shows every transcript and phone number. |
| Narrow IAM | The app account can only act as itself; the build account has `run.builder`, not Editor. |
| Retention | Visits deleted after 30 days, audio after 8. The FHIR record is kept (it is the medical record). |
| Confirm is atomic | Two Confirm clicks can't send the family two messages. |
| Webhook secrets | `/api/whatsapp` checks Meta's signature, `/api/telegram` checks the secret token; both refuse everything when unset. |
| Headers, non-root container | Clickjacking the clinic screen, leaking recap URLs in the Referer header, running as root. |

## 10. Rotate a secret

```bash
openssl rand -hex 16 | tr -d '\n' | gcloud secrets versions add kiosk-key --data-file=-
gcloud run deploy haal --source . --region asia-south1 --quiet        # new revision reads :latest
gcloud secrets versions list kiosk-key                                  # then disable the old one:
gcloud secrets versions disable <OLD_VERSION> --secret=kiosk-key
```

After rotating `kiosk-key`, open the new setup link on every patient device. Same steps for `clinic-passcode`.
Rotate right away if a setup link or the passcode leaks.

## 11. Check a deploy

```bash
U=https://haal-414957547511.asia-south1.run.app
curl -s -o /dev/null -w "%{http_code}\n" $U/                     # 200
curl -s -o /dev/null -w "%{http_code}\n" $U/api/visits           # 401 without the passcode
curl -s -o /dev/null -w "%{http_code}\n" -X POST $U/api/remind   # 401 without a Cloud Tasks token
```

A `/live` call without the kiosk key shows as **404** in Cloud Run logs. That is Cloud Run's front end reporting the refusal; the server itself answers 401.

## 12. Known problems and fixes

- **Mic shows nothing:** the browser blocked the microphone. Allow it for the site and tap the language again. Needs `https` or `localhost`.
- **Danger warning depends on transcription:** the fixed danger rules run on what Gemini heard. A misheard word (seen with a synthetic Tamil voice) means no alert. Test each language with real voices.
- **Translations:** screen text and danger phrases outside Hindi were machine-drafted. Have native speakers check them before real patients.
- **The app crashes at start with "Authentication is not set up":** a Google client was created at import time. Keep them lazy, as in `src/lib/ai.ts` and `server.ts`.
- **"Cannot find module as expression is too dynamic":** a Google SDK got bundled. Keep it in `serverExternalPackages` in `next.config.ts`.
- **Spoken danger warning is silent:** the device has no voice for that language. The red banner still shows.

## 13. Shut it down

Stop all spending at once by deleting the project (you can restore it within 30 days):

```bash
gcloud projects delete haal-gemini-2026
```
