// Manual "Pick a time" (canvas 03c12 / 03c13): day chips, then an hour wheel and a minute wheel, then AM / PM.
// - The wheels scroll and snap; the value in the shaded middle band is the chosen one. Minutes go 00–59 one by
//   one. Both wheels loop (59 → 00, 12 → 1): the values are repeated LOOPS times and the wheel quietly jumps
//   back to the middle copy whenever it stops near either end.
// - Tapping the number in the band turns it into a field with the number keyboard; Done or tapping elsewhere
//   sets it (kept in range: hour 1–12, minute 0–59; empty = unchanged) and the wheel moves there. Tapping a
//   number above or below the band scrolls to it.
// Built by hand (no extra package) so it works the same in Expo Go on Android, iOS and web.
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, Text, TextInput, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { fonts, makeStyles, useTheme } from '@/theme';

const DAY_MS = 24 * 60 * 60 * 1000;
const ROW = 40; // one wheel row
const VISIBLE = 5; // rows shown; the middle one is chosen
const LOOPS = 5; // copies of the values, so the wheel can spin either way

function dayLabel(d: Date) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((new Date(d).setHours(0, 0, 0, 0) - today.getTime()) / DAY_MS);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

/**
 * Default time for a new reminder: in about an hour, rounded up to 5 minutes. The picker shows it without
 * calling onChange, so a screen that opens the picker with no `initial` must start from this same time.
 */
export function defaultStart(): Date {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5, 0, 0);
  return d;
}

const isInPast = (d: Date) => d.getTime() < Date.now();

export function reminderLabel(d: Date) {
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${dayLabel(d)} · ${time}`;
}

const HOURS = Array.from({ length: 12 }, (_, i) => String(i + 1));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

/**
 * One looping wheel. `index` is the chosen value (0-based in `values`); `parse` turns typed text into an index
 * (or null to keep the old one).
 */
function Wheel({
  values,
  index,
  onChange,
  label,
  parse,
  onEditing,
}: {
  values: string[];
  index: number;
  onChange: (i: number) => void;
  label: string;
  parse: (text: string) => number | null;
  onEditing: (on: boolean) => void;
}) {
  const st = useSt();
  const colors = useTheme();
  const n = values.length;
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const centre = useRef(n * 2 + index); // the row (across all copies) that sits in the band
  const moving = useRef(false);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');

  const jumpTo = (row: number, animated: boolean) => {
    centre.current = row;
    scroll.current?.scrollTo({ y: row * ROW, animated });
  };

  // A new index from outside (typing, or the first layout): move there in the middle copy.
  useEffect(() => {
    if (centre.current % n !== index) jumpTo(n * 2 + index, false);
  }, [index, n]);

  const settle = (y: number) => {
    const row = Math.round(y / ROW);
    const v = ((row % n) + n) % n;
    centre.current = row;
    if (row < n || row >= n * (LOOPS - 1)) jumpTo(n * 2 + v, false); // near an end: back to the middle copy
    if (v !== index) onChange(v);
  };
  const onEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => settle(e.nativeEvent.contentOffset.y);
  // A drag that stops without a fling sends no momentum events: settle a moment after letting go.
  const onDragEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => {
      if (!moving.current) settle(y);
    }, 120);
  };

  const startEditing = () => {
    setText(values[index]);
    setEditing(true);
    onEditing(true);
  };
  const finishEditing = () => {
    if (!editing) return;
    setEditing(false);
    onEditing(false);
    const i = parse(text);
    if (i !== null && i !== index) {
      onChange(i);
      jumpTo(n * 2 + i, false);
    }
  };

  const rows = Array.from({ length: n * LOOPS }, (_, r) => r);
  return (
    <View style={st.wheel}>
      <View pointerEvents="none" style={st.band} />
      <ScrollView
        ref={scroll}
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        snapToInterval={ROW}
        decelerationRate="fast"
        contentContainerStyle={{ paddingVertical: ROW * 2 }}
        contentOffset={{ x: 0, y: (n * 2 + index) * ROW }}
        onLayout={() => jumpTo(centre.current, false)}
        onMomentumScrollBegin={() => (moving.current = true)}
        onMomentumScrollEnd={(e) => {
          moving.current = false;
          onEnd(e);
        }}
        onScrollEndDrag={onDragEnd}
        accessibilityLabel={`${label}: ${values[index]}`}
      >
        {rows.map((r) => {
          const v = r % n;
          return (
            <Pressable
              key={r}
              style={st.row}
              onPress={() => {
                if (r === centre.current) startEditing();
                else {
                  jumpTo(r, true);
                  onChange(v);
                }
              }}
              accessibilityLabel={`${label} ${values[v]}`}
            >
              <Text style={[st.rowText, v === index && st.rowTextOn]}>{values[v]}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {editing ? (
        <TextInput
          value={text}
          onChangeText={(t) => setText(t.replace(/\D/g, ''))}
          onSubmitEditing={finishEditing}
          onBlur={finishEditing}
          keyboardType="number-pad"
          maxLength={2}
          autoFocus
          selectTextOnFocus
          accessibilityLabel={label}
          style={[st.input, { borderColor: colors.primary }]}
        />
      ) : null}
    </View>
  );
}

const clampInt = (text: string, min: number, max: number): number | null => {
  const v = parseInt(text, 10);
  return Number.isNaN(v) ? null : Math.min(max, Math.max(min, v));
};

export function TimePicker({ initial, onChange }: { initial?: Date; onChange: (d: Date) => void }) {
  const st = useSt();
  const colors = useTheme();
  const [start] = useState(() => initial ?? defaultStart()); // computed once, not on every render

  const [dayOffset, setDayOffset] = useState(() => {
    const t = new Date();
    t.setHours(0, 0, 0, 0);
    return Math.max(0, Math.round((new Date(start).setHours(0, 0, 0, 0) - t.getTime()) / DAY_MS));
  });
  const [hour12, setHour12] = useState(((start.getHours() + 11) % 12) + 1);
  const [minute, setMinute] = useState(start.getMinutes());
  const [pm, setPm] = useState(start.getHours() >= 12);
  const [typing, setTyping] = useState<'hour' | 'minute' | null>(null);

  const build = (o = dayOffset, h = hour12, m = minute, p = pm) => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + o);
    d.setHours((h % 12) + (p ? 12 : 0), m, 0, 0);
    return d;
  };
  const update = (o: number, h: number, m: number, p: boolean) => {
    setDayOffset(o);
    setHour12(h);
    setMinute(m);
    setPm(p);
    onChange(build(o, h, m, p));
  };

  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i);
    return { i, label: dayLabel(d) };
  });
  const isPast = isInPast(build());

  return (
    <View style={st.box}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {days.map((d) => (
          <Pressable
            key={d.i}
            onPress={() => update(d.i, hour12, minute, pm)}
            style={[st.day, dayOffset === d.i && st.dayOn]}
          >
            <Text style={[st.dayText, dayOffset === d.i && { color: colors.inverse }]}>{d.label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <View style={st.timeRow}>
        <Wheel
          label="Hour"
          values={HOURS}
          index={hour12 - 1}
          onChange={(i) => update(dayOffset, i + 1, minute, pm)}
          parse={(t) => {
            const h = clampInt(t, 1, 12);
            return h === null ? null : h - 1;
          }}
          onEditing={(on) => setTyping(on ? 'hour' : null)}
        />
        <Text style={st.colon}>:</Text>
        <Wheel
          label="Minute"
          values={MINUTES}
          index={minute}
          onChange={(i) => update(dayOffset, hour12, i, pm)}
          parse={(t) => clampInt(t, 0, 59)}
          onEditing={(on) => setTyping(on ? 'minute' : null)}
        />
        <View style={st.ampm}>
          {(['AM', 'PM'] as const).map((x) => {
            const on = (x === 'PM') === pm;
            return (
              <Pressable key={x} onPress={() => update(dayOffset, hour12, minute, x === 'PM')} style={[st.ampmBtn, on && st.dayOn]}>
                <Text style={[st.dayText, on && { color: colors.inverse }]}>{x}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <Text style={st.hint}>
        {typing === 'hour'
          ? 'Type the hour (1–12), then press Done on the keyboard.'
          : typing === 'minute'
            ? 'Type the minute (00–59), then press Done on the keyboard.'
            : 'Scroll, or tap the number in the band to type it.'}
      </Text>
      {isPast ? <Text style={st.warn}>That time has already passed. Pick a later time.</Text> : null}
    </View>
  );
}

const useSt = makeStyles((colors) => ({
  box: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 12, gap: 10 },
  day: { height: 32, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderColor: colors.border, justifyContent: 'center' },
  dayOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  dayText: { fontFamily: fonts.medium, fontSize: 12, color: colors.secondary },
  timeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  wheel: { width: 72, height: ROW * VISIBLE },
  band: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: ROW * 2,
    height: ROW,
    borderRadius: 8,
    backgroundColor: colors.halo,
  },
  row: { height: ROW, alignItems: 'center', justifyContent: 'center' },
  rowText: { fontFamily: fonts.medium, fontSize: 20, color: colors.secondary, fontVariant: ['tabular-nums'] },
  rowTextOn: { fontFamily: fonts.semibold, fontSize: 24, color: colors.text },
  input: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: ROW * 2 - 3,
    height: ROW + 6,
    borderWidth: 2,
    borderRadius: 8,
    backgroundColor: colors.card,
    textAlign: 'center',
    fontFamily: fonts.semibold,
    fontSize: 24,
    color: colors.text,
    padding: 0,
  },
  colon: { fontFamily: fonts.medium, fontSize: 26, color: colors.text, marginBottom: 4 },
  ampm: { marginLeft: 14, gap: 6 },
  ampmBtn: { height: 32, width: 52, borderRadius: 16, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  hint: { fontFamily: fonts.regular, fontSize: 12, color: colors.secondary, textAlign: 'center' },
  warn: { fontFamily: fonts.regular, fontSize: 12, color: colors.accent, textAlign: 'center' },
}));
