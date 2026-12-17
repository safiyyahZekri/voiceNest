// Figma 03 · Edit new note  and  03b · Write a note  (?mode=typed). Owner: Person D.
//
// Two ways in:
// - ?noteId=<id>: a voice note just transcribed; the user fixes the text before categorizing.
// - ?mode=typed: an empty editor; the note is created (captureText) when the user taps Categorize.
// Either way → /organize?noteId=. Coming back from Organize edits the same note (no duplicates).
// The editor's star (favourite) is kept here and saved together with the text; its checklist button and
// tappable ☐ / ☑ boxes live inside NoteEditor (Person C), so the checklist is just text in `body`.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { TextInput, View } from 'react-native';
import { NoteEditor, Page, PrimaryButton, Sub, TopBar } from '@/components/ui';
import { useNote } from '@/lib/hooks';
import { captureText, saveEdits } from '@/lib/notes-service';
import { fonts, lh, makeStyles, useTheme } from '@/theme';

// Typed note: empty editor. Voice note: pass ?noteId= to review the transcript before categorizing.
export default function NewNote() {
  const st = useSt();
  const colors = useTheme();
  const { mode, noteId } = useLocalSearchParams<{ mode?: string; noteId?: string }>();
  const typed = mode === 'typed' || !noteId;
  const { data: note, loading } = useNote(noteId ?? '');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [favorite, setFavorite] = useState(false);
  const [busy, setBusy] = useState(false);
  const filled = useRef(false);
  const createdId = useRef<string | null>(null); // typed note already saved (user came back from Organize)

  useEffect(() => {
    if (note && !filled.current) {
      filled.current = true;
      setTitle(note.title);
      setBody(note.body);
      setFavorite(note.isFavorite);
    }
  }, [note]);

  // Empty checklist boxes alone ("☐ ") are not a note.
  const canContinue = body.replace(/[☐☑]/g, '').trim().length > 0;

  const next = async () => {
    if (busy || !canContinue) return;
    setBusy(true);
    try {
      let id = noteId ?? createdId.current;
      if (id) {
        await saveEdits(id, { title: title.trim(), body, isFavorite: favorite });
      } else {
        const created = await captureText(body, title.trim(), favorite);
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
    <>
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
        <NoteEditor
          value={body}
          onChangeText={setBody}
          favorite={favorite}
          onToggleFavorite={() => setFavorite((f) => !f)}
        />
      </Page>
    </>
  );
}

const useSt = makeStyles((colors) => ({
  title: { fontFamily: fonts.medium, fontSize: 25, lineHeight: lh(25), color: colors.text, padding: 0 },
}));