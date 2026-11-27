// Figma 06 · University (any category)
import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { NoteCard } from '@/components/note-card';
import { H1, Page, PrimaryButton, SearchBar, Sub } from '@/components/ui';
import { categoryName, notesIn, useStore } from '@/data/store';
import { colors, fonts } from '@/theme';

export default function CategoryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  useStore(); // re-render when notes change
  const list = notesIn(id);

  return (
    <Page
      header={<SearchBar lead="add" />}
      scroll
      actions={
        <View style={{ flexDirection: 'row' }}>
          <PrimaryButton label="New note" onPress={() => router.push('/recording')} />
        </View>
      }
    >
      <Pressable onPress={() => router.navigate('/categories')} style={st.crumb} hitSlop={8}>
        <Feather name="chevron-left" size={18} color={colors.secondary} />
        <Text style={st.crumbText}>Your categories</Text>
      </Pressable>
      <View style={{ marginTop: 14 }}>
        <H1>{categoryName(id)}</H1>
      </View>
      <Sub size={12}>{list.length} {list.length === 1 ? 'note' : 'notes'}</Sub>
      <View style={{ marginTop: 24 }}>
        {list.length ? (
          list.map((n) => <NoteCard key={n.id} note={n} />)
        ) : (
          <Text style={st.empty}>Nothing here yet. Tap New note to add one.</Text>
        )}
      </View>
    </Page>
  );
}

const st = StyleSheet.create({
  crumb: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 30 },
  crumbText: { fontFamily: fonts.regular, fontSize: 12, color: colors.secondary },
  empty: { fontFamily: fonts.regular, fontSize: 14, color: colors.secondary, textAlign: 'center', marginTop: 40 },
});
