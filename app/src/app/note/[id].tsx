// Figma 07b · Edit saved note, with 07c · Choose category and the shared Reminder sheet. Owner: Person A.
//
// Top: a category chip ▾ and a reminder chip ▾ (both open bottom sheets from components/note-sheets).
// Edit the title and text (checklist ☐ and star ★ live in the editor). Actions: trash (asks first, in a
// dialog), mic (adds a recording to the end of this note: /recording?append=<id>) and "Save changes",
// which goes through organize(): category, real reminder time, alarm, calendar event.
// The star is saved right away (no Save needed). Creating a category here offers to move matching
// Unsorted notes into it (06d). Leaving with edits that are not saved asks first (07d, components/leave-guard).
import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import {
  CategorySheet,
  MoveMatchesSheet,
  ReminderSheet,
  futureDate,
  reminderTitle,
  type ReminderDraft,
} from '@/components/note-sheets';
import { useLeaveGuard } from '@/components/leave-guard';
import { Dialog, IconSquare, NoteEditor, OutlineButton, Page, PrimaryButton, TopBar } from '@/components/ui';
import { updateNote } from '@/lib/db';
import { useCategories, useNote } from '@/lib/hooks';
import { discard, organize } from '@/lib/notes-service';
import { UNSORTED_ID, type Category } from '@/lib/types';
import { fonts, lh, makeStyles, useTheme } from '@/theme';

type SheetState = 'none' | 'category' | 'reminder' | 'delete';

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
  const [draft, setDraft] = useState<ReminderDraft>({
    at: null,
    alarm: false,
    fromNote: false,
  });
  const [sheet, setSheet] = useState<SheetState>('none');
  const [moving, setMoving] = useState<Category | null>(null);

  // Fill the form once, when the note first arrives from the database.
  const hydrated = useRef(false);
  useEffect(() => {
    if (note && !hydrated.current) {
      hydrated.current = true;
      setTitle(note.title);
      setBody(note.body);
      setCategoryId(note.categoryId);
      setDraft({
        at: note.reminderAt ? new Date(note.reminderAt) : null,
        alarm: note.alarm,
        fromNote: false,
      });
    }
  }, [note]);

  // Pick up text added by "Add recording" (Figma 10) when we come back to this screen.
  useEffect(() => {
    if (note && hydrated.current) setBody(note.body);
  }, [note?.body]); // eslint-disable-line react-hooks/exhaustive-deps

  // 07d: leaving with edits that aren't saved asks first.
  const iso = (d: Date | string | null) => (d ? new Date(d).toISOString() : null);
  const dirty =
    !!note &&
    (title !== note.title ||
      body !== note.body ||
      categoryId !== note.categoryId ||
      iso(draft.at) !== iso(note.reminderAt) ||
      (!!draft.at && draft.alarm !== note.alarm));
  const guard = useLeaveGuard({
    dirty,
    title: 'Save your changes?',
    sub: "You changed this note but didn't save it.",
    saveLabel: 'Save changes',
    discardLabel: 'Discard changes',
    onSave: async () => {
      if (!note) return;
      await organize(note.id, {
        categoryId,
        title,
        body,
        reminderAt: draft.at ? draft.at.toISOString() : null,
        alarm: draft.alarm,
      });
    },
  });

  if (!note) {
    return (
      <Page header={<TopBar title="Edit note" />}>
        {loading ? null : <Text style={st.missing}>This note was not found.</Text>}
      </Page>
    );
  }

  const categoryName = categories.find((c) => c.id === categoryId)?.name ?? 'Unsorted';
  const past = draft.at && !futureDate(draft.at.toISOString());

  const persist = () =>
    organize(note.id, {
      categoryId,
      title,
      body,
      reminderAt: draft.at ? draft.at.toISOString() : null,
      alarm: draft.alarm,
    });

  const save = async () => {
    await persist();
    guard.allowLeave();
    router.back();
  };

  const addRecording = async () => {
    await persist(); // keep edits before leaving
    router.push({ pathname: '/recording', params: { append: note.id } });
  };

  return (
    <View style={{ flex: 1 }}>
      <Page
        header={<TopBar title="Edit note" />}
        actions={
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <IconSquare icon="trash-2" label="Delete note" onPress={() => setSheet('delete')} />
            <IconSquare icon="mic" label="Add recording" onPress={addRecording} />
            <PrimaryButton label="Save changes" onPress={save} />
          </View>
        }
      >
        <View style={st.row}>
          <Pressable
            onPress={() => setSheet('category')}
            style={st.chip}
            accessibilityLabel={`Category: ${categoryName}. Change`}
          >
            <Feather name="folder" size={15} color={colors.accent} />
            <Text style={st.chipText} numberOfLines={1}>
              {categoryName}
            </Text>
            <Feather name="chevron-down" size={16} color={colors.secondary} />
          </Pressable>
          <Pressable onPress={() => setSheet('reminder')} style={[st.chip, st.remChip]} accessibilityLabel="Reminder">
            <Feather name="bell" size={15} color={draft.at && !past ? colors.primary : colors.secondary} />
            <Text style={[st.remText, (!draft.at || past) && { color: colors.secondary }]} numberOfLines={1}>
              {draft.at ? (past ? 'Reminder passed' : reminderTitle(draft, null)) : 'No reminder'}
            </Text>
            <Feather name="chevron-down" size={16} color={colors.secondary} />
          </Pressable>
        </View>
        <TextInput
          value={title}
          onChangeText={setTitle}
          style={st.title}
          placeholder="Untitled note"
          placeholderTextColor={colors.secondary}
        />
        <NoteEditor
          value={body}
          onChangeText={setBody}
          favorite={note.isFavorite}
          onToggleFavorite={() => updateNote(note.id, { isFavorite: !note.isFavorite })}
        />
      </Page>

      {sheet === 'category' ? (
        <CategorySheet
          categories={categories}
          selected={categoryId}
          onSelect={(c) => {
            setCategoryId(c);
            setSheet('none');
          }}
          onCreated={setMoving}
          onClose={() => setSheet('none')}
        />
      ) : null}
      {moving ? <MoveMatchesSheet category={moving} onClose={() => setMoving(null)} /> : null}

      {sheet === 'reminder' ? (
        <ReminderSheet
          draft={draft}
          detected={null}
          onDone={(d) => {
            setDraft(d);
            setSheet('none');
          }}
          onClose={() => setSheet('none')}
        />
      ) : null}

      {guard.element}

      {sheet === 'delete' ? (
        <Dialog
          title="Delete this note?"
          sub="Its reminder is cancelled too. This can’t be undone."
          onClose={() => setSheet('none')}
        >
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <OutlineButton label="Keep it" onPress={() => setSheet('none')} />
            </View>
            <PrimaryButton
              label="Delete"
              onPress={async () => {
                setSheet('none');
                await discard(note.id);
                guard.allowLeave();
                router.back();
              }}
              style={{ flex: 1, backgroundColor: colors.danger }}
            />
          </View>
        </Dialog>
      ) : null}
    </View>
  );
}

const useSt = makeStyles((colors) => ({
  row: { flexDirection: 'row', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    borderRadius: 8,
    backgroundColor: colors.chip,
    paddingHorizontal: 10,
    maxWidth: '50%',
  },
  chipText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.accent,
    flexShrink: 1,
  },
  remChip: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    flexShrink: 1,
  },
  remText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.text,
    flexShrink: 1,
  },
  title: {
    fontFamily: fonts.medium,
    fontSize: 25,
    lineHeight: lh(25),
    color: colors.text,
    marginTop: 20,
    padding: 0,
  },
  missing: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.secondary,
    marginTop: 40,
    textAlign: 'center',
  },
}));
