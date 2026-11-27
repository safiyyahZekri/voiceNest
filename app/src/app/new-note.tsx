// Figma 03 · Edit new note  and  03b · Write a note  (?mode=typed)
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, TextInput, View } from 'react-native';
import { NoteEditor, Page, PrimaryButton, Sub, TopBar } from '@/components/ui';
import { useNote } from '@/lib/hooks';
import { captureText, saveEdits } from '@/lib/notes-service';
import { colors, fonts, lh } from '@/theme';

// Typed note: empty editor. Voice note: pass ?noteId= to review the transcript before categorizing.
export default function NewNote() {
  const { mode, noteId } = useLocalSearchParams<{ mode?: string; noteId?: string }>();
  const typed = mode === 'typed' || !noteId;
  const { data: note, loading } = useNote(noteId ?? '');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const filled = useRef(false);
  const createdId = useRef<string | null>(null); // typed note already saved (user came back from Organize)

  useEffect(() => {
    if (note && !filled.current) {
      filled.current = true;
      setTitle(note.title);
      setBody(note.body);
    }
  }, [note]);

  const canContinue = body.trim().length > 0;

  const next = async () => {
    if (busy || !canContinue) return;
    setBusy(true);
    try {
      let id = noteId ?? createdId.current;
      if (id) {
        await saveEdits(id, { title: title.trim(), body });
      } else {
        const created = await captureText(body, title.trim());
        createdId.current = created.id;
        id = created.id;
      }
      router.push({ pathname: '/organize', params: { noteId: id } });
    } finally {
      setBusy(false);
    }
  };

  if (noteId && !note) {
    return (
      <Page header={<TopBar title="New note" back="/" />}>
        <Sub>{loading ? 'Loading your note…' : 'We could not find that note.'}</Sub>
      </Page>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Page
        header={<TopBar title={typed ? 'Write a note' : 'New note'} back="/" />}
        actions={
          <View style={{ flexDirection: 'row' }}>
            <PrimaryButton
              label="Categorize"
              onPress={next}
              style={canContinue ? undefined : { opacity: 0.5 }}
            />
          </View>
        }
      >
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="Title"
          placeholderTextColor={colors.secondary}
          style={st.title}
        />
        <Sub size={12}>{typed ? 'Typed note · Just now' : 'From your voice · Just now'}</Sub>
        <NoteEditor value={body} onChangeText={setBody} />
      </Page>
    </KeyboardAvoidingView>
  );
}

const st = StyleSheet.create({
  title: { fontFamily: fonts.medium, fontSize: 25, lineHeight: lh(25), color: colors.text, padding: 0 },
});
