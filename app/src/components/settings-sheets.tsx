// Option sheets shared by Settings (Figma 15b–15h) and the note flow (04e governorate, first-time calendar
// and split questions). Each one saves straight to settings (lib/settings.ts) and then calls onClose.
// - GovernorateSheet (04e): searchable list of the 27 governorates, "Use <name>".
// - CalendarSheet (15e / 15h): asks Android for calendar access first, then lists writable calendars by account.
// - SplitSheet (15c) / SplitDialog (03e, first time): two independent checkboxes, keyword and AI.
// - ChoiceSheet: a generic radio list (snooze time, reminder sound, "after a prayer" minutes).
import { Feather } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, Text, TextInput, View } from 'react-native';
import { getWritableCalendars, requestCalendarAccess, type WritableCalendar } from '@/lib/calendar';
import { GOVERNORATES } from '@/lib/prayer-times';
import { updateSettings, useSettings } from '@/lib/settings';
import { fonts, lh, makeStyles, useTheme } from '@/theme';
import { Checkbox, Dialog, OutlineButton, PrimaryButton, RadioList, Sheet } from './ui';

export function ChoiceSheet<T extends string | number>({
  title,
  sub,
  options,
  selected,
  onPick,
  onClose,
  note,
}: {
  title: string;
  sub?: string;
  options: { id: T; label: string; hint?: string }[];
  selected: T;
  onPick: (id: T) => void;
  onClose: () => void;
  note?: string;
}) {
  const st = useSt();
  return (
    <Sheet title={title} sub={sub} onClose={onClose}>
      <RadioList
        options={options}
        selected={selected}
        onSelect={(id) => {
          onPick(id);
          onClose();
        }}
      />
      {note ? <Text style={st.note}>{note}</Text> : null}
    </Sheet>
  );
}

/** Figma 04e: "Where are you?" The first time a note says "after Maghrib", and from Settings. */
export function GovernorateSheet({ onClose, onChosen }: { onClose: () => void; onChosen?: (id: string) => void }) {
  const st = useSt();
  const colors = useTheme();
  const { governorate } = useSettings();
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState(governorate ?? 'alexandria');
  const list = GOVERNORATES.filter((g) => g.name.toLowerCase().includes(q.trim().toLowerCase()));
  const name = GOVERNORATES.find((g) => g.id === picked)?.name ?? '';
  return (
    <Sheet
      title="Where are you?"
      sub="We need your governorate to work out prayer times. We ask once; you can change it in Settings."
      onClose={onClose}
    >
      <View style={st.search}>
        <Feather name="search" size={18} color={colors.secondary} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Search governorates"
          placeholderTextColor={colors.secondary}
          style={st.searchInput}
        />
      </View>
      <ScrollView style={{ maxHeight: 280 }} keyboardShouldPersistTaps="handled">
        <RadioList options={list.map((g) => ({ id: g.id, label: g.name }))} selected={picked} onSelect={setPicked} />
      </ScrollView>
      <View style={{ flexDirection: 'row' }}>
        <PrimaryButton
          label={`Use ${name}`}
          onPress={async () => {
            await updateSettings({ governorate: picked });
            onChosen?.(picked);
            onClose();
          }}
        />
      </View>
    </Sheet>
  );
}

/**
 * Figma 15e / 15g / 15h. Opens on "Add to calendar": Android asks for calendar access (15g, its own dialog),
 * then the user picks a calendar (15h). "Off" turns it off again.
 */
export function CalendarSheet({ onClose, firstTime }: { onClose: () => void; firstTime?: boolean }) {
  const st = useSt();
  const colors = useTheme();
  const { calendar } = useSettings();
  const [state, setState] = useState<'asking' | 'denied' | 'ready'>('asking');
  const [calendars, setCalendars] = useState<WritableCalendar[]>([]);
  const [picked, setPicked] = useState<string>(calendar?.id ?? 'off');

  useEffect(() => {
    let alive = true;
    (async () => {
      const ok = await requestCalendarAccess();
      if (!alive) return;
      if (!ok) return setState('denied');
      const list = await getWritableCalendars();
      if (!alive) return;
      setCalendars(list);
      if (!calendar && list[0]) setPicked(list[0].id);
      setState('ready');
    })();
    return () => {
      alive = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const label = (c: WritableCalendar) => `${c.account} · ${c.title}`;
  const save = async () => {
    const c = calendars.find((x) => x.id === picked);
    await updateSettings({ calendar: c ? { id: c.id, title: label(c) } : null });
    onClose();
  };

  if (state === 'asking') {
    return (
      <Sheet title="Add to calendar" onClose={onClose}>
        <ActivityIndicator color={colors.primary} />
      </Sheet>
    );
  }
  if (state === 'denied') {
    return (
      <Sheet title="Calendar access is off" sub="VoiceNest needs calendar access to add your reminders to it. You can turn it on in your phone’s settings." onClose={onClose}>
        <View style={{ flexDirection: 'row' }}>
          <PrimaryButton label="Open Settings" onPress={() => Linking.openSettings()} />
        </View>
        <OutlineButton label="Not now" onPress={onClose} />
      </Sheet>
    );
  }
  const chosen = calendars.find((c) => c.id === picked);
  return (
    <Sheet
      title={firstTime ? 'Add reminders to which calendar?' : 'Add to calendar'}
      sub="Each reminder also shows in this calendar, with no extra alert."
      onClose={onClose}
    >
      <ScrollView style={{ maxHeight: 320 }}>
        <RadioList
          options={[
            ...(firstTime ? [] : [{ id: 'off', label: 'Off' }]),
            ...calendars.map((c) => ({ id: c.id, label: c.title, hint: c.account })),
          ]}
          selected={picked}
          onSelect={setPicked}
        />
        {calendars.length === 0 ? <Text style={st.note}>No calendars on this phone can take new events.</Text> : null}
      </ScrollView>
      <Text style={st.note}>You can change this in Settings.</Text>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {firstTime ? (
          <View style={{ flex: 1 }}>
            <OutlineButton label="Not now" onPress={onClose} />
          </View>
        ) : null}
        <PrimaryButton label={firstTime && chosen ? `Use ${chosen.title}` : 'Done'} onPress={save} />
      </View>
    </Sheet>
  );
}

function SplitOptions({ keyword, ai, setKeyword, setAi }: { keyword: boolean; ai: boolean; setKeyword: (v: boolean) => void; setAi: (v: boolean) => void }) {
  const st = useSt();
  return (
    <View style={{ gap: 14 }}>
      <View>
        <Checkbox checked={keyword} label="When I say a keyword" onToggle={() => setKeyword(!keyword)} />
        <Text style={st.optionHint}>Say “نوت جديدة” or “new note” between notes. We always split there.</Text>
      </View>
      <View>
        <Checkbox checked={ai} label="Let the AI suggest" onToggle={() => setAi(!ai)} />
        <Text style={st.optionHint}>If you didn’t say the keyword but we hear very different topics, we’ll offer to split.</Text>
      </View>
      <Text style={st.note}>Untick both and recordings are never split.</Text>
    </View>
  );
}

/** Figma 15c: Settings › Split recordings. */
export function SplitSheet({ onClose }: { onClose: () => void }) {
  const s = useSettings();
  const [keyword, setKeyword] = useState(s.splitKeyword);
  const [ai, setAi] = useState(s.splitAI);
  return (
    <Sheet title="Split recordings" sub="Pick one, both, or neither." onClose={onClose}>
      <SplitOptions keyword={keyword} ai={ai} setKeyword={setKeyword} setAi={setAi} />
      <View style={{ flexDirection: 'row' }}>
        <PrimaryButton
          label="Done"
          onPress={async () => {
            await updateSettings({ splitKeyword: keyword, splitAI: ai, splitAsked: true });
            onClose();
          }}
        />
      </View>
    </Sheet>
  );
}

/** Figma 03e: asked once, the first time a recording could be split. Both start ticked. */
export function SplitDialog({ onDone }: { onDone: (choice: { keyword: boolean; ai: boolean }) => void }) {
  const st = useSt();
  const [keyword, setKeyword] = useState(true);
  const [ai, setAi] = useState(true);
  return (
    <Dialog title="How should we split recordings?" sub="Sometimes one recording holds a few different things. Pick one, both, or neither.">
      <SplitOptions keyword={keyword} ai={ai} setKeyword={setKeyword} setAi={setAi} />
      <Text style={st.note}>Change this anytime in Settings › Split recordings.</Text>
      <View style={{ flexDirection: 'row' }}>
        <PrimaryButton
          label="Done"
          onPress={async () => {
            await updateSettings({ splitKeyword: keyword, splitAI: ai, splitAsked: true });
            onDone({ keyword, ai });
          }}
        />
      </View>
    </Dialog>
  );
}

export const splitLabel = (keyword: boolean, ai: boolean) =>
  keyword && ai ? 'Keyword + AI' : keyword ? 'Keyword only' : ai ? 'AI only' : 'Never';

const useSt = makeStyles((colors) => ({
  note: { fontFamily: fonts.regular, fontSize: 12, lineHeight: lh(12), color: colors.secondary },
  optionHint: { fontFamily: fonts.regular, fontSize: 12, lineHeight: lh(12), color: colors.secondary, marginLeft: 34 },
  search: {
    height: 44,
    borderRadius: 10,
    backgroundColor: colors.muted,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8,
  },
  searchInput: { flex: 1, fontFamily: fonts.regular, fontSize: 14, color: colors.text, paddingVertical: 0 },
}));
