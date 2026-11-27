// Figma 04 · Categorize and save  /  04b · reminder enabled
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { TimePicker, reminderLabel } from '@/components/time-picker';
import { CategoryChoice, Checkbox, H1, Label, Page, Pill, PrimaryButton, Sub, TopBar } from '@/components/ui';
import { categories, saveDraft, suggestCategory, useStore } from '@/data/store';
import { colors, fonts } from '@/theme';

const TIMES = [
  { key: 'tonight', chip: 'Tonight', label: 'Tonight · 8:00 PM' },
  { key: 'morning', chip: 'Tomorrow morning', label: 'Tomorrow · 9:00 AM' },
  { key: 'week', chip: 'Next week', label: 'Next Monday · 9:00 AM' },
  { key: 'pick', chip: 'Pick a time', label: '' },
];

export default function Organize() {
  const { draft } = useStore();
  const suggested = useMemo(() => suggestCategory(`${draft.title} ${draft.body}`), [draft]);
  // Show the suggestion first, then two others (same as Figma).
  const options = useMemo(
    () => [categories.find((c) => c.id === suggested)!, ...categories.filter((c) => c.id !== suggested).slice(0, 2)],
    [suggested],
  );
  const [selected, setSelected] = useState(suggested);
  const [remind, setRemind] = useState(false);
  // Fake detection: "tomorrow" in the note → Tomorrow morning
  const detected = /tomorrow|بكر/i.test(draft.body);
  const [time, setTime] = useState(detected ? 'morning' : 'tonight');
  const [picked, setPicked] = useState<Date | undefined>();
  const current = TIMES.find((t) => t.key === time)!;
  const label = time === 'pick' ? (picked ? reminderLabel(picked) : 'Choose a day and time below') : current.label;

  const save = () => {
    // TODO: schedule with expo-notifications when remind is on
    saveDraft(selected, remind && (time !== 'pick' || picked) ? label : undefined);
    router.dismissAll();
    router.push({ pathname: '/category/[id]', params: { id: selected } });
  };

  return (
    <Page
      header={<TopBar title="Organize note" />}
      scroll
      actions={
        <View style={{ flexDirection: 'row' }}>
          <PrimaryButton label="Save" onPress={save} />
        </View>
      }
    >
      <H1>Give it a place.</H1>
      <Sub>Choose a category for your note.</Sub>
      <Label>CATEGORIES</Label>
      <CategoryChoice options={options} selected={selected} suggested={suggested} onSelect={setSelected} />
      <Text style={st.more} onPress={() => router.push('/categories')}>
        See all categories
      </Text>

      <View style={{ marginTop: 10 }}>
        <Checkbox checked={remind} label="Do you want a reminder" onToggle={() => setRemind((r) => !r)} />
      </View>

      {remind ? (
        <View style={{ marginTop: 12 }}>
          <View style={st.pills}>
            {TIMES.map((t) => (
              <Pill key={t.key} text={t.chip} selected={time === t.key} onPress={() => setTime(t.key)} />
            ))}
          </View>
          <View style={st.timeBox}>
            <Text style={st.timeText}>{label}</Text>
          </View>
          {time === 'pick' ? (
            <TimePicker initial={picked} onChange={setPicked} />
          ) : (
            <>
              {detected ? <Sub size={11}>Detected from your note: ‘tomorrow at 9 am’</Sub> : null}
              <Sub size={12}>Choose an option, or pick your own time.</Sub>
            </>
          )}
        </View>
      ) : null}
    </Page>
  );
}

const st = StyleSheet.create({
  more: { fontFamily: fonts.medium, fontSize: 12, color: colors.accent, marginTop: 8, alignSelf: 'flex-end' },
  pills: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  timeBox: {
    height: 52,
    marginTop: 16,
    marginBottom: 10,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    justifyContent: 'center',
    paddingHorizontal: 13,
  },
  timeText: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },
});
