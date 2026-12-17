// Canvas 09 · Next reminders: every note whose reminder is still ahead, soonest first, grouped by day
// (Today / Tomorrow · Fri 18 Dec / Thu 24 Dec). Each card: the time (and "After Isha" for a prayer reminder),
// the title, its category, and a clock when it also rings as an alarm. Tapping a card opens /note/[id].
// Reached from the nest menu ("Next reminders"). "New note" → Record or Write; the AI picks the category.
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { AddNoteSheet } from '@/components/note-sheets';
import { H1, Page, PrimaryButton, SearchBar, Sub, Tag } from '@/components/ui';
import { useCategories, useUpcomingReminders } from '@/lib/hooks';
import { detectPrayer } from '@/lib/prayer-times';
import type { Note } from '@/lib/types';
import { fonts, lh, makeStyles, useTheme } from '@/theme';

const time = (d: Date) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const dateLabel = (d: Date) => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

function dayLabel(d: Date) {
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(d) - start(new Date())) / 86400000);
  if (days === 0) return 'Today';
  if (days === 1) return `Tomorrow · ${dateLabel(d)}`;
  return dateLabel(d);
}

/** "After Isha" / "Before Maghrib" when the note hangs its reminder on a prayer. */
function prayerHint(note: Note) {
  const m = detectPrayer(note.body);
  return m && !m.bare ? `${m.before ? 'Before' : 'After'} ${m.prayer}` : null;
}

export default function RemindersScreen() {
  const st = useSt();
  const colors = useTheme();
  const { data } = useUpcomingReminders();
  const { data: cats } = useCategories();
  const list = data ?? [];
  const [adding, setAdding] = useState(false);

  // Group by day, keeping the soonest-first order.
  const groups: { label: string; notes: Note[] }[] = [];
  for (const n of list) {
    const label = dayLabel(new Date(n.reminderAt!));
    const last = groups[groups.length - 1];
    if (last?.label === label) last.notes.push(n);
    else groups.push({ label, notes: [n] });
  }

  return (
    <View style={{ flex: 1 }}>
      <Page
        header={<SearchBar lead="logo" here="reminders" />}
        scroll
        actions={
          <View style={{ flexDirection: 'row' }}>
            <PrimaryButton icon="plus" label="New note" onPress={() => setAdding(true)} />
          </View>
        }
      >
        <View style={st.titleRow}>
          <Feather name="bell" size={24} color={colors.primary} />
          <H1>Next reminders</H1>
        </View>
        <Sub size={12}>{list.length ? `${list.length} coming up · soonest first` : 'Nothing coming up'}</Sub>
        {list.length === 0 ? (
          <Text style={st.empty}>Say “remind me…” in a note, or add a reminder when you save it.</Text>
        ) : (
          groups.map((g) => (
            <View key={g.label}>
              <Text style={st.day}>{g.label}</Text>
              <View style={{ gap: 8 }}>
                {g.notes.map((n) => {
                  const hint = prayerHint(n);
                  const title = n.title || n.body.split('\n')[0] || 'Untitled note';
                  return (
                    <Pressable
                      key={n.id}
                      onPress={() => router.push({ pathname: '/note/[id]', params: { id: n.id } })}
                      style={({ pressed }) => [st.card, pressed && { opacity: 0.8 }]}
                      accessibilityLabel={`${title}, ${time(new Date(n.reminderAt!))}`}
                    >
                      <View style={st.when}>
                        <Text style={st.time}>{time(new Date(n.reminderAt!))}</Text>
                        {hint ? <Text style={st.hint}>{hint}</Text> : null}
                      </View>
                      <View style={{ flex: 1, gap: 6 }}>
                        <Text style={st.title} numberOfLines={1}>
                          {title}
                        </Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <Tag text={cats?.find((c) => c.id === n.categoryId)?.name ?? 'Unsorted'} />
                          {n.alarm ? (
                            <Feather name="clock" size={15} color={colors.secondary} accessibilityLabel="Alarm" />
                          ) : null}
                        </View>
                      </View>
                      <Feather name="chevron-right" size={18} color={colors.secondary} />
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))
        )}
      </Page>
      {adding ? <AddNoteSheet target={{}} sub="The AI picks a category for it." onClose={() => setAdding(false)} /> : null}
    </View>
  );
}

const useSt = makeStyles((colors) => ({
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  day: {
    fontFamily: fonts.semibold,
    fontSize: 10,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: colors.secondary,
    marginTop: 20,
    marginBottom: 8,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  when: { width: 70 },
  time: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: lh(16), color: colors.primary },
  hint: { fontFamily: fonts.regular, fontSize: 12, color: colors.secondary },
  title: { fontFamily: fonts.medium, fontSize: 15, lineHeight: lh(15), color: colors.text },
  empty: { fontFamily: fonts.regular, fontSize: 14, color: colors.secondary, textAlign: 'center', marginTop: 40 },
}));
