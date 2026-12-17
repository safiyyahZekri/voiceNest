// Figma 03c · Review and save (one screen for typed and voice notes; it replaces 03 + 04).
//
// Ways in:
// - ?noteId=<id>: a voice note just transcribed (or one waiting in the queue).
// - ?mode=typed: an empty editor; the note is created only when the user taps "Save note".
// - &categoryId=<id> (from a category page, 03c4): that category is chosen, tagged "This category".
// - &favorite=1 (from Favourites): the note starts starred.
// The AI is asked about the text (suggestText) when the screen opens and again whenever the keyboard closes
// after the text changed (03c3; the save strip hides while typing). "Re-suggest" asks again on demand (03c2).
// From the answer: the category (unless the user picked one), the title, a reminder ("Detected"), the prayer
// a note hangs on ("after Maghrib" → governorate sheet the first time, then the real time, 04d / 04e), whether
// it should ring as an alarm, a new-category idea (shown on the strip as "+ New: Gym", 03c10, and in the sheet, 03c7) and, for recordings, an offer to split (03d / 03e).
// "Save note" → organize() stores everything, schedules the reminder (and alarm / calendar), opens the category.
// Leaving before saving asks "Save this note?" (03c9): Save, Keep editing or Discard (a recording is deleted).
// The first time a note gets here, once the whole screen shows (keyboard closed, AI answered, no sheet open),
// the Review and save tour (03g, components/tour.tsx) explains the editor icons, the category, the reminder,
// the alarm / calendar options (it opens the Reminder sheet for that step) and Settings.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Text, TextInput, View } from 'react-native';
import {
  CategorySheet,
  MoveMatchesSheet,
  ReminderSheet,
  SaveStrip,
  detectReminder,
  futureDate,
  makeIdeaCategory,
  reminderTitle,
  type Detected,
  type ReminderDraft,
} from '@/components/note-sheets';
import { useLeaveGuard } from '@/components/leave-guard';
import { Tour, editTour } from '@/components/tour';
import { GovernorateSheet, SplitDialog } from '@/components/settings-sheets';
import { Dialog, NoteEditor, OutlineButton, Page, PrimaryButton, Sub, Toast, TopBar, useKeyboardVisible } from '@/components/ui';
import { alarmPossible, asksForAlarm } from '@/lib/alarm';
import { useCategories, useNote } from '@/lib/hooks';
import {
  captureText,
  discard,
  organize,
  saveEdits,
  setSplit,
  splitSentences,
  suggestText,
  type Suggestion,
} from '@/lib/notes-service';
import { prayerPhrase } from '@/lib/prayer-times';
import { getSettings, updateSettings, useSettings } from '@/lib/settings';
import { UNSORTED_ID, type Category, type ID } from '@/lib/types';
import { fonts, lh, makeStyles, useTheme } from '@/theme';

const AI_WAIT_MS = 8000;
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);
}
const fallbackTitle = (body: string) => body.replace(/[☐☑]/g, '').trim().split(/\s+/).slice(0, 5).join(' ') || 'Untitled note';
const hasText = (body: string) => body.replace(/[☐☑]/g, '').trim().length > 0;

type SheetState =
  | { kind: 'none' }
  | { kind: 'category' }
  | { kind: 'reminder' }
  | { kind: 'governorate' }
  | { kind: 'splitAsk'; parts: string[] }
  | { kind: 'splitOffer'; parts: string[] }
  | { kind: 'move'; category: Category };

export default function ReviewAndSave() {
  const st = useSt();
  const colors = useTheme();
  const params = useLocalSearchParams<{
    mode?: string;
    noteId?: string;
    categoryId?: string;
    favorite?: string;
  }>();
  const noteId = params.noteId;
  const typed = !noteId;
  const { data: note, loading } = useNote(noteId ?? '');
  const { data: cats } = useCategories();
  const settings = useSettings();
  const typing = useKeyboardVisible();

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [favorite, setFavorite] = useState(params.favorite === '1');
  const [categoryId, setCategoryId] = useState<ID>(params.categoryId ?? UNSORTED_ID);
  const [fixed, setFixed] = useState(!!params.categoryId && params.categoryId !== UNSORTED_ID); // chosen before opening
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [detected, setDetected] = useState<Detected | null>(null);
  const [draft, setDraft] = useState<ReminderDraft>({
    at: null,
    alarm: false,
    fromNote: false,
  });
  const [sheet, setSheet] = useState<SheetState>({ kind: 'none' });
  const [toast, setToast] = useState<string | null>(null);
  const [made, setMade] = useState<string | null>(null); // "Made the category Gym" (03c11)
  const [madeId, setMadeId] = useState<ID | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const suggestedFor = useRef<string | null>(null); // the text the AI was last asked about
  const touchedCategory = useRef(false); // the user's choice beats a late AI answer
  const touchedReminder = useRef(false);
  const touchedTitle = useRef(false);
  const splitOffered = useRef(false);
  const createdId = useRef<ID | null>(null);
  const touchedBody = useRef(false); // the user typed in the editor: don't swap in the AI's cleaned text
  const lastAsk = useRef<{ text: string; aiIso: string | null } | null>(null); // waiting for a governorate
  // When the AI tidied a recording's transcript: both versions, and which one is showing. Gone once the user edits the text.
  const [tidy, setTidy] = useState<{ raw: string; clean: string; showingRaw: boolean } | null>(null);
  const filled = useRef(false);

  /** A time found in the note: use it unless the user already set the reminder themselves. */
  const offerTime = (d: Detected, text: string) => {
    setDetected(d);
    if (!touchedReminder.current)
      setDraft({
        at: d.date,
        alarm: asksForAlarm(text) && alarmPossible(d.date),
        fromNote: true,
      });
  };

  /** Reminder from the text: a prayer mention ("before Maghrib by 5 min") or the AI's time. */
  const applyReminder = async (text: string, aiIso: string | null, govId?: string) => {
    const r = await detectReminder(text, aiIso, govId);
    if (r.needsGovernorate) {
      lastAsk.current = { text, aiIso };
      setSheet({ kind: 'governorate' });
      return;
    }
    if (r.detected) {
      offerTime(r.detected, text);
      const s = getSettings();
      if (r.detected.prayer && !s.prayerToastShown) {
        setToast(
          `Reminder set for ${prayerPhrase(r.detected.prayer.prayer, r.detected.offset).toLowerCase()}. You can change the usual minutes in Settings › Prayer times.`,
        );
        void updateSettings({ prayerToastShown: true });
      }
    } else {
      setDetected(null);
      if (!touchedReminder.current) setDraft({ at: null, alarm: false, fromNote: false });
    }
  };

  const runSuggest = async (text: string, force = false) => {
    if (!hasText(text) || (!force && suggestedFor.current === text)) return;
    suggestedFor.current = text;
    setSuggesting(true);
    const s = await withTimeout(suggestText(text), AI_WAIT_MS);
    if (suggestedFor.current !== text) return; // a newer question is on its way
    setSuggesting(false);
    if (!s) return;
    setSuggestion(s);
    if (!fixed && !touchedCategory.current) setCategoryId(s.categoryId);
    if (!touchedTitle.current && s.title) setTitle((t) => t || s.title);

    // A recording's raw transcript ("<hesitation>", misheard words): show the AI's cleaned-up version
    // instead, until the user edits it themselves. A link swaps between the two versions.
    let finalText = text;
    if (!typed && !touchedBody.current && s.cleanedText.trim() && s.cleanedText !== text) {
      setTidy({ raw: text, clean: s.cleanedText, showingRaw: false });
      setBody(s.cleanedText);
      suggestedFor.current = s.cleanedText; // already asked about this text
      finalText = s.cleanedText;
    }

    await applyReminder(finalText, s.reminderAt);

    // A recording that mixes topics: offer to split it, once (Settings › Split recordings › AI).
    // The scissors in the editor stay there for splitting by hand any time.
    const cfg = getSettings();
    if (!typed && s.parts.length >= 2 && !splitOffered.current && (cfg.splitAI || !cfg.splitAsked)) {
      splitOffered.current = true;
      setSheet({ kind: cfg.splitAsked ? 'splitOffer' : 'splitAsk', parts: s.parts });
    }
  };

  // Fill the form once from the saved note (during render, React's "adjust state on new data" pattern)…
  const [filledFor, setFilledFor] = useState<ID | null>(null);
  if (note && filledFor !== note.id) {
    setFilledFor(note.id);
    setTitle(note.title);
    setBody(note.body);
    setFavorite(note.isFavorite);
    if (note.categorySource === 'user' && note.categoryId !== UNSORTED_ID) {
      setCategoryId(note.categoryId);
      setFixed(true);
    }
    const saved = futureDate(note.reminderAt);
    if (saved) setDraft({ at: saved, alarm: note.alarm, fromNote: false });
  }
  // …then ask the AI about it.
  useEffect(() => {
    if (!note || !filledFor) return;
    filled.current = true;
    if (futureDate(note.reminderAt)) touchedReminder.current = true; // keep the saved reminder
    // Starts the AI request (an external system); its "loading" flag is the only state set right away.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void runSuggest(note.body);
  }, [filledFor]); // eslint-disable-line react-hooks/exhaustive-deps

  // 03c3: the keyboard closed and the text changed → ask again.
  useEffect(() => {
    if (!typing && (typed || filled.current)) void runSuggest(body);
  }, [typing]); // eslint-disable-line react-hooks/exhaustive-deps

  const all = cats ?? [];
  const categoryName = all.find((c) => c.id === categoryId)?.name ?? 'Unsorted';
  const tag = fixed
    ? 'This category'
    : categoryId === madeId
      ? 'New'
      : suggestion && suggestion.categoryId === categoryId && categoryId !== UNSORTED_ID
        ? 'Suggested'
        : undefined;
  // 03c10: the AI chose Unsorted and has a name for a new category → "+ New: Gym" on the strip.
  const idea =
    !fixed &&
    categoryId === UNSORTED_ID &&
    suggestion?.newCategory &&
    !all.some((c) => c.name.toLowerCase() === suggestion.newCategory!.toLowerCase())
      ? suggestion.newCategory
      : null;
  const createIdea = async () => {
    if (!idea) return;
    const c = await makeIdeaCategory(idea);
    if (!c) return;
    touchedCategory.current = true;
    setCategoryId(c.id);
    setMadeId(c.id);
    setMade(`Made the category ${c.name}`);
    setSheet({ kind: 'move', category: c }); // 06d: offer matching Unsorted notes
  };
  const canSave = hasText(body);

  // 03g tour: starts once the whole screen is showing, then runs to the end even while its step 4 opens a sheet.
  const [touring, setTouring] = useState(false);
  const tourReady =
    !settings.editTourDone && !typing && !suggesting && sheet.kind === 'none' && hasText(body) && (typed || !!note);
  useEffect(() => {
    if (!tourReady || touring) return;
    const t = setTimeout(() => setTouring(true), 700);
    return () => clearTimeout(t);
  }, [tourReady, touring]);

  const reminderSub = [
    draft.at && draft.fromNote ? 'Detected from your note' : null,
    draft.at && draft.alarm ? 'Alarm' : null,
    draft.at && settings.calendar ? 'Calendar' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  // 03c9: leaving before "Save note" asks first. A recording is already a note, so Discard deletes it.
  const guard = useLeaveGuard({
    dirty: noteId ? !!note : hasText(body) || !!title.trim(),
    title: 'Save this note?',
    sub: "You haven't saved it yet. If you leave, it's gone.",
    saveLabel: 'Save note',
    discardLabel: 'Discard note',
    onSave: async () => {
      await save(); // leaves the screen itself when it worked; else the error shows here
      return false;
    },
    onDiscard: async () => {
      const id = noteId ?? createdId.current;
      if (id) await discard(id);
    },
  });

  const save = async () => {
    if (saving || suggesting || !canSave) return;
    if (draft.at && draft.at.getTime() <= Date.now()) {
      setError('That reminder time has already passed. Pick a later one.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      let id = noteId ?? createdId.current;
      if (!id) {
        const created = await captureText(body, title.trim(), favorite);
        createdId.current = created.id;
        id = created.id;
      }
      const saved = await organize(id, {
        categoryId,
        title: title.trim() || suggestion?.title?.trim() || fallbackTitle(body),
        body,
        reminderAt: draft.at ? draft.at.toISOString() : null,
        isFavorite: favorite,
        alarm: draft.alarm,
        ...(suggestion && {
          aiSuggestedCategoryId: suggestion.categoryId,
          keywords: suggestion.keywords,
        }),
      });
      if (saved.reminderAt && !saved.reminderNotificationId) {
        Alert.alert(
          'Reminder not set',
          'Notifications are off for voiceNest. Turn them on in your phone settings to get reminders.',
        );
      }
      guard.allowLeave();
      router.dismissAll();
      router.push({ pathname: '/category/[id]', params: { id: categoryId } });
    } catch {
      setError('We could not save your note. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  /** Open the split review: the AI's pieces if it found some, else one piece per sentence (merge from there). */
  const split = async (parts?: string[]) => {
    if (!hasText(body) || saving) return;
    let id = noteId ?? createdId.current;
    if (id) await saveEdits(id, { title: title.trim(), body, isFavorite: favorite });
    else {
      const created = await captureText(body, title.trim(), favorite);
      createdId.current = created.id;
      id = created.id;
    }
    const pieces =
      parts && parts.length >= 2
        ? parts
        : suggestion && suggestion.parts.length >= 2 && suggestedFor.current === body
          ? suggestion.parts
          : splitSentences(body);
    setSplit(id, pieces.length ? pieces : [body], parts ? 'ai' : 'hand');
    guard.allowLeave();
    router.replace({ pathname: '/split', params: { noteId: id } });
  };

  if (noteId && !note) {
    return (
      <Page header={<TopBar title="Review and save" back="/" />}>
        <Sub>{loading ? 'Loading your note…' : 'We could not find that note.'}</Sub>
      </Page>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <Page
        header={<TopBar title={fixed ? `New note in ${categoryName}` : 'Review and save'} back="/" />}
        actions={
          <>
            <SaveStrip
              idea={idea}
              onCreateIdea={() => void createIdea()}
              categoryName={categoryName}
              tag={tag}
              updating={suggesting && !fixed}
              onChangeCategory={() => setSheet({ kind: 'category' })}
              onResuggest={
                fixed || !hasText(body)
                  ? undefined
                  : () => {
                      touchedCategory.current = false;
                      void runSuggest(body, true);
                    }
              }
              reminderOn={!!draft.at}
              reminderText={draft.at ? reminderTitle(draft, detected) : 'Add a reminder'}
              reminderSub={reminderSub || undefined}
              onReminderPress={() => setSheet({ kind: 'reminder' })}
              onToggleReminder={(on) => {
                touchedReminder.current = true;
                if (!on) setDraft({ at: null, alarm: false, fromNote: false });
                else if (detected)
                  setDraft({
                    at: detected.date,
                    alarm: asksForAlarm(body) && alarmPossible(detected.date),
                    fromNote: true,
                  });
                else setSheet({ kind: 'reminder' });
              }}
            />
            {error ? <Text style={st.error}>{error}</Text> : null}
            <View style={{ flexDirection: 'row' }}>
              <PrimaryButton
                label={saving ? 'Saving…' : suggesting ? 'Finding a category…' : 'Save note'}
                onPress={save}
                style={!canSave || saving || suggesting ? { opacity: 0.5 } : undefined}
              />
            </View>
          </>
        }
      >
        <TextInput
          value={title}
          onChangeText={(t) => {
            touchedTitle.current = true;
            setTitle(t);
          }}
          placeholder="Untitled note"
          placeholderTextColor={colors.secondary}
          style={st.title}
        />
        <Sub size={12}>{typed || note?.source === 'text' ? 'Typed · Just now' : 'From your voice · Just now'}</Sub>
        {tidy ? (
          <Text style={st.cleaned}>
            {tidy.showingRaw ? 'Showing what you said · ' : 'Tidied up by AI · '}
            <Text
              style={st.cleanedLink}
              onPress={() => {
                touchedBody.current = true; // the user chose a version: the AI won't swap it again
                setBody(tidy.showingRaw ? tidy.clean : tidy.raw);
                setTidy({ ...tidy, showingRaw: !tidy.showingRaw });
              }}
              accessibilityRole="button"
            >
              {tidy.showingRaw ? 'Show tidied version' : 'Show what I said'}
            </Text>
          </Text>
        ) : null}
        <NoteEditor
          value={body}
          onChangeText={(t) => {
            touchedBody.current = true;
            setTidy(null); // the user's own edits: no version to swap back to
            setBody(t);
          }}
          favorite={favorite}
          onToggleFavorite={() => setFavorite((f) => !f)}
          onSplit={() => void split()}
          tourId="editor.tools"
        />
      </Page>
      {guard.element}

      {sheet.kind === 'category' ? (
        <CategorySheet
          categories={all}
          selected={categoryId}
          suggested={fixed ? categoryId : suggestion?.categoryId !== UNSORTED_ID ? suggestion?.categoryId : undefined}
          tag={fixed ? 'This category' : 'Suggested'}
          newCategory={suggestion?.newCategory}
          onSelect={(id) => {
            touchedCategory.current = true;
            setCategoryId(id);
            setSheet({ kind: 'none' });
          }}
          onCreated={(c) => setSheet({ kind: 'move', category: c })}
          onClose={() => setSheet({ kind: 'none' })}
        />
      ) : null}

      {sheet.kind === 'move' ? <MoveMatchesSheet category={sheet.category} onClose={() => setSheet({ kind: 'none' })} /> : null}

      {sheet.kind === 'reminder' ? (
        <ReminderSheet
          draft={draft}
          detected={detected}
          onDone={(d) => {
            touchedReminder.current = true;
            setDraft(d);
            setError('');
            setSheet({ kind: 'none' });
          }}
          onClose={() => setSheet({ kind: 'none' })}
        />
      ) : null}

      {sheet.kind === 'governorate' ? (
        <GovernorateSheet
          onClose={() => setSheet({ kind: 'none' })}
          onChosen={(gov) => lastAsk.current && void applyReminder(lastAsk.current.text, lastAsk.current.aiIso, gov)}
        />
      ) : null}

      {sheet.kind === 'splitAsk' ? (
        <SplitDialog onDone={({ ai }) => setSheet(ai ? { kind: 'splitOffer', parts: sheet.parts } : { kind: 'none' })} />
      ) : null}

      {sheet.kind === 'splitOffer' ? (
        <Dialog
          title={`This sounds like ${sheet.parts.length} notes`}
          sub="We found different topics in your recording. Split it so each one goes to the right place?"
          onClose={() => setSheet({ kind: 'none' })}
        >
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <OutlineButton label="Keep as one" onPress={() => setSheet({ kind: 'none' })} />
            </View>
            <PrimaryButton label={`Split into ${sheet.parts.length}`} onPress={() => split(sheet.parts)} style={{ flex: 1 }} />
          </View>
        </Dialog>
      ) : null}

      {toast ? <Toast text={toast} icon="moon" onTimeout={() => setToast(null)} bottom={250} /> : null}
      {made ? <Toast text={made} icon="check" onTimeout={() => setMade(null)} bottom={290} /> : null}
      {touring ? (
        <Tour
          steps={editTour({
            open: () => setSheet({ kind: 'reminder' }),
            close: () => setSheet({ kind: 'none' }),
          })}
          onDone={() => {
            setTouring(false);
            void updateSettings({ editTourDone: true });
          }}
        />
      ) : null}
    </View>
  );
}

const useSt = makeStyles((colors) => ({
  title: {
    fontFamily: fonts.medium,
    fontSize: 25,
    lineHeight: lh(25),
    color: colors.text,
    padding: 0,
  },
  cleaned: { fontFamily: fonts.regular, fontSize: 12, color: colors.secondary, marginTop: 4 },
  cleanedLink: { fontFamily: fonts.medium, color: colors.accent },
  error: { fontFamily: fonts.medium, fontSize: 12, color: colors.danger },
}));
