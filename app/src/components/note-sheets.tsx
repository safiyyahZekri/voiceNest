// Pieces shared by the "Review and save" screen (Figma 03c), the split review (03f) and Edit note (07b):
// - SaveStrip (03c): category row (chip + tag opens the category sheet; Re-suggest), the AI's new-category idea
//   when it chose Unsorted ("+ New: Gym", 03c10 / 03c11; also NewCategoryIdea + makeIdeaCategory for split
//   pieces) and the reminder row (bell, time, switch).
// - detectReminder(): the reminder a text asks for. A prayer ("before Maghrib by 5 min") wins over the AI's time;
//   with no AI time, lib/time-detect reads clock times and delays itself.
// - ReminderSheet (03c5 / 03c8 / 04d): presets, "After Maghrib" when the note says so, Pick a time,
//   "Ring as an alarm" (off and explained when the time is more than 24 h away), "Add to calendar".
//   Web app: no alarm / calendar rows; Done asks for notification permission (from the tap, as iOS requires).
// - CategorySheet (03c6 / 03c7 / 07c): all categories, the AI's new-category idea, "+ New category".
// - MoveMatchesSheet (06d): after creating a category, offers to move matching Unsorted notes into it.
// - AddNoteSheet (06b / 06c): "Add a note" from a category page or Favourites: Record or Write, landing there.
// - reminder presets (tonight / tomorrow morning / next week) as real dates.
// The category row, the reminder row and the sheet's alarm / calendar group are tour targets (components/tour.tsx).
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { TimePicker, defaultStart, reminderLabel } from '@/components/time-picker';
import { alarmHint, alarmPossible } from '@/lib/alarm';
import { addCategory, getCategories } from '@/lib/db';
import { moveNotes } from '@/lib/notes-service';
import {
  detectPrayer,
  governorate,
  mentionOffset,
  nextPrayerReminder,
  prayerPhrase,
  type PrayerMention,
  type PrayerReminder,
} from '@/lib/prayer-times';
import { findUnsortedMatches } from '@/lib/semantic-search';
import { detectTime, hasClockTime } from '@/lib/time-detect';
import { getSettings, useSettings } from '@/lib/settings';
import type { Category, ID, Note } from '@/lib/types';
import { askForWebNotifications } from '@/lib/web-push';
import { fonts, lh, makeStyles, useTheme } from '@/theme';
import { CalendarSheet } from './settings-sheets';
import { tourTarget } from './tour';
import { CategoryChoice, Checkbox, OutlineButton, Pill, PrimaryButton, SettingsGroup, SettingsRow, Sheet, Toggle } from './ui';

// ---- reminder times ----

function at(hour: number, addDays: number) {
  const d = new Date();
  d.setDate(d.getDate() + addDays);
  d.setHours(hour, 0, 0, 0);
  return d;
}
export function tonight() {
  const d = at(20, 0);
  return d.getTime() > Date.now() + 60_000 ? d : at(20, 1); // already past 8 PM → tomorrow 8 PM
}
export const tomorrowMorning = () => at(9, 1);
export function nextMonday() {
  const add = (8 - new Date().getDay()) % 7 || 7; // Sunday = 0, Monday = 1
  return at(9, add);
}
export function futureDate(iso?: string | null): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return !Number.isNaN(d.getTime()) && d.getTime() > Date.now() ? d : null;
}

/** What the note said: an AI-found time, or "after <prayer>" worked out with the user's governorate. */
export type Detected = {
  date: Date;
  prayer: PrayerReminder | null;
  offset: number;
};

/** The reminder being edited: the real time (or null), and whether it should ring as an alarm. */
export type ReminderDraft = {
  at: Date | null;
  alarm: boolean;
  fromNote: boolean;
};

/** "Tomorrow · 9:00 AM", or for a prayer reminder "Today · 15 min after Maghrib". */
export function reminderTitle(draft: ReminderDraft, detected: Detected | null): string {
  if (!draft.at) return 'No reminder';
  if (draft.fromNote && detected?.prayer) {
    return `${reminderLabel(draft.at).split(' · ')[0]} · ${prayerPhrase(detected.prayer.prayer, detected.offset)}`;
  }
  return reminderLabel(draft.at);
}

/**
 * The reminder a text asks for. A prayer mention wins over the AI's time (the AI can't know prayer times).
 * needsGovernorate: the note names a prayer but the user hasn't picked a governorate yet (show 04e first).
 */
export async function detectReminder(
  text: string,
  aiIso: string | null,
  govId = getSettings().governorate,
): Promise<{ detected: Detected | null; needsGovernorate: PrayerMention | null }> {
  const mention = detectPrayer(text);
  // Just a prayer's name next to a clock time ("بكرة العصر الساعة ٤"): the clock time wins.
  if (mention && !(mention.bare && hasClockTime(text))) {
    const offset = mentionOffset(mention, getSettings().prayerOffset);
    if (!govId) {
      // Only ask for the governorate when the prayer can still be ahead (Cairo's times, with half an hour to
      // spare for the rest of Egypt). Already passed → no reminder, and no question.
      const probe = await nextPrayerReminder(mention.prayer, 'cairo', offset, mention.day, new Date(Date.now() - 30 * 60000));
      return { detected: null, needsGovernorate: probe ? mention : null };
    }
    const p = await nextPrayerReminder(mention.prayer, govId, offset, mention.day);
    // Already passed on that day → no reminder (not tomorrow, unless the note said tomorrow).
    return { detected: p ? { date: p.remindAt, prayer: p, offset } : null, needsGovernorate: null };
  }
  // A clock time written out plainly ("الساعة ٧ النهاردة", "at 7 pm"): the app's own reading, which follows the
  // rules exactly (the AI sometimes moves "today at 7" to tomorrow morning). Otherwise the AI's time, and if
  // it gave none (offline, rate limited, or it missed it), the app's reading of delays like "كمان ساعتين".
  const own = detectTime(text);
  const d = own && hasClockTime(text) ? own : (futureDate(aiIso) ?? own);
  return { detected: d ? { date: d, prayer: null, offset: 0 } : null, needsGovernorate: null };
}

/** "5:32 PM · Maghrib is at 5:17 PM in Alexandria". */
export function prayerLine(d: Detected, govId: string | null): string {
  if (!d.prayer) return '';
  const t = (x: Date) => x.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${t(d.prayer.remindAt)} · ${d.prayer.prayer} is at ${t(d.prayer.prayerAt)} in ${governorate(govId)?.name ?? 'your city'}`;
}

// ---- save strip (03c) ----

/** The AI's idea made a category, or the one already called that. null if the name is unusable. */
export async function makeIdeaCategory(name: string): Promise<Category | null> {
  try {
    return await addCategory(name);
  } catch {
    const key = name.trim().toLowerCase();
    return (await getCategories()).find((c) => c.name.toLowerCase() === key) ?? null;
  }
}

/** "Nothing fits. The AI suggests a new category.  [+ New: Gym]" (03c10). */
export function NewCategoryIdea({ name, onCreate }: { name: string; onCreate: () => void }) {
  const st = useSt();
  const colors = useTheme();
  return (
    <View style={st.ideaRow}>
      <Text style={st.ideaHint}>Nothing fits. The AI suggests a new category.</Text>
      <Pressable
        onPress={onCreate}
        style={({ pressed }) => [st.ideaBtn, pressed && { opacity: 0.7 }]}
        accessibilityRole="button"
        accessibilityLabel={`Create the category ${name}`}
      >
        <Feather name="plus" size={15} color={colors.primary} />
        <Text style={st.ideaBtnText} numberOfLines={1}>
          New: {name}
        </Text>
      </Pressable>
    </View>
  );
}

export function SaveStrip({
  idea,
  onCreateIdea,
  categoryName,
  tag,
  updating,
  onChangeCategory,
  onResuggest,
  reminderOn,
  reminderText,
  reminderSub,
  onReminderPress,
  onToggleReminder,
}: {
  /** The AI's new-category name, shown only while the note is in Unsorted. */
  idea?: string | null;
  onCreateIdea?: () => void;
  categoryName: string;
  tag?: string;
  updating?: boolean;
  onChangeCategory: () => void;
  onResuggest?: () => void;
  reminderOn: boolean;
  reminderText: string;
  reminderSub?: string;
  onReminderPress: () => void;
  onToggleReminder: (on: boolean) => void;
}) {
  const st = useSt();
  const colors = useTheme();
  return (
    <View style={st.strip}>
      <View style={st.stripRow} {...tourTarget('save.category')}>
        <Pressable onPress={onChangeCategory} style={st.chip} accessibilityLabel={`Category: ${categoryName}. Change`}>
          <Feather name="folder" size={15} color={colors.accent} />
          <Text style={st.chipText} numberOfLines={1}>
            {updating ? 'Updating suggestion…' : categoryName}
          </Text>
          {tag && !updating ? <Text style={st.chipTag}>{tag}</Text> : null}
        </Pressable>
        <View style={{ flex: 1 }} />
        {updating ? <ActivityIndicator size="small" color={colors.secondary} /> : null}
        {onResuggest && !updating ? (
          <Pressable onPress={onResuggest} hitSlop={8} style={st.resuggest} accessibilityLabel="Suggest the category again">
            <Feather name="refresh-cw" size={13} color={colors.accent} />
            <Text style={st.link}>Re-suggest</Text>
          </Pressable>
        ) : null}
      </View>
      {idea && onCreateIdea && !updating ? (
        <View style={{ paddingHorizontal: 14, paddingBottom: 12 }}>
          <NewCategoryIdea name={idea} onCreate={onCreateIdea} />
        </View>
      ) : null}
      <View style={st.stripDivider} />
      <Pressable
        onPress={onReminderPress}
        style={st.stripRow}
        accessibilityLabel="Reminder settings"
        {...tourTarget('save.reminder')}
      >
        <Feather name="bell" size={18} color={reminderOn ? colors.primary : colors.secondary} />
        <View style={{ flex: 1 }}>
          <Text style={[st.remText, !reminderOn && { color: colors.secondary }]} numberOfLines={1}>
            {reminderText}
          </Text>
          {reminderSub ? (
            <Text style={st.remSub} numberOfLines={1}>
              {reminderSub}
            </Text>
          ) : null}
        </View>
        <Toggle value={reminderOn} onChange={onToggleReminder} label="Reminder" />
      </Pressable>
    </View>
  );
}

// ---- reminder sheet (03c5) ----

type TimeKey = 'detected' | 'tonight' | 'morning' | 'week' | 'pick';

export function ReminderSheet({
  draft,
  detected,
  onDone,
  onClose,
}: {
  draft: ReminderDraft;
  detected: Detected | null;
  onDone: (d: ReminderDraft) => void;
  onClose: () => void;
}) {
  const st = useSt();
  const colors = useTheme();
  const settings = useSettings();
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [key, setKey] = useState<TimeKey>(() => {
    if (draft.fromNote && detected) return 'detected';
    if (!draft.at) return detected ? 'detected' : 'pick';
    return 'pick';
  });
  // The picker shows a time before it's touched: start from that same time, or "Pick a time" would read as
  // no time at all (the alarm switch wouldn't turn on and Done would save nothing).
  const [picked, setPicked] = useState<Date>(() => draft.at ?? defaultStart());
  const [alarm, setAlarm] = useState(draft.alarm);

  const when: Date | undefined =
    key === 'detected'
      ? detected?.date
      : key === 'tonight'
        ? tonight()
        : key === 'morning'
          ? tomorrowMorning()
          : key === 'week'
            ? nextMonday()
            : picked;
  const canAlarm = alarmPossible(when);
  const next: ReminderDraft = {
    at: when ?? null,
    alarm: alarm && canAlarm,
    fromNote: key === 'detected',
  };

  const pills: { key: TimeKey; label: string }[] = [
    ...(detected
      ? [
          {
            key: 'detected' as const,
            label: detected.prayer ? `${detected.offset < 0 ? 'Before' : 'After'} ${detected.prayer.prayer}` : 'Detected',
          },
        ]
      : []),
    { key: 'tonight', label: 'Tonight' },
    { key: 'morning', label: 'Tomorrow morning' },
    { key: 'week', label: 'Next week' },
    { key: 'pick', label: 'Pick a time' },
  ];

  if (calendarOpen) return <CalendarSheet firstTime={!settings.calendar} onClose={() => setCalendarOpen(false)} />;

  return (
    <Sheet title="Reminder" onClose={onClose}>
      <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ gap: 14 }} keyboardShouldPersistTaps="handled">
        <View style={st.pills}>
          {pills.map((p) => (
            <Pill key={p.key} text={p.label} selected={key === p.key} onPress={() => setKey(p.key)} />
          ))}
        </View>
        {/* Tapping the time opens the picker on that time (so a preset can be nudged). */}
        <Pressable
          onPress={() => {
            if (key === 'pick') return;
            if (when) setPicked(when);
            setKey('pick');
          }}
          style={st.timeBox}
          accessibilityRole="button"
          accessibilityLabel="Change the time"
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={[st.timeText, { flex: 1 }]}>{when ? reminderTitle(next, detected) : 'Choose a day and time below'}</Text>
            {key === 'pick' ? null : <Feather name="edit-2" size={14} color={colors.secondary} />}
          </View>
          {key === 'detected' && detected?.prayer ? (
            <Text style={st.timeSub}>{prayerLine(detected, settings.governorate)}</Text>
          ) : null}
        </Pressable>
        {key === 'pick' ? <TimePicker initial={picked} onChange={setPicked} /> : null}
        {key === 'detected' ? (
          <Text style={st.note}>
            {detected?.prayer
              ? `Detected from your note: “${detected.offset < 0 ? 'before' : 'after'} ${detected.prayer.prayer}”`
              : 'Detected from your note'}
          </Text>
        ) : null}
        {/* Web: no alarm (Android only) or calendar (no web support), so no group at all. */}
        {Platform.OS !== 'web' ? (
          <View {...tourTarget('reminder.options')}>
            <SettingsGroup>
              {Platform.OS === 'android' ? (
                <SettingsRow
                  label="Ring as an alarm"
                  hint={alarmHint(when)}
                  right={
                    <Toggle
                      value={alarm && canAlarm}
                      onChange={(v) => canAlarm && setAlarm(v)}
                      label="Ring as an alarm"
                      disabled={!canAlarm}
                    />
                  }
                />
              ) : null}
              <SettingsRow
                label="Add to calendar"
                value={settings.calendar?.title ?? 'Off'}
                onPress={() => setCalendarOpen(true)}
                last
              />
            </SettingsGroup>
          </View>
        ) : null}
      </ScrollView>
      <View style={st.buttons}>
        {draft.at ? (
          <View style={{ flex: 1 }}>
            <OutlineButton label="No reminder" onPress={() => onDone({ at: null, alarm: false, fromNote: false })} />
          </View>
        ) : null}
        <PrimaryButton
          label="Done"
          onPress={() => {
            if (!(when && when.getTime() > Date.now())) return onClose();
            askForWebNotifications(); // web: must run inside this tap (iOS rule); no-op on Android
            onDone(next);
          }}
          style={{ flex: 1 }}
        />
      </View>
    </Sheet>
  );
}

// ---- category sheet (03c6 / 03c7 / 07c) ----

export function CategorySheet({
  categories,
  selected,
  suggested,
  tag,
  newCategory,
  onSelect,
  onCreated,
  onClose,
}: {
  categories: { id: ID; name: string }[];
  selected: ID;
  suggested?: ID;
  tag?: string;
  /** The AI's idea when nothing fits (03c7). */
  newCategory?: string | null;
  onSelect: (id: ID) => void;
  /** A category was just made here (already selected): the caller may offer to move matching notes. */
  onCreated: (c: Category) => void;
  onClose: () => void;
}) {
  const st = useSt();
  const colors = useTheme();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const idea = newCategory && !categories.some((c) => c.name.toLowerCase() === newCategory.toLowerCase()) ? newCategory : null;

  const create = async (raw: string) => {
    try {
      const c = await addCategory(raw);
      onSelect(c.id);
      onCreated(c);
    } catch (e) {
      setError(String(e).includes('exists') ? 'You already have a category with that name.' : 'Type a name first.');
    }
  };

  return (
    <Sheet title="Choose a category" onClose={onClose}>
      {idea ? (
        <View style={st.idea}>
          <View style={{ flex: 1 }}>
            <Text style={st.ideaSub}>Nothing fits. Suggested new category</Text>
            <Text style={st.ideaName}>{idea}</Text>
          </View>
          <PrimaryButton label="Create" onPress={() => create(idea)} style={{ flex: 0, paddingHorizontal: 22, height: 44 }} />
        </View>
      ) : null}
      <ScrollView style={{ maxHeight: 340 }} keyboardShouldPersistTaps="handled">
        <CategoryChoice options={categories} selected={selected} suggested={suggested} tag={tag} onSelect={onSelect} />
      </ScrollView>
      {adding ? (
        <View style={{ gap: 8 }}>
          <View style={st.addRow}>
            <TextInput
              value={name}
              onChangeText={(t) => {
                setName(t);
                setError('');
              }}
              placeholder="Category name"
              placeholderTextColor={colors.secondary}
              style={st.input}
              autoFocus
              onSubmitEditing={() => create(name)}
              returnKeyType="done"
            />
            <PrimaryButton label="Create" onPress={() => create(name)} style={{ flex: 0, paddingHorizontal: 22, height: 44 }} />
          </View>
          {error ? <Text style={st.error}>{error}</Text> : null}
        </View>
      ) : (
        <Pressable onPress={() => setAdding(true)} style={st.newRow} accessibilityRole="button">
          <Feather name="plus" size={18} color={colors.accent} />
          <Text style={st.newText}>New category</Text>
        </Pressable>
      )}
    </Sheet>
  );
}

// ---- move matching Unsorted notes (06d) ----

export function MoveMatchesSheet({ category, onClose }: { category: { id: ID; name: string }; onClose: () => void }) {
  const st = useSt();
  const colors = useTheme();
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [ticked, setTicked] = useState<Set<ID>>(new Set());

  useEffect(() => {
    let alive = true;
    findUnsortedMatches(category.name).then((list) => {
      if (!alive) return;
      if (list.length === 0) return onClose(); // nothing to offer: don't show an empty sheet
      setNotes(list);
      setTicked(new Set(list.map((n) => n.id)));
    });
    return () => {
      alive = false;
    };
  }, [category.name]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!notes) return null;
  const n = ticked.size;
  return (
    <Sheet
      title={`Move matching notes into ${category.name}?`}
      sub="These notes are in Unsorted and look like they belong there."
      onClose={onClose}
    >
      <ScrollView style={{ maxHeight: 320 }}>
        {notes.map((note) => (
          <Checkbox
            key={note.id}
            checked={ticked.has(note.id)}
            label={note.title.trim() || note.body.trim().split('\n')[0].slice(0, 60) || 'Untitled note'}
            onToggle={() =>
              setTicked((t) => {
                const next = new Set(t);
                if (next.has(note.id)) next.delete(note.id);
                else next.add(note.id);
                return next;
              })
            }
          />
        ))}
      </ScrollView>
      <View style={st.buttons}>
        <View style={{ flex: 1 }}>
          <OutlineButton label="Not now" onPress={onClose} />
        </View>
        <PrimaryButton
          label={n === 1 ? 'Move 1 note' : `Move ${n} notes`}
          onPress={async () => {
            if (n > 0) await moveNotes([...ticked], category.id);
            onClose();
          }}
          style={{ flex: 1, opacity: n === 0 ? 0.5 : 1 }}
        />
      </View>
      <Text style={[st.note, { color: colors.secondary }]}>You can always move notes later from the note itself.</Text>
    </Sheet>
  );
}

// ---- add a note from a category / Favourites (06b / 06c) ----

export function AddNoteSheet({
  target,
  sub,
  onClose,
}: {
  target: { categoryId?: ID; favorite?: boolean };
  sub: string;
  onClose: () => void;
}) {
  const st = useSt();
  const colors = useTheme();
  const params = {
    ...(target.categoryId && { categoryId: target.categoryId }),
    ...(target.favorite && { favorite: '1' }),
  };
  const go = (pathname: '/recording' | '/new-note') => {
    onClose();
    router.push({
      pathname,
      params: pathname === '/new-note' ? { mode: 'typed', ...params } : params,
    });
  };
  return (
    <Sheet title="Add a note" sub={sub} onClose={onClose}>
      <View style={st.buttons}>
        <Pressable
          onPress={() => go('/recording')}
          style={[st.addOption, { backgroundColor: colors.primary }]}
          accessibilityRole="button"
        >
          <Feather name="mic" size={26} color={colors.inverse} />
          <Text style={[st.addText, { color: colors.inverse }]}>Record</Text>
        </Pressable>
        <Pressable onPress={() => go('/new-note')} style={st.addOption} accessibilityRole="button">
          <Feather name="edit-3" size={26} color={colors.primary} />
          <Text style={st.addText}>Write</Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

const useSt = makeStyles((colors) => ({
  addOption: {
    flex: 1,
    height: 108,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  addText: { fontFamily: fonts.medium, fontSize: 15, color: colors.text },
  strip: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  stripRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    minHeight: 52,
  },
  stripDivider: {
    height: 1,
    backgroundColor: colors.border,
    marginHorizontal: 14,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.chip,
    borderRadius: 8,
    paddingHorizontal: 10,
    height: 32,
    flexShrink: 1,
  },
  chipText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.accent,
    flexShrink: 1,
  },
  chipTag: { fontFamily: fonts.regular, fontSize: 11, color: colors.secondary },
  link: { fontFamily: fonts.medium, fontSize: 12, color: colors.accent },
  ideaRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  ideaHint: { flex: 1, fontFamily: fonts.regular, fontSize: 12, lineHeight: lh(12), color: colors.secondary },
  ideaBtn: {
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    backgroundColor: colors.halo,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
    maxWidth: 190,
  },
  ideaBtnText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.primary },
  resuggest: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 0 },
  remText: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  remSub: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.secondary,
    marginTop: 1,
  },
  pills: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  timeBox: {
    minHeight: 52,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    justifyContent: 'center',
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  timeText: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  timeSub: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.secondary,
    marginTop: 2,
  },
  note: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: lh(12),
    color: colors.secondary,
  },
  buttons: { flexDirection: 'row', gap: 10 },
  idea: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 10,
    backgroundColor: colors.chip,
  },
  ideaSub: { fontFamily: fonts.regular, fontSize: 12, color: colors.secondary },
  ideaName: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    color: colors.text,
    marginTop: 2,
  },
  newRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
  },
  newText: { fontFamily: fonts.medium, fontSize: 14, color: colors.accent },
  addRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  input: {
    flex: 1,
    height: 44,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    paddingHorizontal: 12,
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.text,
  },
  error: { fontFamily: fonts.medium, fontSize: 12, color: colors.danger },
}));
