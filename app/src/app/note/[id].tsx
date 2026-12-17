// Figma 07 · Edit saved note, with 08 · Reminder and 09 · Choose category as bottom sheets. Owner: Person A.
//
// Edit a saved note's title, text, category and reminder (presets or the TimePicker; always a real date).
// Save goes through organize(), which also re-schedules the reminder. The mic adds a recording to the end
// of this note (/recording?append=<id>); the trash icon deletes it (discard) after a confirmation.
// The star in the editor adds/removes the note from Favourites; it is saved right away (no Save needed).
import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { TimePicker, reminderLabel } from '@/components/time-picker';
import { CategoryChoice, IconSquare, NoteEditor, Page, Pill, PrimaryButton, Sheet, TopBar } from '@/components/ui';
import { updateNote } from '@/lib/db';
import { useCategories, useNote } from '@/lib/hooks';
import { discard, organize } from '@/lib/notes-service';
import { UNSORTED_ID } from '@/lib/types';
import { fonts, lh, makeStyles, useTheme } from '@/theme';

/** Quick presets as real dates. Past ones are dropped (e.g. "Tonight" after 8 PM). */
function makePresets(): { label: string; date: Date }[] {
  const at = (days: number, hour: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    d.setHours(hour, 0, 0, 0);
    return d;
  };
  const monday = at(0, 9);
  monday.setDate(monday.getDate() + (((8 - monday.getDay()) % 7) || 7)); // next Monday, never today
  return [
    { label: 'Tonight · 8:00 PM', date: at(0, 20) },
    { label: 'Tomorrow · 9:00 AM', date: at(1, 9) },
    { label: 'Next Monday · 9:00 AM', date: monday },
  ].filter((p) => p.date.getTime() > Date.now());
}

export default function NoteScreen() {
  const st = useSt();
  const colors = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: note, loading } = useNote(id);
  const { data: categoriesData } = useCategories();
  const categories = categoriesData ?? [];

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [categoryId, setCategoryId] = useState<string>(UNSORTED_ID);
  const [reminderAt, setReminderAt] = useState<string | null>(null); // ISO, the real time
  const [sheet, setSheet] = useState<'none' | 'category' | 'reminder'>('none');
  const [manual, setManual] = useState(false);
  const presets = useMemo(() => makePresets(), []);

  // Fill the form once, when the note first arrives from the database.
  const hydrated = useRef(false);
  useEffect(() => {
    if (note && !hydrated.current) {
      hydrated.current = true;
      setTitle(note.title);
      setBody(note.body);
      setCategoryId(note.categoryId);
      setReminderAt(note.reminderAt);
    }
  }, [note]);

  // Pick up text added by "Add recording" (Figma 10) when we come back to this screen.
  useEffect(() => {
    if (note && hydrated.current) setBody(note.body);
  }, [note?.body]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!note) {
    return (
      <Page header={<TopBar title="Edit note" />}>
        {loading ? null : <Text style={st.missing}>This note was not found.</Text>}
      </Page>
    );
  }

  const categoryName = categories.find((c) => c.id === categoryId)?.name ?? 'Unsorted';
  const reminderText = reminderAt ? reminderLabel(new Date(reminderAt)) : null;

  const persist = () => organize(note.id, { categoryId, title, body, reminderAt });

  const save = async () => {
    await persist();
    router.back();
  };

  const addRecording = async () => {
    await persist(); // keep edits before leaving
    router.push({ pathname: '/recording', params: { append: note.id } });
  };

  const confirmDelete = () => {
    Alert.alert('Delete this note?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await discard(note.id);
          router.back();
        },
      },
    ]);
  };

  return (
    <View style={{ flex: 1 }}>
      <>
        <Page
          header={<TopBar title="Edit note" />}
          actions={
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <IconSquare icon="mic" label="Add recording" onPress={addRecording} />
              <PrimaryButton label="Save" onPress={save} />
            </View>
          }
        >
          <View style={st.row}>
            <Pressable
              onPress={() => {
                setManual(false);
                setSheet('reminder');
              }}
              style={st.bell}
              accessibilityLabel="Set reminder"
            >
              <Feather name="bell" size={22} color={reminderAt ? colors.primary : colors.secondary} />
            </Pressable>
            <Pressable onPress={() => setSheet('category')} style={st.catBtn} accessibilityLabel="Choose category">
              <Text style={st.catText}>{categoryName}</Text>
              <Feather name="chevron-down" size={20} color={colors.secondary} />
            </Pressable>
            <Pressable onPress={confirmDelete} style={st.bell} accessibilityLabel="Delete note">
              <Feather name="trash-2" size={22} color={colors.secondary} />
            </Pressable>
          </View>
          {reminderText ? <Text style={st.reminder}>Reminder: {reminderText}</Text> : null}
          <TextInput value={title} onChangeText={setTitle} style={st.title} placeholder="Title" placeholderTextColor={colors.secondary} />
          <NoteEditor
            value={body}
            onChangeText={setBody}
            favorite={note.isFavorite}
            onToggleFavorite={() => updateNote(note.id, { isFavorite: !note.isFavorite })}
          />
        </Page>
      </>

      {sheet === 'category' ? (
        <Sheet title="Choose a category" onClose={() => setSheet('none')}>
          <CategoryChoice
            options={categories}
            selected={categoryId}
            onSelect={(c) => {
              setCategoryId(c);
              setSheet('none');
            }}
          />
        </Sheet>
      ) : null}

      {sheet === 'reminder' ? (
        <Sheet title="Remind me" onClose={() => setSheet('none')}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {presets.map((p) => (
              <Pill
                key={p.label}
                text={p.label}
                selected={!manual && reminderAt === p.date.toISOString()}
                onPress={() => {
                  setManual(false);
                  setReminderAt(p.date.toISOString());
                }}
              />
            ))}
            <Pill
              text="Pick a time"
              selected={manual}
              onPress={() => {
                if (!reminderAt) {
                  const d = new Date(Date.now() + 60 * 60 * 1000);
                  d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5, 0, 0);
                  setReminderAt(d.toISOString()); // same default the picker shows
                }
                setManual(true);
              }}
            />
          </View>
          {manual ? <TimePicker initial={reminderAt ? new Date(reminderAt) : undefined} onChange={(d) => setReminderAt(d.toISOString())} /> : null}
          {reminderText ? <Text style={st.reminder}>Reminder: {reminderText}</Text> : null}
          <View style={{ flexDirection: 'row', gap: 12, marginTop: 8 }}>
            {reminderAt ? (
              <Pressable
                onPress={() => {
                  setReminderAt(null);
                  setManual(false);
                }}
                style={st.clear}
              >
                <Text style={st.clearText}>Remove</Text>
              </Pressable>
            ) : null}
            <PrimaryButton label="Done" onPress={() => setSheet('none')} />
          </View>
        </Sheet>
      ) : null}
    </View>
  );
}

const useSt = makeStyles((colors) => ({
  row: { flexDirection: 'row', gap: 12 },
  bell: {
    width: 48,
    height: 44,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catBtn: {
    flex: 1,
    height: 44,
    borderRadius: 8,
    backgroundColor: colors.chip,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  catText: { flex: 1, fontFamily: fonts.medium, fontSize: 13, color: colors.accent },
  reminder: { fontFamily: fonts.regular, fontSize: 12, color: colors.secondary, marginTop: 8 },
  title: { fontFamily: fonts.medium, fontSize: 25, lineHeight: lh(25), color: colors.text, marginTop: 24, padding: 0 },
  missing: { fontFamily: fonts.regular, fontSize: 14, color: colors.secondary, marginTop: 40, textAlign: 'center' },
  clear: { height: 52, paddingHorizontal: 18, borderRadius: 8, borderWidth: 1, borderColor: colors.border, justifyContent: 'center' },
  clearText: { fontFamily: fonts.medium, fontSize: 14, color: colors.secondary },
}));
