// Figma 06 · One category (e.g. University). Owner: Person A.
// Its notes, newest first, refreshing live as notes are added or moved. Voice notes still waiting to be
// transcribed show a "Pending" marker. Tapping a note → /note/[id]; "New note" → /recording.
import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { NoteCard } from '@/components/note-card';
import { H1, Page, PrimaryButton, SearchBar, Sub } from '@/components/ui';
import { useCategory, useNotesByCategory } from '@/lib/hooks';
import { fonts, makeStyles, useTheme } from '@/theme';

export default function CategoryScreen() {
  const st = useSt();
  const colors = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: category, loading } = useCategory(id);
  const { data: notes } = useNotesByCategory(id); // newest first, refreshes on every db change
  const list = notes ?? [];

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
      {!loading && !category ? (
        <Text style={st.empty}>This category was not found.</Text>
      ) : (
        <>
          <View style={{ marginTop: 14 }}>
            <H1>{category?.name ?? ''}</H1>
          </View>
          <Sub size={12}>
            {list.length} {list.length === 1 ? 'note' : 'notes'}
          </Sub>
          <View style={{ marginTop: 24 }}>
            {list.length ? (
              list.map((n) => (
                <View key={n.id}>
                  {n.status === 'pending' ? (
                    <View style={st.pending}>
                      <Feather name="clock" size={12} color={colors.secondary} />
                      <Text style={st.pendingText}>Pending · waiting to be transcribed</Text>
                    </View>
                  ) : null}
                  <NoteCard note={n} />
                </View>
              ))
            ) : (
              <Text style={st.empty}>Nothing here yet. Tap New note to add one.</Text>
            )}
          </View>
        </>
      )}
    </Page>
  );
}

const useSt = makeStyles((colors) => ({
  crumb: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 30 },
  crumbText: { fontFamily: fonts.regular, fontSize: 12, color: colors.secondary },
  empty: { fontFamily: fonts.regular, fontSize: 14, color: colors.secondary, textAlign: 'center', marginTop: 40 },
  pending: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 4, marginLeft: 2 },
  pendingText: { fontFamily: fonts.regular, fontSize: 11, color: colors.secondary },
}));
