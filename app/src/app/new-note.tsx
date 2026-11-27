// Figma 03 · Edit new note  and  03b · Write a note  (?mode=typed)
import { router, useLocalSearchParams } from 'expo-router';
import { KeyboardAvoidingView, Platform, StyleSheet, TextInput, View } from 'react-native';
import { NoteEditor, Page, PrimaryButton, Sub, TopBar } from '@/components/ui';
import { setDraft, useStore } from '@/data/store';
import { colors, fonts, lh } from '@/theme';

export default function NewNote() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const typed = mode === 'typed';
  const { draft } = useStore();

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Page
        header={<TopBar title={typed ? 'Write a note' : 'New note'} back="/" />}
        actions={
          <View style={{ flexDirection: 'row' }}>
            <PrimaryButton label="Categorize" onPress={() => router.push('/organize')} />
          </View>
        }
      >
        <TextInput
          value={draft.title}
          onChangeText={(title) => setDraft({ title })}
          placeholder="Title"
          placeholderTextColor={colors.secondary}
          style={st.title}
        />
        <Sub size={12}>{typed ? 'Typed note · Just now' : 'From your voice · Just now'}</Sub>
        <NoteEditor value={draft.body} onChangeText={(body) => setDraft({ body })} />
      </Page>
    </KeyboardAvoidingView>
  );
}

const st = StyleSheet.create({
  title: { fontFamily: fonts.medium, fontSize: 25, lineHeight: lh(25), color: colors.text, padding: 0 },
});
