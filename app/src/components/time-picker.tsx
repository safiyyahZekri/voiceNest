// Manual "Pick a time": choose a day, then hour / minute / AM-PM.
// Built by hand (no extra package) so it works the same in Expo Go on Android, iOS and web.
import { Feather } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { fonts, makeStyles, useTheme } from '@/theme';

const DAY_MS = 24 * 60 * 60 * 1000;

function dayLabel(d: Date) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((new Date(d).setHours(0, 0, 0, 0) - today.getTime()) / DAY_MS);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

/** Default time for a new reminder: in about an hour, rounded up to 5 minutes. */
function defaultStart(): Date {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5, 0, 0);
  return d;
}

const isInPast = (d: Date) => d.getTime() < Date.now();

export function reminderLabel(d: Date) {
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${dayLabel(d)} · ${time}`;
}

function Stepper({ value, onUp, onDown, label }: { value: string; onUp: () => void; onDown: () => void; label: string }) {
  const st = useSt();
  const colors = useTheme();
  return (
    <View style={st.stepper}>
      <Pressable onPress={onUp} hitSlop={6} accessibilityLabel={`${label} up`} style={st.arrow}>
        <Feather name="chevron-up" size={22} color={colors.primary} />
      </Pressable>
      <Text style={st.value}>{value}</Text>
      <Pressable onPress={onDown} hitSlop={6} accessibilityLabel={`${label} down`} style={st.arrow}>
        <Feather name="chevron-down" size={22} color={colors.primary} />
      </Pressable>
    </View>
  );
}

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
  const [minute, setMinute] = useState(start.getMinutes() - (start.getMinutes() % 5));
  const [pm, setPm] = useState(start.getHours() >= 12);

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
        <Stepper
          label="Hour"
          value={String(hour12)}
          onUp={() => update(dayOffset, (hour12 % 12) + 1, minute, pm)}
          onDown={() => update(dayOffset, ((hour12 + 10) % 12) + 1, minute, pm)}
        />
        <Text style={st.colon}>:</Text>
        <Stepper
          label="Minute"
          value={String(minute).padStart(2, '0')}
          onUp={() => update(dayOffset, hour12, (minute + 5) % 60, pm)}
          onDown={() => update(dayOffset, hour12, (minute + 55) % 60, pm)}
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
      {isPast ? <Text style={st.warn}>That time has already passed. Pick a later time.</Text> : null}
    </View>
  );
}

const useSt = makeStyles((colors) => ({
  box: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 12, gap: 12 },
  day: { height: 32, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderColor: colors.border, justifyContent: 'center' },
  dayOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  dayText: { fontFamily: fonts.medium, fontSize: 12, color: colors.secondary },
  timeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  stepper: { alignItems: 'center', width: 56 },
  arrow: { padding: 4 },
  value: { fontFamily: fonts.medium, fontSize: 28, color: colors.text },
  colon: { fontFamily: fonts.medium, fontSize: 28, color: colors.text, marginBottom: 4 },
  ampm: { marginLeft: 16, gap: 6 },
  ampmBtn: { height: 32, width: 52, borderRadius: 16, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  warn: { fontFamily: fonts.regular, fontSize: 12, color: colors.accent, textAlign: 'center' },
}));
