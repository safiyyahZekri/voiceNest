// Figma 07 · Edit saved note, with 08 · Reminder and 09 · Choose categories as bottom sheets
import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { TimePicker, reminderLabel } from '@/components/time-picker';
import { CategoryChoice, IconSquare, NoteEditor, Page, Pill, PrimaryButton, Sheet, TopBar } from '@/components/ui';
import { categories, categoryName, updateNote, useStore } from '@/data/store';
import { colors, fonts, lh } from '@/theme';

const REMINDERS = ['Tonight · 8:00 PM', 'Tomorrow · 9:00 AM', 'Next Monday · 9:00 AM'];

export default function NoteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { notes } = useStore();
  const note = notes.find((n) => n.id === id);

  const [title, setTitle] = useState(note?.title ?? '');
  const [body, setBody] = useState(note?.body ?? '');
  const [categoryId, setCategoryId] = useState(note?.categoryId ?? 'personal');
  const [reminder, setReminder] = useState(note?.reminder);
  const [sheet, setSheet] = useState<'none' | 'category' | 'reminder'>('none');
  const [manual, setManual] = useState(false);
  // Pick up text added by "Add recording" (Figma 10) when we come back to this screen.
  useEffect(() => {
    if (note) setBody(note.body);
  }, [note?.body]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!note) {
    return (
      <Page header={<TopBar title="Edit note" />}>
        <Text style={st.missing}>This note was not found.</Text>
      </Page>
    );
  }

  const save = () => {
    updateNote(note.id, { title, body, categoryId, reminder });
    router.back();
  };

  return (
    <View style={{ flex: 1 }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Page
          header={<TopBar title="Edit note" />}
          actions={
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <IconSquare
                icon="mic"
                label="Add recording"
                onPress={() => {
                  updateNote(note.id, { title, body, categoryId, reminder }); // keep edits
                  router.push(`/recording?append=${note.id}`);
                }}
              />
              <PrimaryButton label="Save" onPress={save} />
            </View>
          }
        >
          <View style={st.row}>
            <Pressable onPress={() => {
                setManual(false);
                setSheet('reminder');
              }} style={st.bell} accessibilityLabel="Set reminder">
              <Feather name="bell" size={22} color={reminder ? colors.primary : colors.secondary} />
            </Pressable>
            <Pressable onPress={() => setSheet('category')} style={st.catBtn} accessibilityLabel="Choose category">
              <Text style={st.catText}>{categoryName(categoryId)}</Text>
              <Feather name="chevron-down" size={20} color={colors.secondary} />
            </Pressable>
          </View>
          {reminder ? <Text style={st.reminder}>Reminder: {reminder}</Text> : null}
          <TextInput value={title} onChangeText={setTitle} style={st.title} placeholder="Title" placeholderTextColor={colors.secondary} />
          <NoteEditor value={body} onChangeText={setBody} />
        </Page>
      </KeyboardAvoidingView>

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
            {REMINDERS.map((r) => (
              <Pill
                key={r}
                text={r}
                selected={!manual && reminder === r}
                onPress={() => {
                  setManual(false);
                  setReminder(r);
                }}
              />
            ))}
            <Pill text="Pick a time" selected={manual} onPress={() => setManual(true)} />
          </View>
          {manual ? <TimePicker onChange={(d) => setReminder(reminderLabel(d))} /> : null}
          {reminder ? <Text style={st.reminder}>Reminder: {reminder}</Text> : null}
          <View style={{ flexDirection: 'row', gap: 12, marginTop: 8 }}>
            {reminder ? (
              <Pressable
                onPress={() => {
                  setReminder(undefined);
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

const st = StyleSheet.create({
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
});
