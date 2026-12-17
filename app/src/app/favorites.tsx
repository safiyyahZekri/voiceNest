// Favourites · every starred note, newest first. Owner: Person A.
// Same look as a category page (Figma 06) with a star in the title. Favourites is NOT a category: it can't be
// renamed or deleted, and a favourite note also stays in its own category (so each card shows its category tag).
// Starring/unstarring happens in the note editor (/note/[id]). Tapping a note → /note/[id]; "Add a note" → Record or Write; new notes here start starred (06c).
import { Feather, Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { NoteCard } from '@/components/note-card';
import { AddNoteSheet } from '@/components/note-sheets';
import { H1, Page, PrimaryButton, SearchBar, Sub } from '@/components/ui';
import { useFavorites } from '@/lib/hooks';
import { fonts, makeStyles, useTheme } from '@/theme';

export default function FavoritesScreen() {
  const st = useSt();
  const colors = useTheme();
  const { data: notes } = useFavorites(); // newest first, refreshes on every db change
  const list = notes ?? [];
  const [adding, setAdding] = useState(false);

  return (
    <View style={{ flex: 1 }}>
      <Page
        header={<SearchBar lead="add" />}
        scroll
        actions={
          <View style={{ flexDirection: 'row' }}>
            <PrimaryButton label="Add a note" onPress={() => setAdding(true)} />
          </View>
        }
      >
        <Pressable onPress={() => router.navigate('/categories')} style={st.crumb} hitSlop={8}>
          <Feather name="chevron-left" size={18} color={colors.secondary} />
          <Text style={st.crumbText}>Your categories</Text>
        </Pressable>
        <View style={st.titleRow}>
          <Ionicons name="star" size={24} color={colors.accent} />
          <H1>Favourites</H1>
        </View>
        <Sub size={12}>
          {list.length} {list.length === 1 ? 'note' : 'notes'} · new notes here are starred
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
                <NoteCard note={n} showCategory />
              </View>
            ))
          ) : (
            <Text style={st.empty}>No favourites yet. Open a note and tap the star to add it here.</Text>
          )}
        </View>
      </Page>
      {adding ? (
        <AddNoteSheet target={{ favorite: true }} sub={'New notes here are starred.'} onClose={() => setAdding(false)} />
      ) : null}
    </View>
  );
}

const useSt = makeStyles((colors) => ({
  crumb: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 30 },
  crumbText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.secondary,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
  },
  empty: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.secondary,
    textAlign: 'center',
    marginTop: 40,
  },
  pending: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 4,
    marginLeft: 2,
  },
  pendingText: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.secondary,
  },
}));
