// Figma 05 · Your categories. Owner: Person A.
//
// A Favourites row on top (star + count → /favorites): not a category, so it can't be renamed or deleted.
// Then every category with its note count: the most recently changed first, empty ones last A–Z (Unsorted is
// sorted like the others). "New category" adds one, then offers to move matching Unsorted notes into it
// (06d); each row can be renamed
// or deleted inline, except Unsorted (built in). Deleting asks first and moves its notes to Unsorted.
// Errors (empty or duplicate name) show under the row. Tapping a row → /category/[id].
import { Feather, Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { MoveMatchesSheet } from '@/components/note-sheets';
import { H1, OutlineButton, Page, SearchBar, Sub } from '@/components/ui';
import { addCategory, deleteCategory, renameCategory } from '@/lib/db';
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

  const confirmDelete = (id: string, name: string, count: number) => {
    Alert.alert(
      `Delete "${name}"?`,
      count > 0 ? `Its ${count} ${count === 1 ? 'note' : 'notes'} will move to Unsorted.` : 'This category is empty.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => deleteCategory(id).catch((e) => Alert.alert('Could not delete', messageOf(e))),
        },
      ],
    );
  };

  return (
    <View style={{ flex: 1 }}>
      <Page
        header={<SearchBar lead="add" />}
        scroll
        actions={<OutlineButton label="Back to voiceNest" onPress={() => router.navigate('/')} />}
      >
        <H1>Your categories</H1>
        <Sub>A place for every thought.</Sub>
        <View style={{ marginTop: 26, gap: 10 }}>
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

          {adding ? (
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
            return (
              <Pressable
                key={c.id}
                onPress={() =>
                  router.push({
                    pathname: '/category/[id]',
                    params: { id: c.id },
                  })
                }
                style={({ pressed }) => [st.row, pressed && { opacity: 0.8 }]}
                accessibilityLabel={`Open ${c.name}`}
              >
                <Feather name="folder" size={22} color={colors.accent} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={st.name}>{c.name}</Text>
                  <Text style={st.count}>
                    {n} {n === 1 ? 'note' : 'notes'}
                  </Text>
                </View>
                {c.isSystem ? null : (
                  <>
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
                    <Pressable
                      onPress={() => confirmDelete(c.id, c.name, n)}
                      hitSlop={8}
                      accessibilityLabel={`Delete ${c.name}`}
                      style={st.iconBtn}
                    >
                      <Feather name="trash-2" size={18} color={colors.secondary} />
                    </Pressable>
                  </>
                )}
                <Feather name="chevron-right" size={20} color={colors.secondary} />
              </Pressable>
            );
          })}
        </View>
      </Page>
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
