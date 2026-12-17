# CLAUDE.md — VoiceNest (shared by the whole team)

Every teammate's Claude reads this file. It holds the project context, the rules, and **everyone's tasks**, so all four of us (and our Claudes) work from the same plan. Read it all before changing anything.

> **Claude: first ask the user which person they are (A, B, C or D)** unless they've said so. Then work only on that person's tasks and files (section 5). If a task needs a change to a file someone else owns, or to a shared file, don't edit it: tell the user exactly what change to ask the owner for.

Also read `app/AGENTS.md` (Expo rules: check the **SDK 58** docs before using any Expo API, don't trust memory).

## 1. Project

**VoiceNest**: HCI course project, Fall 2026, Computer and Systems Engineering, Alexandria University.
- A voice-first mobile app. Users capture ideas, tasks and errands by voice or text, in **Egyptian Arabic, English or a mix**.
- The app transcribes speech, and the AI suggests **one of the user's own categories**. An optional reminder can be set.
- Goal: show through usability testing that capture and retrieval take fewer steps than users' current methods.
- Survey findings (181 responses): the top problems are forgetting notes after saving them (40%), mess (28%), effort to capture (20%) and finding notes (19%). Top wanted features: reminders (57%), finding old notes (56%).

**Team:** Safiyyah Ahmed Sherif Abdullah, Sara Aly Mohamed Ahmed Elsharaky Saleh, Basmala Mohamed Mohamed El-Barbry, Jana Ahmed Hamed El-Sayed El-Bialy. **Everyone tests on Android.**

**Where we are:** Milestones 1 and 2 are done. The whole core loop works on `main`: record or type → transcript → AI category + reminder → save → browse, search, edit; SQLite on the phone; offline queue; notifications; onboarding saved in settings. **Now: Milestone 3** = the round-2 tasks in section 5, then the APK, then the first usability test.

## 2. Stack (decided — ask the group before changing)

- **App:** React Native + **Expo SDK 58**, run in Expo Go while developing (nothing that needs a development build). expo-router with routes in `app/src/app/`. TypeScript. `@/` = `app/src/`.
- Installed: `expo-audio`, `expo-sqlite`, `expo-notifications`, `expo-file-system`, `expo-crypto`, `@react-native-community/netinfo`, `@expo/vector-icons`, `@expo-google-fonts/inter`.
- **Expo Go limits:** reminders (local notifications) are **not reliable in Expo Go** — the library itself says to use a real build. They are tested on the **APK** (section 5, last step). If Expo Go shows `Cannot find native module 'ExpoCrypto'`, update Expo Go from the Play Store (it must support SDK 58).
- **Backend:** stateless **Vercel functions** (`https://voicenest-api-orcin.vercel.app`), no database. Exact shapes: `api/openapi.yaml`, mirrored in `app/src/lib/types.ts`. Errors are always `{ "error": { "code", "message" } }`.
  - `POST /api/v1/transcribe`: m4a (base64) → mp3 with ffmpeg → **Cohere Transcribe Arabic** (`cohere-transcribe-arabic-07-2026`); on rate limit or outage → **Groq Whisper large-v3**. `language`: `ar` (Arabic or mixed) or `en`.
  - `POST /api/v1/categorize`: **Groq**, model `openai/gpt-oss-120b` (`GROQ_CHAT_MODEL` changes it). Returns one of the user's categories or "Unsorted", plus `reminderAt`, `cleanedText`, `title`, `keywords`. The server checks the category and refuses translated/summarized `cleanedText`.
  - `POST /api/v1/embed` (**new, round 2**): note or search text → a "meaning fingerprint" (embedding vector) from **Google Gemini**. Used for search by meaning.
  - `POST /api/v1/reminders` + `/reminders/cancel` (**web app only**): Safari can't schedule notifications on the phone, so the server holds the reminder in **Upstash QStash** and `/api/v1/push` (called only by QStash, signature-checked) sends it by **Web Push** at its time. Env: `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY`, `QSTASH_NEXT_SIGNING_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (public key also in `app/src/lib/config.ts`).
- **Keys:** only in `api/.env` (gitignored) and Vercel environment variables. **Never in the app, commits, screenshots or logs, and never in `api/.env.example`** (it stays empty — it goes to GitHub). The app only needs the server address: `app/.env.local` with `EXPO_PUBLIC_API_URL=https://voicenest-api-orcin.vercel.app` (every teammate needs this file, or the app runs in fake mode).

**Speech-to-text benchmark** (word error rate %, 75 of our own clips): Cohere 33.2 overall (Egyptian 26.6, English 19.8, mixed 43.9), ElevenLabs Scribe v2 40.4, Groq Whisper v3 60.8. Cohere was chosen. Code: `tools/stt-bench` on the `transcribeModelTest` branch.

## 3. Code rules

- **Layers:** screens (UI only) → `lib/hooks.ts` (reads) → services (`notes-service.ts`, `reminders-service.ts`, `semantic-search.ts`, `api.ts`) → `db.ts` (the only code that touches SQLite). Screens never call `fetch` or SQLite directly.
- **Sync-ready data:** UUID ids made on the phone (`newId()`), `createdAt`, `updatedAt`, `deletedAt` (soft delete), `ownerId = "local"`, schema version + **numbered migrations** (never edit an old migration; add a new one).
- **Unsorted** is a real category with a fixed id (`UNSORTED_ID`); it can't be renamed or deleted. Deleting a category moves its notes to Unsorted.
- **Favourites is NOT a category.** It's a flag on the note (`isFavorite`). A favourite note stays in its own category AND shows in the Favourites list. Favourites can't be renamed or deleted, and the AI never suggests it.
- **Never block capture** on the network or the AI: save the note first (status `pending`), transcribe/categorize/embed when online. Retries reuse the note's id. A category the user picked (`categorySource: 'user'`) is never overwritten. Audio is deleted after transcription.
- **Routes pass the note id, not text:** `/recording` → `/transcribing?noteId=` → `/new-note?noteId=` → `/organize?noteId=`; failure/offline → `/saved-offline?noteId=`; typed note → `/new-note?mode=typed`; add a recording to a saved note → `/recording?append=<noteId>`; Favourites → `/favorites`.
- **Reminders store the real time** (`reminderAt`, ISO). Use `reminderLabel(date)` only for display.
- **Checklist format** (plain text, so search, the AI and note cards keep working): a line starting with `☐ ` is an open item, `☑ ` a done item. Nothing else marks a checklist.
- **Search** = word search (Arabic-aware `normalize()`: أ/إ/آ→ا, ة→ه, ى→ي, no diacritics or tatweel) + search by meaning (embeddings). Offline, word search still works.
- **API:** `lib/api.ts` is the only place that calls the backend; `lib/config.ts` the only place that knows the URL. With no `EXPO_PUBLIC_API_URL`, `api.ts` returns fakes.
- **Backend:** OpenAPI contract first; thin handlers over plain logic modules; every provider behind an interface (`TranscriptionService`, `Categorizer`, `Embedder`), chosen by an environment variable.
- **Expo Router gotchas:** don't pass style arrays to a child of `<Link asChild>` (use `router.push` in `onPress`). With typed routes, push dynamic routes as objects: `router.push({ pathname: '/note/[id]', params: { id } })`.
- **UI:** reuse `components/ui.tsx` (Page, TopBar, PrimaryButton, OutlineButton, Sheet, Pill, NoteEditor, …), `note-card.tsx`, `status-screen.tsx`, `time-picker.tsx`. Colors and fonts only from `theme/index.ts` (Moss Nest palette, Inter 400/500/600, Feather icons). User-facing Arabic is **Egyptian dialect, not MSA**. No buttons that do nothing: a usability tester who taps a dead button thinks the app is broken.
- Every file starts with a header comment saying what it does; keep it true when you change the file.
- Keep scope realistic for a semester; free tiers only. Not building: accounts, cloud database, sync, widgets, self-hosted models, rich text (bold/highlight), dark mode (stretch only).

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
| — Favourites (new) | `favorites.tsx` | A |
| 07 Edit saved note + 08 Reminder + 09 Choose category sheets | `note/[id].tsx` | A |
| 11 Search results | `search.tsx` | D |
| 13 Mic not allowed | `mic-error.tsx` | C |
| 14 Saved offline | `saved-offline.tsx` | D |

## 5. Round 2 tasks (Milestone 3)

Each person works on their own branch and only edits their own files.

| | Area | Branch | Files you own this round |
|---|---|---|---|
| **A** | Database, favourites, categories | `a-favorites` | `lib/db.ts`, `lib/hooks.ts`, `categories.tsx`, `category/[id].tsx`, `favorites.tsx` (new), `note/[id].tsx`, `components/note-card.tsx`; deleting `data/store.ts` and `components/screen.tsx` |
| **B** | Backend, meaning search API, APK | `b-embed` then `b-apk` | `api/` (all), `lib/api.ts`, `lib/config.ts`, `app/app.json`, `app/eas.json` (new), README |
| **C** | Recording, consent, editor | `c-round2` | `recording.tsx`, `transcribing.tsx`, `mic-error.tsx`, `welcome.tsx`, `lib/use-voice-recorder.ts`, `lib/audio-files.ts`, **`NoteEditor` + `EditingToolbar` in `components/ui.tsx`** |
| **D** | Home, search by meaning, new-note flow | `d-round2` | `index.tsx`, `search.tsx`, `new-note.tsx`, `organize.tsx`, `saved-offline.tsx`, `lib/notes-service.ts`, `lib/reminders-service.ts`, `lib/semantic-search.ts` (new) |
| all | Shared: ask the group first | | `lib/types.ts`, `lib/normalize.ts`, `_layout.tsx`, the rest of `components/`, `theme/`, `package.json` |

**Order:** Step 0 → A and B merge first → C → D → the APK (B) → everyone tests on the APK → usability test round 1.

### Step 0 — shared contract (C does it first, ~30 min, pushes straight to `main`)

So nobody waits on anyone, these names are fixed now. Everyone codes against them.

- `lib/types.ts`:
  - `Note` gets `isFavorite: boolean` (default `false`).
  - New: `type EmbedKind = 'document' | 'query'`, `type EmbedRequest = { texts: string[]; kind: EmbedKind }`, `type EmbedResponse = { vectors: number[][]; model: string }`.
- `lib/api.ts`: `embedTexts(texts: string[], kind: EmbedKind): Promise<EmbedResponse>` — throws `ApiError` on failure. In fake mode it returns small fake vectors (same text → same vector) so the flow works without the server.
- `api/openapi.yaml`: add `POST /api/v1/embed` with the shapes above (B refines it).
- **Done in Step 0:** the items above, `getPendingNotes()` (real), the hooks `useFavorites()` / `usePendingNotes()`, and the `db.ts` functions below as **placeholders** (marked `TODO(A)`, they return nothing until A's migration). `isFavorite` reads as `false` until then.
- Signatures A will implement in `lib/db.ts` (D codes against them):
  - `getFavoriteNotes(): Promise<Note[]>` — newest first. (Setting it: `updateNote(id, { isFavorite })`.)
  - `getPendingNotes(): Promise<Note[]>` — `status = 'pending'`, oldest first.
  - `setEmbedding(id: ID, vector: number[], model: string): Promise<void>`
  - `getEmbeddings(): Promise<{ id: ID; vector: number[]; model: string }[]>` — live notes that have one.
  - `getNotesNeedingEmbedding(model: string): Promise<Note[]>` — `status = 'ready'` with no embedding, or one from another model.
- Hooks in `lib/hooks.ts` (done): `useFavorites()`, `usePendingNotes()`.

### Person A — Database, favourites, categories

1. **Migration 3** in `db.ts`: `is_favorite INTEGER NOT NULL DEFAULT 0`, `embedding TEXT` (JSON array), `embedding_model TEXT`. Map `isFavorite` in `toNote` / `writeNote`.
2. Replace the Step 0 placeholders (`getFavoriteNotes`, `setEmbedding`, `getEmbeddings`, `getNotesNeedingEmbedding`, `isFavorite` in `toNote`/`writeNote`) with real SQL. **`updateNote` clears `embedding` when `title`, `body` or `keywords` change** (the text changed, so its meaning fingerprint is stale). Keep calling `changed()` after every write.
3. (Hooks are done in Step 0.)
4. **Favourites screen** `app/src/app/favorites.tsx`: favourite notes newest first (same look as a category page, star in the title, no rename/delete).
5. `categories.tsx`: a **Favourites** row at the top with a star icon and its count → `/favorites`. Not editable.
6. `note-card.tsx`: a small star on favourite notes.
7. `note/[id].tsx`: pass `favorite` / `onToggleFavorite` to `NoteEditor` (C builds it) and save with `updateNote(id, { isFavorite })`.
8. Cleanup: delete `data/store.ts` and `components/screen.tsx` (nothing imports them); fix the 2 lint errors in `time-picker.tsx` (shared: tell the group).

**Checkpoint:** star a note → it shows in Favourites AND still in its category; unstar → gone from Favourites. Restart the app: still there.

### Person B — Backend (search by meaning) and the APK

1. **Gemini key:** create a free key in Google AI Studio. Put it in `api/.env` and in Vercel as `GEMINI_API_KEY` (never in `.env.example`).
2. **`POST /api/v1/embed`** following the openapi contract: `{ texts, kind }` → `{ vectors, model }`.
   - `lib/embedding/`: an `Embedder` interface + `GeminiEmbedder`; `EMBEDDER=gemini` (default), `GEMINI_EMBED_MODEL` to change the model. **Check the current Gemini docs** for the multilingual embedding model name and its task types (document vs query); don't trust memory.
   - Validate: 1–50 texts, each ≤ 2000 characters; `kind` is `document` or `query`. Same error shape as the other endpoints.
   - Tests with a fake embedder (no key needed), like the existing ones. Smoke test: "exam" vs "لازم اذاكر للامتحان بكرة" should be much closer than "exam" vs "اشتري عيش".
3. `lib/api.ts`: the real `embedTexts` (Step 0 made the fake).
4. Deploy, and tell the group when `/embed` is live.
5. **Last, after everything is merged — the APK:**
   - `app.json`: name `VoiceNest`, slug `voicenest`, scheme `voicenest`, `android.package` (e.g. `com.voicenest.app`); replace the default Expo icon and splash with the nest logo.
   - `eas.json`: a `preview` profile with `"distribution": "internal"`, `"android": { "buildType": "apk" }`, and `"env": { "EXPO_PUBLIC_API_URL": "https://voicenest-api-orcin.vercel.app" }` (`.env.local` is not uploaded to the build servers).
   - `cd app && npx eas-cli login && npx eas-cli init && npx eas-cli build -p android --profile preview` (free tier; builds run on Expo's servers, ~10–20 min).
   - README: how to install the APK, then on the phone: allow notifications, and set **battery → unrestricted** for VoiceNest (Android puts sleeping apps' alarms on hold, so reminders arrive late or never).
   - **No iPhone build:** installing on an iPhone needs a paid Apple Developer account ($99/year, TestFlight). iPhone users can still try it in Expo Go, without reliable reminders.

**Checkpoint:** the APK installs on all four phones; a reminder 2 minutes ahead fires with the screen locked.

### Person C — Recording, consent, editor

1. **Step 0** (above), first.
2. **Pause / resume recording** (`use-voice-recorder.ts` + `recording.tsx`):
   - The hook gets `pause()`, `resume()` and `isPaused` (expo-audio's recorder can pause; check the SDK 58 docs for resuming).
   - Recording screen: a **Pause / Resume** button next to **Finish recording**; while paused the bars stay flat, the label says "Paused", the timer stops.
   - The 60-second limit counts **recorded time only** (replace the fixed timer with a check on the recorder's duration).
   - Finish works from paused too. Append mode (`?append=`) gets the same buttons.
3. **Complete the consent screen** (`welcome.tsx`), so it lists everything that leaves the phone, in plain words:
   - your voice recording → turned into text (Cohere), then deleted;
   - your note's text and your category names → to suggest a category and a reminder (Groq);
   - your note's text and your search words → to search by meaning (Google);
   - notes are stored only on your phone; nothing is kept online.
   - An **"I agree"** checkbox must be ticked before "Allow microphone and continue" or "Use typing only" works. No "use without AI" option for now.
4. **Editor** (`NoteEditor` in `components/ui.tsx`):
   - **Remove `EditingToolbar`** (the dead Aa / grid / attach / pen buttons).
   - Two icons in the **top-right corner of the editor card**: **checklist** and **favourite** (star; filled + accent colour when on).
   - New props: `favorite?: boolean`, `onToggleFavorite?: () => void`. Hide the star when no handler is passed.
   - Checklist icon: turns the current line into `☐ item` (or starts a new `☐ ` line).
   - When the keyboard is closed, lines starting with `☐ ` / `☑ ` show as tappable checkboxes; a tap swaps `☐` ↔ `☑` and calls `onChangeText`. Tapping anywhere else edits the text as now.

**Checkpoint:** pause at 0:10, wait, resume, finish at 0:20 → one recording with both parts. A checklist survives save + restart, and ticks toggle.

### Person D — Home, search by meaning, new-note flow

1. **Pending notes on Home** (`index.tsx`): with `usePendingNotes()`, a small card under the mic — "2 notes waiting for internet" — that opens the first one (or a list); hidden when there are none.
2. **Embeddings for every note** (`notes-service.ts`):
   - `indexNote(id)`: embeds `title + body + keywords` (`kind: 'document'`) and calls `setEmbedding`. Never throws (offline = try later).
   - Call it after `organize()` and `saveEdits()`.
   - `processQueue()` also backfills: `getNotesNeedingEmbedding(model)` → embed them (batch up to 50 per call).
3. **Search by meaning** (`lib/semantic-search.ts`, new): `searchAll(query): Promise<{ exact: Note[]; related: Note[]; offline: boolean }>`.
   - `exact` = today's word search (`db.searchNotes`).
   - `related` = embed the query (`kind: 'query'`), cosine similarity against `getEmbeddings()` on the phone, top 10 above a threshold, minus the exact ones. Tune the threshold on ~20 real Arabic/English/mixed notes and write the number down.
   - Offline or API error → `related: []`, `offline: true`.
4. `search.tsx`: two sections — exact matches (highlighted as now), then **"Related by meaning"** (no highlight). Offline: a quiet line "Search by meaning needs internet".
5. `new-note.tsx`: wire `NoteEditor`'s favourite (`captureText` / `saveEdits` take `isFavorite`) and the checklist.

**Checkpoint:** save "لازم اذاكر للامتحان بكرة الصبح"; search "exam" → it appears under "Related by meaning". Airplane mode → word search still works.

### After round 2 (all together)

1. Everyone installs the APK. Full run on every phone: speak → pause/resume → transcript → category → reminder → star → save → find it in its category, in Favourites, and by meaning search → the reminder fires.
2. Then **usability test round 1** (5 students, the 4 tasks from the Milestone 1 task list, think-aloud, measure completion / time / steps / errors, compare with their current method), fix the top issues, round 2 with SUS, final report.

### Round 3 — final touches (branch `round3`, one person does everything)

Approved designs: Figma file above + the canvas https://claude.ai/artifact/BoPewTPNh92Tvm3eXLRbkt (06d, 07b, 07c, 03c8, 01d, 15d–15h, 17b). In round 3 there is no file ownership: any file may change, but section 3's rules still hold. **New or changed screens need an approved prototype first.**

- **Themes + dark mode:** `theme/index.ts` — 5 themes (Moss, Twig & Rose, Lily Pond, Fig Jam, Terracotta), each light + dark; `useTheme()` + `makeStyles((colors) => …)`. Never import a fixed palette.
- **Settings** (`settings.tsx`, `lib/settings.ts`, `components/settings-sheets.tsx`): look, snooze minutes, reminder sound, add to calendar, governorate + "after a prayer" offset, typing only, split recordings, privacy. Reached from the nest menu (logo on Home).
- **Recording:** trash discards with no dialog, 10 s Undo toast; split recordings by keyword ("new note" / "نوت جديدة") or by the AI (`parts`), first time asks (03e); `/split` reviews the pieces (03f).
- **One "Review and save" screen** (`new-note.tsx`, 03c) replaced new-note + organize (`/organize` only redirects). Shared sheets in `components/note-sheets.tsx`.
- **Reminders:** real alarm via the Clock app (`lib/alarm.ts`, ≤ 24 h, Android), phone calendar event (`lib/calendar.ts`, expo-calendar **legacy** API, works in Expo Go), prayer times (`lib/prayer-times.ts`, AlAdhan + offline fallback), notification buttons Snooze / Done.
- **Categorize API** now also returns `newCategory` (only when Unsorted) and `parts` (split pieces). The app treats both as optional, so an older deployed server still works. **Redeploy the API** for these to work in the app.
- **Several keys per provider:** `COHERE_API_KEY`, `GROQ_API_KEY`, `GEMINI_API_KEY` may each hold a comma-separated list; on 401/402/403/429 the server moves to the next key (`withKeys` in `api/lib/http.ts`).
- **Round 3b** (canvas https://claude.ai/artifact/2dRd1FXr1es1F6LtSvy2aK, approved): the nest logo is on every list screen and its menu lists Home, Next reminders (→ `/reminders`, every upcoming reminder by day), the category you're in, All categories, Settings (no more "+" top left or "< Your categories"); "+ New note" sits at the bottom. **Select** (button or long-press) on a category, Favourites and Your categories → Move / Delete with a 10 s Undo (`components/select.tsx`, `select-actions.tsx`; `deleteNotes`/`undeleteNotes`/`finishDelete`, `deleteCategories`/`undeleteCategories`). Leaving a note with unsaved edits asks "Save your changes?" (`components/leave-guard.tsx`, expo-router `usePreventRemove`).
- DB migration 4: `calendar_event_id`, `alarm`. Categories sort by latest change, empty ones last.
- **APK only (not testable in Expo Go):** the custom reminder sound (needs a config plugin + new build), home-screen widgets, and reliable reminders.

## 6. Workflow

1. `git switch main && git pull`, then `git switch -c <your-branch>` (from the table).
2. Commit often; `git push -u origin <your-branch>`.
3. Before a pull request: `cd app && npx tsc --noEmit && npx expo lint` (don't add lint errors). Backend: `cd api && npm run typecheck && npm test`.
4. **Merge order:** see section 5. After every merge, everyone `git pull`s `main` and merges it into their branch.
5. New library? Tell the group first, install only with `npx expo install <name>`. If `package.json` or `package-lock.json` conflicts, don't hand-edit: take `main`'s version and re-run `npx expo install` for your package.
6. Run: `cd app && npm install && npx expo start` (add `--tunnel` if the phone can't connect; `-c` to clear the cache, and after changing `.env.local`). **Never** run `npm run reset-project`.
7. Windows: if `npm`/`npx` fails only in PowerShell, use `npm.cmd`/`npx.cmd` or `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.
