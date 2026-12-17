// Figma 04 · Categorize and save  /  04b · reminder enabled. Owner: Person D.
//
// Asks the AI for a category (suggest) and pre-selects it; the user can pick any other one. If the AI
// found a time in the note ("بكرة الساعة 10"), the reminder is pre-filled as "Detected". Save waits for
// the AI (at most AI_WAIT_MS), then organize() stores the category + real reminder time, schedules the
// notification, and opens the category. A note that was already organized skips the AI.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { TimePicker, reminderLabel } from '@/components/time-picker';
import { CategoryChoice, Checkbox, H1, Label, Page, Pill, PrimaryButton, Sub, TopBar } from '@/components/ui';
import { useCategories, useNote } from '@/lib/hooks';
import { organize, suggest, type Suggestion } from '@/lib/notes-service';
import { UNSORTED_ID, type ID } from '@/lib/types';
import { fonts, makeStyles } from '@/theme';

type TimeKey = 'prefill' | 'tonight' | 'morning' | 'week' | 'pick';
type Prefill = { date: Date; from: 'ai' | 'saved' };

function at(hour: number, addDays: number) {
  const d = new Date();
  d.setDate(d.getDate() + addDays);
  d.setHours(hour, 0, 0, 0);
  return d;
}
function tonight() {
  const d = at(20, 0);
  return d.getTime() > Date.now() + 60_000 ? d : at(20, 1); // already past 8 PM → tomorrow 8 PM
}
function nextMonday() {
  const add = (8 - new Date().getDay()) % 7 || 7; // Sunday = 0, Monday = 1
  return at(9, add);
}
function futureDate(iso?: string | null): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return !Number.isNaN(d.getTime()) && d.getTime() > Date.now() ? d : null;
}
const AI_WAIT_MS = 8000;
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}
function fallbackTitle(body: string) {
  const words = body.trim().split(/\s+/).slice(0, 5).join(' ');
  return words || 'Untitled note';
}

export default function Organize() {
  const st = useSt();
  const { noteId } = useLocalSearchParams<{ noteId?: string }>();
  const id = noteId ?? '';
  const { data: note, loading } = useNote(id);
  const { data: cats } = useCategories();

  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [suggesting, setSuggesting] = useState(true);
  const [selected, setSelected] = useState<ID>(UNSORTED_ID);
  const [showAll, setShowAll] = useState(false);
  const [remind, setRemind] = useState(false);
  const [time, setTime] = useState<TimeKey>('morning');
  const [prefill, setPrefill] = useState<Prefill | null>(null);
  const [picked, setPicked] = useState<Date | undefined>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const started = useRef(false);
  const touchedCategory = useRef(false); // the user's choice always beats a late AI answer
  const touchedRemind = useRef(false);

  useEffect(() => {
    if (!note || started.current) return;
    started.current = true;
    const applyPrefill = (p: Prefill | null) => {
      if (!p) return;
      setPrefill(p);
      if (!touchedRemind.current) {
        setTime('prefill');
        setRemind(true);
      }
    };
    // Already organized once: start from what the user chose, don't ask the AI again.
    const alreadyOrganized = note.categorySource === 'user';
    // Never make the user wait more than a few seconds: after that, Unsorted (they can still pick).
    const load: Promise<Suggestion | null> = alreadyOrganized ? Promise.resolve(null) : withTimeout(suggest(id), AI_WAIT_MS);
    load
      .then((s) => {
        if (s) {
          setSuggestion(s);
          if (!touchedCategory.current) setSelected(s.categoryId);
          const d = futureDate(s.reminderAt);
          applyPrefill(d && { date: d, from: 'ai' });
        } else {
          if (!touchedCategory.current) setSelected(note.categoryId);
          const saved = futureDate(note.reminderAt);
          applyPrefill(saved && { date: saved, from: 'saved' });
        }
      })
      .catch(() => {})
      .finally(() => setSuggesting(false));
  }, [note, id]);

  // Suggested category first, then two others (same as Figma). "See all" shows everything.
  const all = cats ?? [];
  const aiPick = suggestion && suggestion.categoryId !== UNSORTED_ID ? suggestion.categoryId : undefined;
  const unsorted = all.find((c) => c.id === UNSORTED_ID);
  const real = all.filter((c) => c.id !== UNSORTED_ID);
  const first = real.find((c) => c.id === aiPick);
  const ordered = first ? [first, ...real.filter((c) => c.id !== aiPick)] : real;
  let options = showAll
    ? [...ordered, ...(unsorted ? [unsorted] : [])]
    : first
      ? ordered.slice(0, 3)
      : [...(unsorted ? [unsorted] : []), ...ordered.slice(0, 2)];
  const sel = all.find((c) => c.id === selected);
  if (sel && !options.some((c) => c.id === sel.id)) options = [...options, sel];

  const timeFor = (key: TimeKey): Date | undefined => {
    switch (key) {
      case 'prefill': return prefill?.date;
      case 'tonight': return tonight();
      case 'morning': return at(9, 1);
      case 'week': return nextMonday();
      case 'pick': return picked;
    }
  };
  const chips: { key: TimeKey; chip: string }[] = [
    ...(prefill ? [{ key: 'prefill' as const, chip: prefill.from === 'ai' ? 'Detected' : 'Current' }] : []),
    { key: 'tonight', chip: 'Tonight' },
    { key: 'morning', chip: 'Tomorrow morning' },
    { key: 'week', chip: 'Next week' },
    { key: 'pick', chip: 'Pick a time' },
  ];
  const when = timeFor(time);
  const label = when ? reminderLabel(when) : 'Choose a day and time below';

  const save = async () => {
    // Saving before the AI answers used to file everything under the placeholder (Unsorted).
    if (saving || suggesting || !note) return;
    if (remind && (!when || when.getTime() <= Date.now())) {
      setError(when ? 'That time has already passed. Pick a later one.' : 'Choose a time for your reminder.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      const saved = await organize(id, {
        categoryId: selected,
        title: note.title.trim() || suggestion?.title?.trim() || fallbackTitle(note.body),
        reminderAt: remind && when ? when.toISOString() : null,
      });
      if (saved.reminderAt && !saved.reminderNotificationId) {
        Alert.alert('Reminder not set', 'Notifications are off for voiceNest. Turn them on in your phone settings to get reminders.');
      }
      router.dismissAll();
      router.push({ pathname: '/category/[id]', params: { id: selected } });
    } catch {
      setError('We could not save your note. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (!note) {
    return (
      <Page header={<TopBar title="Organize note" />}>
        <Sub>{loading ? 'Loading your note…' : 'We could not find that note.'}</Sub>
      </Page>
    );
  }

  return (
    <Page
      header={<TopBar title="Organize note" />}
      scroll
      actions={
        <View style={{ flexDirection: 'row' }}>
          <PrimaryButton
            label={suggesting ? 'Finding a category…' : 'Save'}
            onPress={save}
            style={saving || suggesting ? { opacity: 0.6 } : undefined}
          />
        </View>
      }
    >
      <H1>Give it a place.</H1>
      <Sub>{suggesting ? 'Finding the best category…' : 'Choose a category for your note.'}</Sub>
      <Label>CATEGORIES</Label>
      <CategoryChoice
        options={options}
        selected={selected}
        suggested={aiPick}
        onSelect={(c) => {
          touchedCategory.current = true;
          setSelected(c);
        }}
      />
      <Text style={st.more} onPress={() => setShowAll((v) => !v)}>
        {showAll ? 'Show fewer' : 'See all categories'}
      </Text>

      <View style={{ marginTop: 10 }}>
        <Checkbox
          checked={remind}
          label="Do you want a reminder"
          onToggle={() => {
            touchedRemind.current = true;
            setRemind((r) => !r);
            setError('');
          }}
        />
      </View>

      {remind ? (
        <View style={{ marginTop: 12 }}>
          <View style={st.pills}>
            {chips.map((c) => (
              <Pill
                key={c.key}
                text={c.chip}
                selected={time === c.key}
                onPress={() => {
                  setTime(c.key);
                  setError('');
                }}
              />
            ))}
          </View>
          <View style={st.timeBox}>
            <Text style={st.timeText}>{label}</Text>
          </View>
          {time === 'pick' ? (
            <TimePicker initial={picked} onChange={setPicked} />
          ) : (
            <>
              {time === 'prefill' && prefill?.from === 'ai' ? <Sub size={11}>Detected from your note</Sub> : null}
              <Sub size={12}>Choose an option, or pick your own time.</Sub>
            </>
          )}
        </View>
      ) : null}
      {error ? <Text style={st.error}>{error}</Text> : null}
    </Page>
  );
}

const useSt = makeStyles((colors) => ({
  more: { fontFamily: fonts.medium, fontSize: 12, color: colors.accent, marginTop: 8, alignSelf: 'flex-end' },
  pills: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  timeBox: {
    height: 52,
    marginTop: 16,
    marginBottom: 10,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    justifyContent: 'center',
    paddingHorizontal: 13,
  },
  timeText: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  error: { fontFamily: fonts.medium, fontSize: 12, color: '#B3261E', marginTop: 8 },
}));
