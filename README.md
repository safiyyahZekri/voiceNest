# VoiceNest

Voice-first notes for Egyptian Arabic, English, or a mix. Speak or type an idea, the AI suggests one of **your own** categories, and you can set a reminder.

HCI course project, Fall 2026, Computer and Systems Engineering, Alexandria University.

## Run the app

```
cd app
npm install
npx expo start
```
Scan the QR code with Expo Go. If your phone can't connect, use `npx expo start --tunnel`. Don't run `npm run reset-project`.

Without a backend URL the app uses fake transcription and categorization, so everything works offline. To use the real backend, create `app/.env.local` with:
```
EXPO_PUBLIC_API_URL=https://voicenest-api-orcin.vercel.app
```
(No API keys in the app. Keys live only in `api/.env` and in Vercel.) Restart with `npx expo start -c` after changing it.

## Android APK (for testing reminders and usability tests)

Reminders are not reliable in Expo Go, so we test on a real build. Android only: an iPhone build needs a paid Apple Developer account.

**Build** (free EAS tier, runs on Expo's servers, ~10–20 min; the server URL comes from `eas.json`, since `.env.local` is not uploaded):
```
cd app
npx eas-cli login
npx eas-cli init        # first time only: links the project to the Expo account
npx eas-cli build -p android --profile preview
```
When it asks to generate a new Android keystore, answer **yes**. At the end it prints a link and a QR code to the `.apk`.

**Install on a phone:**
1. Open the link (or scan the QR code) on the phone and download the `.apk`.
2. Open it. If Android blocks it, allow "Install unknown apps" for your browser / file manager.
3. Open VoiceNest and **allow notifications** when asked.
4. Settings → Apps → VoiceNest → Battery → **Unrestricted** (on some phones: "Don't optimize"). Otherwise Android puts the sleeping app's alarms on hold and reminders arrive late or never.

Check: set a reminder 2 minutes ahead, lock the screen, wait. It should ring on time.

## Run the backend

Deployed URL: https://voicenest-api-orcin.vercel.app 
```
cd api
npm install
cp .env.example .env      # then paste COHERE_API_KEY and GROQ_API_KEY into .env
npm run dev               # http://localhost:3000/api/v1/transcribe and /api/v1/categorize
npm test                  # unit tests, no keys needed
npm run smoke -- http://localhost:3000 clips/ar.m4a clips/en.m4a clips/mixed.m4a
```
To point a phone at your laptop's local server, use your laptop's LAN IP in `app/.env.local` (e.g. `http://192.168.1.20:3000`), not `localhost`.

**Deploy (Vercel):** import the GitHub repo in Vercel, set **Root Directory = `api`**, add `COHERE_API_KEY` and `GROQ_API_KEY` under Environment Variables, deploy. For reminders in the iPhone web app also add `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY`, `QSTASH_NEXT_SIGNING_KEY` (console.upstash.com → QStash) and `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (`npx web-push generate-vapid-keys`; the public one also goes in `app/src/lib/config.ts`). Optional variables are listed in `api/.env.example` (`TRANSCRIBER=cohere|groq` picks the primary speech-to-text provider, and the other one is the fallback).

Backend layout:
```
api/api/v1/transcribe.ts    thin handler → lib/transcription (m4a → mp3 with ffmpeg → Cohere, falls back to Groq Whisper)
api/api/v1/categorize.ts    thin handler → lib/categorization (Groq, JSON mode; model set by GROQ_CHAT_MODEL)
api/lib/                    validation, error helper, providers behind TranscriptionService / Categorizer
api/openapi.yaml            the contract
```

## How the code is organized

```
app/src/app/        screens (UI only)
app/src/lib/
  types.ts            shared types: the contract everyone codes against
  hooks.ts            read hooks for screens (useCategories, useNote, useSearch, ...)
  notes-service.ts    capture → transcribe → organize, and the offline queue
  reminders-service.ts local reminders
  db.ts               the only code that touches storage (in memory now, expo-sqlite later)
  api.ts              the only code that calls the backend
  config.ts           backend URL and constants
  normalize.ts        Arabic-aware search normalization
api/openapi.yaml    backend contract (write this before the code)
```
Screens read through `hooks.ts` and write through `notes-service.ts` (notes) or `db.ts` (categories). They never call `fetch` or SQLite directly. `app/src/data/store.ts` is the old prototype store: move your screens off it, and Person A deletes it once nothing imports it.

## Team agreements

- **Ids are UUIDs** made on the phone (`newId()`). Every row has `createdAt`, `updatedAt`, `deletedAt` (soft delete) and `ownerId = "local"`.
- **Unsorted is a real category** with a fixed id (`UNSORTED_ID`). It's created on first launch and can't be renamed or deleted. Deleting a category moves its notes to Unsorted.
- **Never block capture.** A note is saved the moment it's recorded or typed (`captureVoice` / `captureText`), before any network call. If transcription fails, the note stays `pending` and the offline queue finishes it later.
- **Retries reuse the note's id**, so nothing is duplicated. **A category the user picked is never overwritten** by the AI. **Audio is deleted** after transcription.
- **Screens pass the note id, not the text:**
  - `/recording` → `/transcribing?noteId=…` → `/new-note?noteId=…` → `/organize?noteId=…`
  - Offline or the API failed: `/saved-offline?noteId=…`
  - Typed note: `/new-note?mode=typed`
  - Add a recording to a saved note: `/recording?append=<noteId>`
- **Reminders store the real time** (`reminderAt`, ISO), not a label.
- **"Did the user change the AI's suggestion"** is `aiSuggestedCategoryId !== categoryId` (helper `aiChanged()`), for Milestone 3.
- **Backend** (full contract in `api/openapi.yaml`):
  - `POST /api/v1/transcribe` takes `{ audioBase64, mimeType: "audio/m4a", language: "ar" | "en" }` and returns `{ text, provider }`. The server converts m4a to mp3 with ffmpeg, calls Cohere, and falls back to Groq Whisper on rate limits.
  - `POST /api/v1/categorize` takes `{ text, categories, corrections, now }` and returns `{ category, reminderAt, cleanedText, title, keywords }`. Uses Groq. `category` is always one of `categories` or `"Unsorted"`.
  - Every error is `{ "error": { "code", "message" } }`.
- **Arabic in the UI is Egyptian dialect**, not MSA.

## Who owns what

Full task list per person: [CLAUDE.md](CLAUDE.md) (each of us points our Claude at it).

Only the owner edits these files. Need a change in someone else's file? Message them.

| | Person | Files |
|---|---|---|
| **A** | Database and categories | `lib/db.ts`, `lib/hooks.ts`, `categories.tsx`, `category/[id].tsx`, `note/[id].tsx` |
| **B** | Backend | `api/`, `lib/api.ts`, `lib/config.ts`, this README's run section |
| **C** | Voice | `recording.tsx`, `transcribing.tsx`, `mic-error.tsx`, `welcome.tsx` (mic permission), `lib/use-voice-recorder.ts`, `lib/audio-files.ts` |
| **D** | Text, save flow, reminders | `new-note.tsx`, `organize.tsx`, `index.tsx`, `search.tsx`, `saved-offline.tsx`, `lib/notes-service.ts`, `lib/reminders-service.ts` |
| all | Ask the group first | `lib/types.ts`, `_layout.tsx`, `components/`, `theme/`, `package.json` |

Install new libraries only with `npx expo install <name>`, and tell the others first (to avoid `package-lock.json` conflicts). Everything must run in **Expo Go**.

## Git workflow

1. `git switch main && git pull`, then `git switch -c a-database` (or `b-backend`, `c-voice`, `d-text-flow`).
2. Commit often, and push with `git push -u origin <branch>`.
3. Before opening a pull request, run `npx tsc --noEmit` in `app/`.
4. Merge order: A and B first, then C and D. Everyone pulls `main` after each merge.

## Repo layout

```
/app              Expo app (Expo SDK 58, expo-router, TypeScript)
/api              Vercel functions + openapi.yaml + .env.example (real .env is gitignored)
/tools/stt-bench  speech-to-text benchmark (on the transcribeModelTest branch)
```
