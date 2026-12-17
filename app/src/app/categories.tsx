// Figma 05 · Your categories. Owner: Person A.
//
// A Favourites row on top (star + count → /favorites): not a category, so it can't be renamed or deleted.
// Then every category with its note count: the most recently changed first, empty ones last A–Z (Unsorted is
// sorted like the others). "New category" adds one, then offers to move matching Unsorted notes into it
// (06d); each row can be renamed inline, except Unsorted (built in). The nest logo opens the nest menu.
// Select mode (05c, the Select button or holding a row): delete categories, their notes move to Unsorted,
// with a 10-second Undo bar (05d). "New note" (bottom) → Record or Write; the AI picks the category.
// Errors (empty or duplicate name) show under the row. Tapping a row → /category/[id].
import { Feather, Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { AddNoteSheet, MoveMatchesSheet } from '@/components/note-sheets';
import { SelectBox, SelectButton, SelectHeader, useSelection, useUndo } from '@/components/select';
import { H1, Page, PrimaryButton, SearchBar, Sub } from '@/components/ui';
import { addCategory, renameCategory } from '@/lib/db';
import { deleteCategories, undeleteCategories } from '@/lib/notes-service';
import type { Category } from '@/lib/types';
import { useCategories, useFavorites } from '@/lib/hooks';
import { fonts, makeStyles, useTheme } from '@/theme';

const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');

export default function Categories() {
  const st = useSt();
  const colors = useTheme();
  const { data } = useCategories();
  const categories = data ?? [];
  const { data: favorites } = useFavorites();
  const favoriteCount = favorites?.length ?? 0;

  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  // Inline error, shown under the row it belongs to ('new' = the add row).
  const [error, setError] = useState<{ where: string; message: string } | null>(null);
  const [moving, setMoving] = useState<Category | null>(null);
  const [addingNote, setAddingNote] = useState(false);
  const sel = useSelection();
  const undo = useUndo();

  const submitAdd = async () => {
    try {
      setMoving(await addCategory(newName));
      setNewName('');
      setAdding(false);
      setError(null);
    } catch (e) {
      setError({ where: 'new', message: messageOf(e) });
    }
  };

  const submitRename = async (id: string) => {
    try {
      await renameCategory(id, editName);
      setEditingId(null);
      setError(null);
    } catch (e) {
      setError({ where: id, message: messageOf(e) });
    }
  };

  // Select mode (05c): delete several categories at once; their notes move to Unsorted, with Undo (05d).
  const deletable = categories.filter((c) => !c.isSystem);
  const remove = async () => {
    const picked = deletable.filter((c) => sel.has(c.id));
    sel.stop();
    if (!picked.length) return;
    const notes = picked.reduce((n, c) => n + c.noteCount, 0);
    const back = await deleteCategories(picked.map((c) => c.id));
    const what = picked.length === 1 ? `${picked[0].name} deleted` : `${picked.length} categories deleted`;
    undo.show(
      notes ? `${what} · ${notes} ${notes === 1 ? 'note' : 'notes'} moved to Unsorted` : what,
      () => undeleteCategories(back),
      () => {},
    );
  };
  const pickedNotes = deletable.filter((c) => sel.has(c.id)).reduce((n, c) => n + c.noteCount, 0);

  return (
    <View style={{ flex: 1 }}>
      <Page
        header={
          sel.active ? (
            <SelectHeader
              count={sel.count}
              total={deletable.length}
              onAll={(all) => sel.setAll(all ? deletable.map((c) => c.id) : [])}
              onStop={sel.stop}
            />
          ) : (
            <SearchBar lead="logo" here="categories" />
          )
        }
        scroll
        actions={
          sel.active ? (
            // In a row: the actions area is a column, where flex: 1 would squash the button to nothing.
            <View style={{ flexDirection: 'row' }}>
              <Pressable
                onPress={remove}
                disabled={sel.count === 0}
                style={({ pressed }) => [st.delete, (sel.count === 0 || pressed) && { opacity: sel.count === 0 ? 0.4 : 0.85 }]}
                accessibilityRole="button"
              >
                <Feather name="trash-2" size={18} color={colors.inverse} />
                <Text style={st.deleteText}>
                  {sel.count === 0 ? 'Delete' : `Delete ${sel.count} ${sel.count === 1 ? 'category' : 'categories'}`}
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={{ flexDirection: 'row' }}>
              <PrimaryButton icon="plus" label="New note" onPress={() => setAddingNote(true)} />
            </View>
          )
        }
      >
        <View style={st.titleRow}>
          <View style={{ flex: 1 }}>
            <H1>Your categories</H1>
          </View>
          {!sel.active && deletable.length ? (
            <SelectButton
              onPress={() => {
                setAdding(false);
                setEditingId(null);
                sel.start();
              }}
            />
          ) : null}
        </View>
        <Sub>{sel.active ? 'Favourites and Unsorted stay.' : 'A place for every thought.'}</Sub>
        <View style={{ marginTop: 26, gap: 10 }}>
          {sel.active ? null : (
            <Pressable
              onPress={() => router.push('/favorites')}
              style={({ pressed }) => [st.row, pressed && { opacity: 0.8 }]}
              accessibilityLabel="Open Favourites"
            >
              <Ionicons name="star" size={22} color={colors.accent} />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={st.name}>Favourites</Text>
                <Text style={st.count}>
                  {favoriteCount} {favoriteCount === 1 ? 'note' : 'notes'}
                </Text>
              </View>
              <Feather name="chevron-right" size={20} color={colors.secondary} />
            </Pressable>
          )}
          {sel.active ? null : adding ? (
            <View>
              <View style={st.row}>
                <Feather name="folder-plus" size={22} color={colors.accent} />
                <TextInput
                  autoFocus
                  value={newName}
                  onChangeText={(t) => {
                    setNewName(t);
                    setError(null);
                  }}
                  onSubmitEditing={submitAdd}
                  placeholder="New category name"
                  placeholderTextColor={colors.secondary}
                  style={st.input}
                  returnKeyType="done"
                />
                <Pressable onPress={submitAdd} hitSlop={8} accessibilityLabel="Add category" style={st.iconBtn}>
                  <Feather name="check" size={20} color={colors.primary} />
                </Pressable>
                <Pressable
                  onPress={() => {
                    setAdding(false);
                    setNewName('');
                    setError(null);
                  }}
                  hitSlop={8}
                  accessibilityLabel="Cancel"
                  style={st.iconBtn}
                >
                  <Feather name="x" size={20} color={colors.secondary} />
                </Pressable>
              </View>
              {error?.where === 'new' ? <Text style={st.error}>{error.message}</Text> : null}
            </View>
          ) : (
            <Pressable
              onPress={() => {
                setAdding(true);
                setEditingId(null);
                setError(null);
              }}
              style={({ pressed }) => [st.row, st.addRow, pressed && { opacity: 0.8 }]}
              accessibilityLabel="Add a category"
            >
              <Feather name="plus" size={22} color={colors.primary} />
              <Text style={[st.name, { marginLeft: 12, color: colors.primary }]}>New category</Text>
            </Pressable>
          )}

          {categories.map((c) => {
            const n = c.noteCount;
            if (editingId === c.id) {
              return (
                <View key={c.id}>
                  <View style={st.row}>
                    <Feather name="folder" size={22} color={colors.accent} />
                    <TextInput
                      autoFocus
                      value={editName}
                      onChangeText={(t) => {
                        setEditName(t);
                        setError(null);
                      }}
                      onSubmitEditing={() => submitRename(c.id)}
                      placeholderTextColor={colors.secondary}
                      style={st.input}
                      returnKeyType="done"
                    />
                    <Pressable onPress={() => submitRename(c.id)} hitSlop={8} accessibilityLabel="Save name" style={st.iconBtn}>
                      <Feather name="check" size={20} color={colors.primary} />
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        setEditingId(null);
                        setError(null);
                      }}
                      hitSlop={8}
                      accessibilityLabel="Cancel"
                      style={st.iconBtn}
                    >
                      <Feather name="x" size={20} color={colors.secondary} />
                    </Pressable>
                  </View>
                  {error?.where === c.id ? <Text style={st.error}>{error.message}</Text> : null}
                </View>
              );
            }
            if (sel.active) {
              const on = sel.has(c.id);
              return (
                <Pressable
                  key={c.id}
                  disabled={c.isSystem}
                  onPress={() => sel.toggle(c.id)}
                  style={[st.row, on && st.rowOn, c.isSystem && { opacity: 0.5 }]}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on, disabled: c.isSystem }}
                  accessibilityLabel={c.name}
                >
                  <Feather name={c.isSystem ? 'inbox' : 'folder'} size={22} color={colors.accent} />
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={st.name}>{c.name}</Text>
                    <Text style={st.count}>{c.isSystem ? "Can't be deleted" : `${n} ${n === 1 ? 'note' : 'notes'}`}</Text>
                  </View>
                  {c.isSystem ? null : <SelectBox checked={on} />}
                </Pressable>
              );
            }
            return (
              <Pressable
                key={c.id}
                onPress={() =>
                  router.push({
                    pathname: '/category/[id]',
                    params: { id: c.id },
                  })
                }
                onLongPress={c.isSystem ? undefined : () => sel.start(c.id)}
                style={({ pressed }) => [st.row, pressed && { opacity: 0.8 }]}
                accessibilityLabel={`Open ${c.name}`}
              >
                <Feather name={c.isSystem ? 'inbox' : 'folder'} size={22} color={colors.accent} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={st.name}>{c.name}</Text>
                  <Text style={st.count}>
                    {n} {n === 1 ? 'note' : 'notes'}
                  </Text>
                </View>
                {c.isSystem ? null : (
                  <Pressable
                    onPress={() => {
                      setAdding(false);
                      setEditingId(c.id);
                      setEditName(c.name);
                      setError(null);
                    }}
                    hitSlop={8}
                    accessibilityLabel={`Rename ${c.name}`}
                    style={st.iconBtn}
                  >
                    <Feather name="edit-2" size={18} color={colors.secondary} />
                  </Pressable>
                )}
                <Feather name="chevron-right" size={20} color={colors.secondary} />
              </Pressable>
            );
          })}
        </View>
        {sel.active && sel.count > 0 ? (
          <Text style={st.note}>
            {pickedNotes
              ? `${pickedNotes === 1 ? 'Its 1 note moves' : `Their ${pickedNotes} notes move`} to Unsorted. Nothing is lost.`
              : 'Nothing is lost: there are no notes in it.'}
          </Text>
        ) : null}
      </Page>
      {addingNote ? (
        <AddNoteSheet target={{}} sub="The AI picks a category for it." onClose={() => setAddingNote(false)} />
      ) : null}
      {undo.element}
      {moving ? <MoveMatchesSheet category={moving} onClose={() => setMoving(null)} /> : null}
    </View>
  );
}

const useSt = makeStyles((colors) => ({
  row: {
    height: 62,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 15,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
  },
  addRow: { borderStyle: 'dashed' },
  rowOn: { borderWidth: 2, borderColor: colors.primary, paddingHorizontal: 14 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  note: { fontFamily: fonts.regular, fontSize: 13, color: colors.secondary, marginTop: 14 },
  delete: {
    flex: 1,
    height: 52,
    borderRadius: 8,
    backgroundColor: colors.danger,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  deleteText: { fontFamily: fonts.medium, fontSize: 15, color: colors.inverse },
  name: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  count: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.secondary,
    marginTop: 2,
  },
  input: {
    flex: 1,
    marginLeft: 12,
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.text,
    padding: 0,
  },
  iconBtn: { paddingHorizontal: 8, height: 40, justifyContent: 'center' },
  error: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.accent,
    marginTop: 6,
    marginLeft: 4,
  },
}));
