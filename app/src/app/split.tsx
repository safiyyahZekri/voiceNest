// Figma 03f · Review N notes (?noteId=<the recorded note>). One recording split into pieces, either at the
// spoken keyword ("new note" / "نوت جديدة") or by the AI's topics (03d). The pieces wait in notes-service
// (getSplit), because routes pass ids, not text.
// Each piece is a card: title, text (NoteEditor), its own category chip and reminder, both asked from the AI
// per piece. "Merge with the note above" joins a piece back into the one before it. "Save N notes" keeps the
// first piece in the recorded note and creates the others (saveSplit), then goes Home.
import { Feather } from '@expo/vector-icons';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { CategorySheet, MoveMatchesSheet, futureDate } from '@/components/note-sheets';
import { reminderLabel } from '@/components/time-picker';
import { NoteEditor, Page, PrimaryButton, Sub, TopBar } from '@/components/ui';
import { useCategories } from '@/lib/hooks';
import { getSplit, saveSplit, suggestText, type Suggestion } from '@/lib/notes-service';
import { UNSORTED_ID, type Category, type ID } from '@/lib/types';
import { fonts, lh, makeStyles, useTheme } from '@/theme';

type Piece = {
  key: number;
  title: string;
  body: string;
  categoryId: ID;
  reminderAt: string | null;
  suggestion: Suggestion | null;
  loading: boolean;
  touched: boolean; // the user picked the category: a late AI answer must not change it
};

let nextKey = 1;
const makePiece = (body: string): Piece => ({
  key: nextKey++,
  title: '',
  body,
  categoryId: UNSORTED_ID,
  reminderAt: null,
  suggestion: null,
  loading: true,
  touched: false,
});

export default function SplitReview() {
  const st = useSt();
  const colors = useTheme();
  const { noteId } = useLocalSearchParams<{ noteId: string }>();
  const [split] = useState(() => getSplit(noteId));
  const [pieces, setPieces] = useState<Piece[]>(() => (split?.parts ?? []).map(makePiece));
  const [picking, setPicking] = useState<number | null>(null); // key of the piece whose category sheet is open
  const [moving, setMoving] = useState<Category | null>(null);
  const [saving, setSaving] = useState(false);
  const { data: cats } = useCategories();

  const patch = (key: number, p: Partial<Piece>) => setPieces((list) => list.map((x) => (x.key === key ? { ...x, ...p } : x)));

  const ask = (piece: Piece) => {
    void suggestText(piece.body).then((s) =>
      setPieces((list) =>
        list.map((x) =>
          x.key !== piece.key || x.body !== piece.body
            ? x
            : {
                ...x,
                suggestion: s,
                loading: false,
                categoryId: x.touched ? x.categoryId : s.categoryId,
                title: x.title || s.title,
                reminderAt: futureDate(s.reminderAt)?.toISOString() ?? null,
              },
        ),
      ),
    );
  };

  // Ask the AI about every piece once.
  useEffect(() => {
    pieces.forEach(ask);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!split) return <Redirect href={{ pathname: '/new-note', params: { noteId } }} />;

  const merge = (i: number) => {
    const above = pieces[i - 1];
    const merged = {
      ...makePiece(`${above.body}\n${pieces[i].body}`),
      title: above.title,
      categoryId: above.categoryId,
      touched: above.touched,
    };
    setPieces([...pieces.slice(0, i - 1), merged, ...pieces.slice(i + 1)]);
    ask(merged);
  };

  const all = cats ?? [];
  const n = pieces.length;
  const busy = pieces.some((p) => p.loading);

  const save = async () => {
    if (saving || busy) return;
    setSaving(true);
    try {
      await saveSplit(
        noteId,
        pieces.map((p) => ({
          title: p.title.trim() || p.body.trim().split(/\s+/).slice(0, 5).join(' '),
          body: p.body,
          categoryId: p.categoryId,
          reminderAt: p.reminderAt,
        })),
      );
      router.dismissAll();
    } finally {
      setSaving(false);
    }
  };

  const open = pieces.find((p) => p.key === picking);

  return (
    <View style={{ flex: 1 }}>
      <Page
        header={<TopBar title={`Review ${n} notes`} back="/" />}
        scroll
        actions={
          <View style={{ flexDirection: 'row' }}>
            <PrimaryButton
              label={saving ? 'Saving…' : busy ? 'Finding categories…' : n === 1 ? 'Save note' : `Save ${n} notes`}
              onPress={save}
              style={saving || busy ? { opacity: 0.5 } : undefined}
            />
          </View>
        }
      >
        <Sub>Split from one recording. Fix anything, then save.</Sub>
        {pieces.map((p, i) => (
          <View key={p.key}>
            {i > 0 ? (
              <Pressable onPress={() => merge(i)} style={st.merge} accessibilityRole="button">
                <Feather name="corner-left-up" size={15} color={colors.accent} />
                <Text style={st.mergeText}>Merge with the note above</Text>
              </Pressable>
            ) : null}
            <View style={st.card}>
              <Text style={st.count}>
                Note {i + 1} of {n}
              </Text>
              <TextInput
                value={p.title}
                onChangeText={(t) => patch(p.key, { title: t })}
                placeholder="Untitled note"
                placeholderTextColor={colors.secondary}
                style={st.title}
              />
              <NoteEditor value={p.body} onChangeText={(t) => patch(p.key, { body: t })} />
              <View style={st.row}>
                <Pressable onPress={() => setPicking(p.key)} style={st.chip} accessibilityLabel="Choose category">
                  <Feather name="folder" size={14} color={colors.accent} />
                  <Text style={st.chipText} numberOfLines={1}>
                    {p.loading ? 'Finding a category…' : (all.find((c) => c.id === p.categoryId)?.name ?? 'Unsorted')}
                  </Text>
                  {p.loading ? (
                    <ActivityIndicator size="small" color={colors.secondary} />
                  ) : (
                    <Feather name="chevron-down" size={14} color={colors.secondary} />
                  )}
                </Pressable>
                {p.reminderAt ? (
                  <Pressable
                    onPress={() => patch(p.key, { reminderAt: null })}
                    style={st.rem}
                    accessibilityLabel="Remove reminder"
                  >
                    <Feather name="bell" size={14} color={colors.primary} />
                    <Text style={st.remText}>{reminderLabel(new Date(p.reminderAt))}</Text>
                    <Feather name="x" size={14} color={colors.secondary} />
                  </Pressable>
                ) : null}
              </View>
            </View>
          </View>
        ))}
      </Page>

      {open ? (
        <CategorySheet
          categories={all}
          selected={open.categoryId}
          suggested={open.suggestion && open.suggestion.categoryId !== UNSORTED_ID ? open.suggestion.categoryId : undefined}
          newCategory={open.suggestion?.newCategory}
          onSelect={(id) => {
            patch(open.key, { categoryId: id, touched: true });
            setPicking(null);
          }}
          onCreated={setMoving}
          onClose={() => setPicking(null)}
        />
      ) : null}
      {moving ? <MoveMatchesSheet category={moving} onClose={() => setMoving(null)} /> : null}
    </View>
  );
}

const useSt = makeStyles((colors) => ({
  card: {
    marginTop: 14,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    gap: 8,
  },
  count: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.secondary,
    letterSpacing: 0.5,
  },
  title: {
    fontFamily: fonts.medium,
    fontSize: 19,
    lineHeight: lh(19),
    color: colors.text,
    padding: 0,
  },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.chip,
    borderRadius: 8,
    paddingHorizontal: 10,
    height: 32,
  },
  chipText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.accent,
    maxWidth: 170,
  },
  rem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 10,
    height: 32,
  },
  remText: { fontFamily: fonts.regular, fontSize: 12, color: colors.text },
  merge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'center',
    marginTop: 12,
    paddingVertical: 4,
  },
  mergeText: { fontFamily: fonts.medium, fontSize: 12, color: colors.accent },
}));
