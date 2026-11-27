# CLAUDE.md — VoiceNest (shared by the whole team)

Every teammate's Claude reads this file. It holds the project context, the rules, and **everyone's tasks**, so all four of us (and our Claudes) work from the same plan. Read it all before changing anything.

> **Claude: first ask the user which person they are (A, B, C or D)** unless they've said so. Then work only on that person's tasks and files (section 5). If a task needs a change to a file someone else owns, or to a shared file, don't edit it: tell the user exactly what change to ask the owner for.

Also read `app/AGENTS.md` (Expo rules: check the **SDK 58** docs before using any Expo API, don't trust memory).

## 1. Project

**VoiceNest**: HCI course project, Fall 2026, Computer and Systems Engineering, Alexandria University.
- A voice-first mobile app. Users capture ideas, tasks and errands by voice or text, in **Egyptian Arabic, English or a mix**.
- The app transcribes speech, and the AI suggests **one of the user's own categories**. An optional reminder can be set.
- Goal: show through usability testing that capture and retrieval take fewer steps than users' current methods.
- Survey findings (181 responses): the top problems are forgetting notes after saving them (40%), mess (28%), effort to capture (20%) and finding notes (19%).

**Team:** Safiyyah Ahmed Sherif Abdullah, Sara Aly Mohamed Ahmed Elsharaky Saleh, Basmala Mohamed Mohamed El-Barbry, Jana Ahmed Hamed El-Sayed El-Bialy; Salma Zekri helps. **Everyone tests on Android.**

**Done so far:** Milestone 1 (survey, personas, speech-to-text benchmark, sketches, Figma prototype); all Figma screens built in the app; manual reminder time picker; Step 0 shared contract (`app/src/lib/`, `api/openapi.yaml`).

## 2. Stack (decided — ask the group before changing)

- **App:** React Native + **Expo SDK 58 in Expo Go** (nothing that needs a development build). expo-router with routes in `app/src/app/`. TypeScript. `@/` = `app/src/`.
- Packages already installed: `expo-audio`, `expo-sqlite`, `expo-notifications`, `expo-file-system`, `expo-crypto`, `@expo/vector-icons`, `@expo-google-fonts/inter`. Still to add: `@react-native-community/netinfo` (Person D).
- **Backend:** two stateless **Vercel functions**, no database.
  - `POST /api/v1/transcribe`: m4a (base64) → mp3 with ffmpeg (`ffmpeg-static`) → **Cohere Transcribe Arabic** (`cohere-transcribe-arabic-07-2026`). Cohere does not accept m4a. `language` is required: `ar` for Arabic or mixed, `en` for English. Trial limits 5/min and 1,000/month; on a rate-limit error, fall back to **Groq Whisper large-v3**.
  - `POST /api/v1/categorize`: **Groq**, not Cohere. Model `openai/gpt-oss-120b` (our Groq key has no Llama chat models; change with the `GROQ_CHAT_MODEL` env var). Input: text, the user's categories, recent corrections (few-shot). Output: one of the categories or "Unsorted", plus `reminderAt`, `cleanedText`, `title`, `keywords`. The server validates the category is in the list.
  - Exact shapes: `api/openapi.yaml` (mirrored in `app/src/lib/types.ts`). Errors are always `{ "error": { "code", "message" } }`.
- **Keys:** only in `api/.env` (gitignored) and Vercel environment variables. Never in the app, commits, screenshots or logs. ⚠️ The old Cohere and Groq keys were exposed in a screenshot: **rotate them** before deploying.

**Speech-to-text benchmark** (word error rate %, 75 of our own clips): Cohere 33.2 overall (Egyptian 26.6, English 19.8, mixed 43.9), ElevenLabs Scribe v2 40.4, Groq Whisper v3 60.8. Cohere was chosen. Benchmark code: `tools/stt-bench` on the `transcribeModelTest` branch.

## 3. Code rules

- **Layers:** screens (UI only) → `lib/hooks.ts` (reads) → services (`notes-service.ts`, `reminders-service.ts`, `api.ts`) → `db.ts` (the only code that touches SQLite). Screens never call `fetch` or SQLite directly.
- **Sync-ready data:** UUID ids made on the phone (`newId()`), `createdAt`, `updatedAt`, `deletedAt` (soft delete), `ownerId = "local"`, schema version + migrations.
- **Unsorted** is a real category with a fixed id (`UNSORTED_ID`); it can't be renamed or deleted. Deleting a category moves its notes to Unsorted.
- **Never block capture** on the network or the AI: save the note first (status `pending`), transcribe/categorize when online. Retries reuse the note's id (no duplicates). A category the user picked (`categorySource: 'user'`) is never overwritten. Audio is deleted after transcription.
- **Routes pass the note id, not text:** `/recording` → `/transcribing?noteId=` → `/new-note?noteId=` → `/organize?noteId=`; failure/offline → `/saved-offline?noteId=`; typed note → `/new-note?mode=typed`; add a recording to a saved note → `/recording?append=<noteId>`.
- **Reminders store the real time** (`reminderAt`, ISO) from the `TimePicker`, not a label. Use `reminderLabel(date)` only for display.
- **Arabic-aware search:** `lib/normalize.ts` (أ/إ/آ→ا, ة→ه, ى→ي, strip diacritics and tatweel). Apply it to both query and text.
- **API:** `lib/api.ts` is the only place that calls the backend; `lib/config.ts` the only place that knows the URL. With no `EXPO_PUBLIC_API_URL`, `api.ts` returns fakes.
- **Backend:** OpenAPI contract first; thin handlers over plain logic modules; `TranscriptionService` and `Categorizer` behind interfaces, provider chosen by an environment variable.
- `app/src/data/store.ts` is the **old prototype store**. Move your screens off it to `lib/`. Person A deletes it once nothing imports it.
- **Expo Router gotchas:** don't pass style arrays to a child of `<Link asChild>` (use `router.push` in `onPress`). With typed routes, push dynamic routes as objects: `router.push({ pathname: '/note/[id]', params: { id } })`.
- **UI:** reuse `components/ui.tsx` (Page, TopBar, PrimaryButton, Sheet, Pill, ...), `note-card.tsx`, `status-screen.tsx`, `time-picker.tsx`. Colors and fonts only from `theme/index.ts` (Moss Nest palette, Inter 400/500/600, Feather icons). User-facing Arabic is **Egyptian dialect, not MSA**.
- Keep scope realistic for a semester; free tiers only. Not building: accounts, cloud database, sync, widgets, self-hosted models.

## 4. Screen ↔ Figma map

Figma file key `4GOsAvCl0acYOtrIhYNCDO`. Frames 402×756: Navigation bar (100) + Main + Actions bar (100).

| Figma | File | Owner |
|---|---|---|
| 00 Welcome and consent | `welcome.tsx` | C |
| 01 Home | `index.tsx` | D |
| 02 Recording, 10 Add recording to saved note | `recording.tsx` | C |
| 02b Transcribing | `transcribing.tsx` | C |
| 03 Edit new note, 03b Write a note | `new-note.tsx` | D |
| 04 / 04b Categorize and save + reminder | `organize.tsx` | D |
| 05 Your categories | `categories.tsx` | A |
| 06 Category | `category/[id].tsx` | A |
| 07 Edit saved note + 08 Reminder + 09 Choose category sheets | `note/[id].tsx` | A |
| 11 Search results | `search.tsx` | D |
| 13 Mic not allowed | `mic-error.tsx` | C |
| 14 Saved offline | `saved-offline.tsx` | D |

## 5. Tasks

Write your name next to your letter in the group chat. Each person works on their own branch and only edits their own files.

| | Area | Branch | Files you own |
|---|---|---|---|
| **A** | Database and categories | `a-database` | `lib/db.ts`, `lib/hooks.ts`, `categories.tsx`, `category/[id].tsx`, `note/[id].tsx`, deleting `data/store.ts` |
| **B** | Backend | `b-backend` | `api/` (all), `lib/api.ts`, `lib/config.ts`, README run section |
| **C** | Voice capture | `c-voice` | `recording.tsx`, `transcribing.tsx`, `mic-error.tsx`, `welcome.tsx`, `lib/use-voice-recorder.ts`, `lib/audio-files.ts` |
| **D** | Text flow, home, search, reminders | `d-text-flow` | `new-note.tsx`, `organize.tsx`, `index.tsx`, `search.tsx`, `saved-offline.tsx`, `lib/notes-service.ts`, `lib/reminders-service.ts` |
| all | Shared: ask the group first | | `lib/types.ts`, `lib/normalize.ts`, `_layout.tsx`, `components/`, `theme/`, `package.json` |

Everyone can start today: the fake `db.ts` and `api.ts` already behave like the real ones.

### Person A — Database and categories
1. Replace the inside of `lib/db.ts` with **expo-sqlite**. **Keep every exported function name and signature identical.**
   - Tables `categories` and `notes` with all the fields in `types.ts` (`keywords` as JSON text). A `schema_version` table and a `migrate()` that runs numbered migrations.
   - Seed on first launch: Unsorted (fixed `UNSORTED_ID`, `isSystem`) + University, Personal, Work, Ideas, Errands, Family. Drop the fake sample notes.
   - Keep calling `changed()` after every write so `hooks.ts` refreshes screens.
   - `searchNotes`: store a normalized copy of title + body + keywords (e.g. a `search_text` column filled with `normalize()`), query with `LIKE`.
   - Add a tiny key-value `settings` table + `getSetting(key)` / `setSetting(key, value)` (Person C needs it for onboarding). Tell the group when the signatures are in.
2. `categories.tsx` (Figma 05): list from `useCategories()` with note counts; "+" to add; rename and delete (not for Unsorted). Show errors from `addCategory`/`renameCategory` (duplicate, empty) inline.
3. `category/[id].tsx` (Figma 06): `useCategory(id)` + `useNotesByCategory(id)`, newest first. Show a small "pending" marker on notes with `status === 'pending'`.
4. `note/[id].tsx` (Figma 07–09): read with `useNote(id)`. Save with `organize(id, { categoryId, title, body, reminderAt })` from `notes-service`. The reminder sheet must keep the **Date** from `TimePicker` (and the presets) as `reminderAt` ISO; show it with `reminderLabel()`. Mic button → `router.push({ pathname: '/recording', params: { append: id } })`. Add a delete action that calls `discard(id)`.
5. When A, C and D have moved off it, delete `data/store.ts`.

**Checkpoint:** add a note, fully close the app, reopen: the note, its category and reminder are still there. Rename and delete a category; its notes land in Unsorted.

### Person B — Backend
1. Accounts on Vercel, Cohere and Groq. **Create new keys** (the old ones leaked). Put them in `api/.env` locally and in Vercel environment variables.
2. `api/package.json` (its own, separate from the app) with `ffmpeg-static`. Vercel functions in `api/v1/transcribe.(js|ts)` and `api/v1/categorize.(js|ts)` following `api/openapi.yaml` exactly.
3. Structure: thin handler → logic module. `TranscriptionService` interface with `CohereTranscriber` and `GroqWhisperTranscriber`; `Categorizer` interface with `GroqCategorizer`. Provider picked by env var (e.g. `TRANSCRIBER=cohere`).
4. Transcribe: decode base64 → write to `/tmp` → ffmpeg to mp3 → Cohere with `language`. On Cohere 429 → Groq Whisper large-v3. Return `{ text, provider }`.
5. Categorize: Groq (`openai/gpt-oss-120b`) with JSON output. Prompt includes the categories, the corrections as examples, and `now` (to turn "بكرة الساعة 10" into `reminderAt`). If the returned category isn't in the list → "Unsorted". Prompt must handle Egyptian Arabic, English and mixed text.
6. One error helper that always returns `{ error: { code, message } }` with the right status (400, 429, 502).
7. Deploy. Test both endpoints with curl/Postman, **including Arabic and mixed clips**. Put the URL in the README.
8. In `lib/api.ts`: replace the `readBase64` stub with `readAudioBase64` from `lib/audio-files.ts` (Person C writes it). Test the app with `EXPO_PUBLIC_API_URL` set in `app/.env.local`.
9. Later: the deferred cleanup test (run Cohere transcripts through a Groq cleanup prompt and re-score with `bench.py`); README run instructions; start the milestone report.

**Checkpoint:** both endpoints work from Postman with an Arabic clip, an English clip and a mixed one; a bad request returns the error shape.

### Person C — Voice capture
1. `lib/audio-files.ts`: `readAudioBase64(uri): Promise<string>` and `deleteAudio(uri): Promise<void>` using **expo-file-system** (check the SDK 58 docs for the current File API). Tell B and D when it's pushed (B uses the first; D swaps it into `notes-service.ts`).
2. `lib/use-voice-recorder.ts`: a hook around **expo-audio** — permission, start, stop (returns the m4a uri), elapsed seconds, a level value for the bars, auto-stop at `MAX_RECORDING_SECONDS` (60).
3. `welcome.tsx` (Figma 00): ask mic permission (the existing TODO). "Use typing only" hides the mic. Save onboarding with `setSetting` once Person A adds it (until then keep `store.ts`'s `onboarding`).
4. `recording.tsx` (Figma 02/10): real recording, timer, live bars. Permission denied → `/mic-error`.
   - New note: on Finish → `captureVoice(uri)` → `router.replace({ pathname: '/transcribing', params: { noteId } })`.
   - With `?append=<noteId>`: `appendRecording(noteId, uri)` → back to the note; on failure show the error with **Try again** and **Type it instead**.
5. `transcribing.tsx` (Figma 02b): call `transcribe(noteId)`. Success → `/new-note?noteId=`. Network/timeout error → `/saved-offline?noteId=` (the note is safe and the queue finishes it). Other errors → message with **Try again** / **Type it instead**.
6. `mic-error.tsx` (Figma 13): explain, a button to open settings, and "Type it instead" → `/new-note?mode=typed`.

**Checkpoint:** on an Android phone, record Arabic speech, see "Transcribing…", land on the edit screen with text. In airplane mode, land on "Saved offline" and the note exists.

### Person D — Text flow, home, search, reminders
1. `new-note.tsx` (Figma 03/03b): with `?noteId=` load via `useNote` and let the user edit; with `?mode=typed` start empty and call `captureText(text)` on Next. Then → `/organize?noteId=`.
2. `organize.tsx` (Figma 04/04b): categories from `useCategories()`; call `suggest(noteId)` and pre-select the result (Unsorted if it fails); let the user change it. If the AI returned `reminderAt`, pre-fill the reminder with it (replaces the fake "tomorrow" regex). Keep the **Date** from `TimePicker`/presets. On Save → `organize(noteId, { categoryId, title, reminderAt })` → home or the category.
3. `index.tsx` (Figma 01): mic → `/recording`, "Write a note instead" → `/new-note?mode=typed`, search bar → `/search`. Respect "typing only" from onboarding.
4. `search.tsx` (Figma 11): `useSearch(query)`; highlight matches; right-to-left for Arabic.
5. `saved-offline.tsx` (Figma 14): reassure, show the note is saved, back to home.
6. `reminders-service.ts`: **expo-notifications** local notifications (Expo Go on Android supports local, not push). Ask permission, schedule at `reminderAt` with the note title, return the id; cancel by id. Tapping the notification opens `/note/[id]`.
7. `notes-service.ts`: swap the `deleteAudio` stub for C's `lib/audio-files.ts`. Install `@react-native-community/netinfo` (`npx expo install`, tell the group first) and call `processQueue()` when the connection returns (ask the group to add the listener in `_layout.tsx`).

**Checkpoint:** type a note → suggested category → set a reminder 2 minutes ahead → save → it's in the category and the notification fires.

## 6. Workflow

1. `git switch main && git pull`, then `git switch -c <your-branch>` (from the table).
2. Commit often; `git push -u origin <your-branch>`.
3. Before a pull request: `cd app && npx tsc --noEmit && npx expo lint` (lint has some known errors in old screen files; don't add new ones in yours).
4. **Merge order:** A and B first, then C and D. After every merge, everyone `git pull`s `main` and merges it into their branch.
5. New library? Tell the group first, install only with `npx expo install <name>`. If `package.json` or `package-lock.json` conflicts, don't hand-edit: take `main`'s version and re-run `npx expo install` for your package.
6. Run: `cd app && npm install && npx expo start` (add `--tunnel` if the phone can't connect; `-c` to clear the cache). **Never** run `npm run reset-project`.
7. Windows: if `npm`/`npx` fails only in PowerShell, use `npm.cmd`/`npx.cmd` or `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

## 7. After everyone merges (all four together)

1. Full demo on `main`: **speak → transcript → edit → AI category → reminder → save → open the category → note is there → notification fires.**
2. Test at least 10 times on every phone, in Arabic, mixed and English, plus once in airplane mode (note must survive and finish when back online).
3. Fix crashes first, then visual details.
4. Record a 1–2 minute backup demo video; finish the milestone report; prepare the usability test (task script, step counts vs. current methods, "did the user change the AI's suggestion" from `aiChanged()`).
5. If time is short, cut in this order: category rename/delete, search highlighting, dark theme. The core capture loop comes first.

**Later / stretch:** dark theme (palette in `theme/index.ts` has dark values in the table below), Groq cleanup pass for transcripts.

| Token | Light | Dark |
|---|---|---|
| background | `#F4EFE6` | `#1C2117` |
| text | `#2E3524` | `#EDE6D8` |
| primary | `#5E6B3C` | `#A9B57E` |
| accent | `#A57A4F` | `#D8AE83` |
