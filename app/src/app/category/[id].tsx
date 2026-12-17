// Canvas 06e–06h · One category (e.g. Gym).
// Its notes, newest first, refreshing live as notes are added or moved. Voice notes still waiting to be
// transcribed show a "Pending" marker. Tapping a note → /note/[id]. The nest logo (top left) opens the nest menu
// (Home, every category, All categories, Settings). "New note" → Record or Write, straight into this category (06b).
// Select mode (06g): the Select button or holding a note; then Move (category sheet) or Delete, and a
// 10-second Undo bar (06h).
import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { NoteCard } from '@/components/note-card';
import { AddNoteSheet } from '@/components/note-sheets';
import { SelectButton, SelectHeader, useSelection, useUndo } from '@/components/select';
import { SelectActions, useMoveSheet } from '@/components/select-actions';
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
  const [adding, setAdding] = useState(false);
  const sel = useSelection();
  const undo = useUndo();
  const move = useMoveSheet(id);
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
            <SearchBar lead="logo" here={id} />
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
        {!loading && !category ? (
          <Text style={st.empty}>This category was not found.</Text>
        ) : (
          <>
            <View style={st.titleRow}>
              <View style={{ flex: 1 }}>
                <H1>{category?.name ?? ''}</H1>
              </View>
              {!sel.active && list.length ? <SelectButton onPress={() => sel.start()} /> : null}
            </View>
            <Sub size={12}>
              {sel.active ? 'Tap notes to select them' : `${list.length} ${list.length === 1 ? 'note' : 'notes'}`}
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
                      selecting={sel.active}
                      selected={sel.has(n.id)}
                      onSelect={() => sel.toggle(n.id)}
                      onLongPress={() => (sel.active ? sel.toggle(n.id) : sel.start(n.id))}
                    />
                  </View>
                ))
              ) : (
                <Text style={st.empty}>Nothing here yet. Tap New note to start.</Text>
              )}
            </View>
          </>
        )}
      </Page>
      {adding ? (
        <AddNoteSheet
          target={{ categoryId: id }}
          sub={`It goes straight into ${category?.name ?? 'this category'}.`}
          onClose={() => setAdding(false)}
        />
      ) : null}
      {move.element}
      {undo.element}
    </View>
  );
}

const useSt = makeStyles((colors) => ({
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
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
