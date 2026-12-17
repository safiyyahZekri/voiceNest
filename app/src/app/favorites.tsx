// Favourites · every starred note, newest first. Owner: Person A.
// Same look as a category page (canvas 06e) with a star in the title. Favourites is NOT a category: it can't be
// renamed or deleted, and a favourite note also stays in its own category (so each card shows its category tag).
// Starring/unstarring happens in the note editor (/note/[id]). Tapping a note → /note/[id]; the nest logo opens the
// nest menu; "New note" → Record or Write, and new notes here start starred (06c). Select mode (Select button or
// holding a note): Move or Delete, with a 10-second Undo bar.
import { Feather, Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { NoteCard } from '@/components/note-card';
import { AddNoteSheet } from '@/components/note-sheets';
import { SelectButton, SelectHeader, useSelection, useUndo } from '@/components/select';
import { SelectActions, useMoveSheet } from '@/components/select-actions';
import { H1, Page, PrimaryButton, SearchBar, Sub } from '@/components/ui';
import { useFavorites } from '@/lib/hooks';
import { fonts, makeStyles, useTheme } from '@/theme';

export default function FavoritesScreen() {
  const st = useSt();
  const colors = useTheme();
  const { data: notes } = useFavorites(); // newest first, refreshes on every db change
  const list = notes ?? [];
  const [adding, setAdding] = useState(false);
  const sel = useSelection();
  const undo = useUndo();
  const move = useMoveSheet();
  const picked = list.filter((n) => sel.has(n.id));

  return (
    <View style={{ flex: 1 }}>
      <Page
        header={
          sel.active ? (
            <SelectHeader
              count={sel.count}
              total={list.length}
              onAll={(all) => sel.setAll(all ? list.map((n) => n.id) : [])}
              onStop={sel.stop}
            />
          ) : (
            <SearchBar lead="logo" here="favorites" />
          )
        }
        scroll
        actions={
          sel.active ? (
            <SelectActions notes={picked} onDone={sel.stop} undo={undo} move={move} />
          ) : (
            <View style={{ flexDirection: 'row' }}>
              <PrimaryButton icon="plus" label="New note" onPress={() => setAdding(true)} />
            </View>
          )
        }
      >
        <View style={st.titleRow}>
          <Ionicons name="star" size={24} color={colors.accent} />
          <View style={{ flex: 1 }}>
            <H1>Favourites</H1>
          </View>
          {!sel.active && list.length ? <SelectButton onPress={() => sel.start()} /> : null}
        </View>
        <Sub size={12}>
          {sel.active
            ? 'Tap notes to select them'
            : `${list.length} ${list.length === 1 ? 'note' : 'notes'} · new notes here are starred`}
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
                <NoteCard
                  note={n}
                  showCategory
                  selecting={sel.active}
                  selected={sel.has(n.id)}
                  onSelect={() => sel.toggle(n.id)}
                  onLongPress={() => (sel.active ? sel.toggle(n.id) : sel.start(n.id))}
                />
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
      {move.element}
      {undo.element}
    </View>
  );
}

const useSt = makeStyles((colors) => ({
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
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
