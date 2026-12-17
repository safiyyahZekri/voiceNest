// Figma 03f · Review N notes (?noteId=<the recorded or typed note>). One text split into pieces: at the spoken
// keyword ("new note" / "نوت جديدة"), by the AI's topics (03d), or by hand (the scissors on Review and save).
// The pieces wait in notes-service (getSplit), because routes pass ids, not text.
// Each piece is a card: title, text, its own category chip and reminder chip (add / change / remove, with
// prayer times: "before Maghrib by 5 min"), all asked from the AI per piece; a piece the AI left in Unsorted
// shows its new-category idea ("+ New: Gym", 03c10).
// - "Merge with the note above" joins a piece back into the one before it.
// - "Split" on a card shows its sentences with "Split here" marks between them, so the user decides where.
// "Save N notes" keeps the first piece in the original note and creates the others (saveSplit), then goes Home.
// Leaving before saving asks "Save these notes?" (Save / Keep editing / Discard, components/leave-guard).
import { Feather } from '@expo/vector-icons';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import {
  CategorySheet,
  NewCategoryIdea,
  makeIdeaCategory,
  MoveMatchesSheet,
  ReminderSheet,
  detectReminder,
  reminderTitle,
  type Detected,
  type ReminderDraft,
} from '@/components/note-sheets';
import { useLeaveGuard } from '@/components/leave-guard';
import { GovernorateSheet } from '@/components/settings-sheets';
import { NoteEditor, OutlineButton, Page, PrimaryButton, Sub, TopBar } from '@/components/ui';
import { alarmPossible, asksForAlarm } from '@/lib/alarm';
import { useCategories } from '@/lib/hooks';
import { discard, getSplit, saveSplit, splitSentences, suggestText, type Suggestion } from '@/lib/notes-service';
import { UNSORTED_ID, type Category, type ID } from '@/lib/types';
import { fonts, lh, makeStyles, useTheme } from '@/theme';

type Piece = {
  key: number;
  title: string;
  body: string;
  categoryId: ID;
  draft: ReminderDraft;
  detected: Detected | null;
  suggestion: Suggestion | null;
  loading: boolean;
  touched: boolean; // the user picked the category: a late AI answer must not change it
  touchedReminder: boolean; // the user set or removed the reminder
};

const NO_REMINDER: ReminderDraft = { at: null, alarm: false, fromNote: false };
let nextKey = 1;
const makePiece = (body: string, from?: Partial<Piece>): Piece => ({
  key: nextKey++,
  title: '',
  body,
  categoryId: UNSORTED_ID,
  draft: NO_REMINDER,
  detected: null,
  suggestion: null,
  loading: true,
  touched: false,
  touchedReminder: false,
  ...from,
});

export default function SplitReview() {
  const st = useSt();
  const colors = useTheme();
  const { noteId } = useLocalSearchParams<{ noteId: string }>();
  const [split] = useState(() => getSplit(noteId));
  const [pieces, setPieces] = useState<Piece[]>(() => (split?.parts ?? []).map((p) => makePiece(p)));
  const [picking, setPicking] = useState<number | null>(null); // piece whose category sheet is open
  const [reminderFor, setReminderFor] = useState<number | null>(null); // piece whose reminder sheet is open
  const [cutting, setCutting] = useState<{ key: number; cuts: Set<number> } | null>(null); // "Split here" mode
  const [moving, setMoving] = useState<Category | null>(null);
  const [askGovernorate, setAskGovernorate] = useState(false);
  const [saving, setSaving] = useState(false);
  const { data: cats } = useCategories();
  const latest = useRef(pieces);
  useEffect(() => {
    latest.current = pieces;
  }, [pieces]);

  const patch = (key: number, p: Partial<Piece>) => setPieces((list) => list.map((x) => (x.key === key ? { ...x, ...p } : x)));

  /** The reminder a piece asks for; the first time a prayer is named without a governorate, ask for it. */
  const remind = async (piece: Piece, aiIso: string | null, govId?: string) => {
    const r = await detectReminder(piece.body, aiIso, govId);
    if (r.needsGovernorate) return setAskGovernorate(true);
    setPieces((list) =>
      list.map((x) =>
        x.key !== piece.key || x.body !== piece.body
          ? x
          : {
              ...x,
              detected: r.detected,
              draft: x.touchedReminder
                ? x.draft
                : r.detected
                  ? { at: r.detected.date, alarm: asksForAlarm(x.body) && alarmPossible(r.detected.date), fromNote: true }
                  : NO_REMINDER,
            },
      ),
    );
  };

  const ask = (piece: Piece) => {
    void suggestText(piece.body).then((s) => {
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
              },
        ),
      );
      void remind(piece, s.reminderAt);
    });
  };

  // Ask the AI about every piece once.
  useEffect(() => {
    pieces.forEach(ask);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const merge = (i: number) => {
    const above = pieces[i - 1];
    const merged = makePiece(`${above.body}\n${pieces[i].body}`, {
      title: above.title,
      categoryId: above.categoryId,
      touched: above.touched,
      draft: above.draft,
      touchedReminder: above.touchedReminder,
    });
    setPieces([...pieces.slice(0, i - 1), merged, ...pieces.slice(i + 1)]);
    ask(merged);
  };

  /** Apply the "Split here" marks: the card becomes one card per group of sentences. */
  const applyCuts = () => {
    if (!cutting) return;
    const i = pieces.findIndex((p) => p.key === cutting.key);
    const sentences = splitSentences(pieces[i].body);
    const groups: string[][] = [[]];
    sentences.forEach((s, n) => {
      groups[groups.length - 1].push(s);
      if (cutting.cuts.has(n) && n < sentences.length - 1) groups.push([]);
    });
    setCutting(null);
    if (groups.length < 2) return;
    const fresh = groups.map((g) => makePiece(g.join(' ')));
    setPieces([...pieces.slice(0, i), ...fresh, ...pieces.slice(i + 1)]);
    fresh.forEach(ask);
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
          reminderAt: p.draft.at && p.draft.at.getTime() > Date.now() ? p.draft.at.toISOString() : null,
          alarm: p.draft.alarm,
        })),
      );
      guard.allowLeave();
      router.dismissAll();
    } finally {
      setSaving(false);
    }
  };

  // Leaving before saving asks first (same dialog as 03c9); Discard deletes the recording / note.
  const guard = useLeaveGuard({
    dirty: !!split,
    title: n === 1 ? 'Save this note?' : `Save these ${n} notes?`,
    sub: "You haven't saved them yet. If you leave, they're gone.",
    saveLabel: n === 1 ? 'Save note' : `Save ${n} notes`,
    discardLabel: n === 1 ? 'Discard note' : 'Discard notes',
    onSave: async () => {
      await save(); // leaves the screen itself when it worked
      return false;
    },
    onDiscard: () => discard(noteId),
  });

  if (!split) return <Redirect href={{ pathname: '/new-note', params: { noteId } }} />;

  const openCat = pieces.find((p) => p.key === picking);
  const openRem = pieces.find((p) => p.key === reminderFor);

  return (
    <View style={{ flex: 1 }}>
      <Page
        header={<TopBar title={n === 1 ? 'Review your note' : `Review ${n} notes`} back="/" />}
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
        <Sub>
          {split.by === 'hand'
            ? 'Tap Split on a note to choose where it breaks, or merge notes back together. Then save.'
            : 'Split from one recording. Fix anything, then save.'}
        </Sub>
        {pieces.map((p, i) => {
          const sentences = cutting?.key === p.key ? splitSentences(p.body) : [];
          return (
            <View key={p.key}>
              {i > 0 ? (
                <Pressable onPress={() => merge(i)} style={st.merge} accessibilityRole="button">
                  <Feather name="corner-left-up" size={15} color={colors.accent} />
                  <Text style={st.mergeText}>Merge with the note above</Text>
                </Pressable>
              ) : null}
              <View style={st.card}>
                <View style={st.cardTop}>
                  <Text style={st.count}>
                    Note {i + 1} of {n}
                  </Text>
                  {cutting?.key === p.key ? null : (
                    <Pressable
                      onPress={() => setCutting({ key: p.key, cuts: new Set() })}
                      style={st.splitBtn}
                      hitSlop={8}
                      accessibilityLabel="Split this note"
                    >
                      <Feather name="scissors" size={14} color={colors.accent} />
                      <Text style={st.mergeText}>Split</Text>
                    </Pressable>
                  )}
                </View>

                {cutting?.key === p.key ? (
                  <View style={{ gap: 6 }}>
                    {sentences.length < 2 ? (
                      <Text style={st.hint}>This is one sentence. Add a full stop or a new line where it should split.</Text>
                    ) : (
                      <Text style={st.hint}>Tap between sentences to split there.</Text>
                    )}
                    {sentences.map((s, k) => (
                      <View key={k}>
                        <Text style={st.sentence}>{s}</Text>
                        {k < sentences.length - 1 ? (
                          <Pressable
                            onPress={() =>
                              setCutting((c) => {
                                if (!c) return c;
                                const cuts = new Set(c.cuts);
                                if (cuts.has(k)) cuts.delete(k);
                                else cuts.add(k);
                                return { ...c, cuts };
                              })
                            }
                            style={[st.cut, cutting.cuts.has(k) && st.cutOn]}
                            accessibilityRole="button"
                            accessibilityState={{ selected: cutting.cuts.has(k) }}
                          >
                            <Feather name="scissors" size={13} color={cutting.cuts.has(k) ? colors.inverse : colors.secondary} />
                            <Text style={[st.cutText, cutting.cuts.has(k) && { color: colors.inverse }]}>
                              {cutting.cuts.has(k) ? 'Splits here' : 'Split here'}
                            </Text>
                          </Pressable>
                        ) : null}
                      </View>
                    ))}
                    <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
                      <View style={{ flex: 1 }}>
                        <OutlineButton label="Cancel" onPress={() => setCutting(null)} />
                      </View>
                      <PrimaryButton
                        label={cutting.cuts.size ? `Make ${cutting.cuts.size + 1} notes` : 'Done'}
                        onPress={applyCuts}
                        style={{ flex: 1 }}
                      />
                    </View>
                  </View>
                ) : (
                  <>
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
                      <Pressable onPress={() => setReminderFor(p.key)} style={st.rem} accessibilityLabel="Reminder">
                        <Feather name="bell" size={14} color={p.draft.at ? colors.primary : colors.secondary} />
                        <Text style={[st.remText, !p.draft.at && { color: colors.secondary }]} numberOfLines={1}>
                          {p.draft.at ? reminderTitle(p.draft, p.detected) : 'Add reminder'}
                        </Text>
                        {p.draft.at ? (
                          <Pressable
                            onPress={() => patch(p.key, { draft: NO_REMINDER, touchedReminder: true })}
                            hitSlop={10}
                            accessibilityLabel="Remove reminder"
                          >
                            <Feather name="x" size={14} color={colors.secondary} />
                          </Pressable>
                        ) : null}
                      </Pressable>
                    </View>
                    {!p.loading &&
                    p.categoryId === UNSORTED_ID &&
                    p.suggestion?.newCategory &&
                    !all.some((c) => c.name.toLowerCase() === p.suggestion!.newCategory!.toLowerCase()) ? (
                      <NewCategoryIdea
                        name={p.suggestion.newCategory}
                        onCreate={async () => {
                          const c = await makeIdeaCategory(p.suggestion!.newCategory!);
                          if (!c) return;
                          patch(p.key, { categoryId: c.id, touched: true });
                          setMoving(c);
                        }}
                      />
                    ) : null}
                  </>
                )}
              </View>
            </View>
          );
        })}
      </Page>
      {guard.element}

      {openCat ? (
        <CategorySheet
          categories={all}
          selected={openCat.categoryId}
          suggested={
            openCat.suggestion && openCat.suggestion.categoryId !== UNSORTED_ID ? openCat.suggestion.categoryId : undefined
          }
          newCategory={openCat.suggestion?.newCategory}
          onSelect={(id) => {
            patch(openCat.key, { categoryId: id, touched: true });
            setPicking(null);
          }}
          onCreated={setMoving}
          onClose={() => setPicking(null)}
        />
      ) : null}
      {moving ? <MoveMatchesSheet category={moving} onClose={() => setMoving(null)} /> : null}

      {openRem ? (
        <ReminderSheet
          draft={openRem.draft}
          detected={openRem.detected}
          onDone={(d) => {
            patch(openRem.key, { draft: d, touchedReminder: true });
            setReminderFor(null);
          }}
          onClose={() => setReminderFor(null)}
        />
      ) : null}

      {askGovernorate ? (
        <GovernorateSheet
          onClose={() => setAskGovernorate(false)}
          onChosen={(gov) => latest.current.forEach((p) => void remind(p, p.suggestion?.reminderAt ?? null, gov))}
        />
      ) : null}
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
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  count: { fontFamily: fonts.medium, fontSize: 11, color: colors.secondary, letterSpacing: 0.5 },
  splitBtn: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  title: { fontFamily: fonts.medium, fontSize: 19, lineHeight: lh(19), color: colors.text, padding: 0 },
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
  chipText: { fontFamily: fonts.medium, fontSize: 13, color: colors.accent, maxWidth: 150 },
  rem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 10,
    height: 32,
    flexShrink: 1,
  },
  remText: { fontFamily: fonts.regular, fontSize: 12, color: colors.text, flexShrink: 1 },
  merge: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', marginTop: 12, paddingVertical: 4 },
  mergeText: { fontFamily: fonts.medium, fontSize: 12, color: colors.accent },
  hint: { fontFamily: fonts.regular, fontSize: 12, lineHeight: lh(12), color: colors.secondary },
  sentence: { fontFamily: fonts.regular, fontSize: 14, lineHeight: lh(14), color: colors.text, writingDirection: 'auto' },
  cut: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginVertical: 6,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
  },
  cutOn: { backgroundColor: colors.primary, borderColor: colors.primary, borderStyle: 'solid' },
  cutText: { fontFamily: fonts.medium, fontSize: 12, color: colors.secondary },
}));
