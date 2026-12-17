// The bottom bar while notes are selected (canvas 06g): "Move" (opens the category sheet) and "Delete N"
// (the notes vanish at once, with a 10-second Undo bar, 06h). Used by a category page and Favourites.
import { Feather } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { CategorySheet } from '@/components/note-sheets';
import type { useUndo } from '@/components/select';
import { Toast } from '@/components/ui';
import { useCategories } from '@/lib/hooks';
import { deleteNotes, finishDelete, moveNotes, undeleteNotes } from '@/lib/notes-service';
import type { ID, Note } from '@/lib/types';
import { fonts, makeStyles, useTheme } from '@/theme';

const plural = (n: number) => (n === 1 ? '1 note' : `${n} notes`);

/** The Move sheet and its "Moved …" toast. `current` = the category the screen shows (ticked in the sheet). */
export function useMoveSheet(current?: ID) {
  const { data: categories } = useCategories();
  const [notes, setNotes] = useState<{ list: Note[]; onDone: () => void } | null>(null);
  const [toast, setToast] = useState<{ key: number; text: string } | null>(null);
  const element = (
    <>
      {notes ? (
        <CategorySheet
          categories={categories ?? []}
          selected={current ?? notes.list[0]?.categoryId ?? ''}
          onSelect={async (categoryId) => {
            const { list, onDone } = notes;
            setNotes(null);
            await moveNotes(
              list.map((n) => n.id),
              categoryId,
            );
            const name = categories?.find((c) => c.id === categoryId)?.name ?? 'the category';
            setToast({ key: Date.now(), text: `Moved ${plural(list.length)} to ${name}` });
            onDone();
          }}
          onCreated={() => {}}
          onClose={() => setNotes(null)}
        />
      ) : null}
      {toast ? <Toast key={toast.key} text={toast.text} icon="folder" onTimeout={() => setToast(null)} /> : null}
    </>
  );
  return { open: (list: Note[], onDone: () => void) => setNotes({ list, onDone }), element };
}

export function SelectActions({
  notes,
  onDone,
  undo,
  move,
}: {
  notes: Note[];
  onDone: () => void;
  undo: ReturnType<typeof useUndo>;
  move: ReturnType<typeof useMoveSheet>;
}) {
  const st = useSt();
  const colors = useTheme();
  const none = notes.length === 0;
  const remove = async () => {
    const list = notes;
    onDone();
    await deleteNotes(list);
    undo.show(
      `${plural(list.length)} deleted`,
      () => undeleteNotes(list),
      () => finishDelete(list),
    );
  };
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <Pressable
        onPress={() => move.open(notes, onDone)}
        disabled={none}
        style={({ pressed }) => [st.move, (none || pressed) && { opacity: none ? 0.4 : 0.7 }]}
        accessibilityRole="button"
      >
        <Feather name="folder" size={18} color={colors.primary} />
        <Text style={st.moveText}>Move</Text>
      </Pressable>
      <Pressable
        onPress={remove}
        disabled={none}
        style={({ pressed }) => [st.delete, (none || pressed) && { opacity: none ? 0.4 : 0.85 }]}
        accessibilityRole="button"
      >
        <Feather name="trash-2" size={18} color={colors.inverse} />
        <Text style={st.deleteText}>{none ? 'Delete' : `Delete ${notes.length}`}</Text>
      </Pressable>
    </View>
  );
}

const useSt = makeStyles((colors) => ({
  move: {
    flex: 1,
    height: 52,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  moveText: { fontFamily: fonts.medium, fontSize: 15, color: colors.text },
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
}));
