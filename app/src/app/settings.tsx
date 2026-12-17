// Figma 15 · Settings (opened from the nest menu on Home). Every row saves at once (lib/settings.ts).
// - Look: mode (System / Light / Dark) and theme (5 themes, each light + dark), applied immediately.
// - Reminders: sound (15d), snooze time (15b), add to calendar (15e; first time Android asks, then 15h).
//   Web app: none of the three works there (iPhone web notifications have no custom sound or buttons, and the
//   calendar has no web support), so the group is replaced by one line saying how reminders behave.
// - Prayer times: governorate (04e list) and what "after a prayer" means (15f).
// - Capture: typing only (hides the mic) and split recordings (15c).
// - Privacy: "What leaves your phone" shows the consent text again (/welcome?review=1).
// - Help: "Show the tours again" (15i) clears both tours' flags and goes Home, where the Home tour starts at once;
//   the Review and save tour shows with the next note. Also handy to reset a phone between test participants.
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { CalendarSheet, ChoiceSheet, GovernorateSheet, SplitSheet, splitLabel } from '@/components/settings-sheets';
import { H1, Page, SettingsGroup, SettingsRow, Sub, Toggle, TopBar } from '@/components/ui';
import { governorate, offsetLabel } from '@/lib/prayer-times';
import { updateSettings, useSettings } from '@/lib/settings';
import { THEME_NAMES, THEMES, fonts, makeStyles, useTheme, type Appearance } from '@/theme';

type SheetName = 'none' | 'sound' | 'snooze' | 'calendar' | 'governorate' | 'offset' | 'split';

const SNOOZE = [5, 10, 15, 30, 60];
const OFFSETS = [0, 10, 15, 30];
const minutes = (m: number) => (m === 60 ? '1 hour' : `${m} min`);

export default function SettingsScreen() {
  const st = useSt();
  const colors = useTheme();
  const s = useSettings();
  const [sheet, setSheet] = useState<SheetName>('none');
  const close = () => setSheet('none');

  return (
    <>
      <Page header={<TopBar title="Settings" />} scroll>
        <H1>Settings</H1>
        <Sub>Make voiceNest feel like yours.</Sub>

        <Text style={st.label}>MODE</Text>
        <View style={st.segment} accessibilityRole="radiogroup">
          {(['system', 'light', 'dark'] as Appearance[]).map((m) => {
            const on = s.appearance === m;
            return (
              <Pressable
                key={m}
                onPress={() => updateSettings({ appearance: m })}
                style={[st.segBtn, on && st.segOn]}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
              >
                <Text style={[st.segText, on && { color: colors.inverse }]}>{m === 'system' ? 'System' : m === 'light' ? 'Light' : 'Dark'}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={st.label}>THEME</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
          {THEME_NAMES.map((t) => {
            const p = THEMES[t.id][colors.dark ? 'dark' : 'light'];
            const on = s.theme === t.id;
            return (
              <Pressable
                key={t.id}
                onPress={() => updateSettings({ theme: t.id })}
                style={[st.themeCard, { backgroundColor: p.background, borderColor: on ? colors.primary : colors.border }, on && st.themeOn]}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`${t.name} theme`}
              >
                <View style={st.preview}>
                  <View style={[st.dot, { backgroundColor: p.primary }]}>
                    <Feather name="mic" size={14} color={p.inverse} />
                  </View>
                  <View style={[st.chipSwatch, { backgroundColor: p.chip }]}>
                    <View style={[st.chipDot, { backgroundColor: p.accent }]} />
                  </View>
                </View>
                <View style={[st.lineSwatch, { backgroundColor: p.text }]} />
                <View style={[st.lineSwatch, { backgroundColor: p.secondary, width: 44 }]} />
                <Text style={[st.themeName, { color: p.text }]} numberOfLines={1}>
                  {t.name}
                </Text>
                {on ? (
                  <View style={[st.check, { backgroundColor: colors.primary }]}>
                    <Feather name="check" size={12} color={colors.inverse} />
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>
        <Text style={st.caption}>Each theme has a light and a dark version.</Text>

        {Platform.OS === 'web' ? (
          <SettingsGroup label="REMINDERS">
            <Text style={[st.caption, { paddingHorizontal: 16, paddingVertical: 14 }]}>
              Reminders arrive as notifications with your phone’s usual sound. Tap one to open its note.
            </Text>
          </SettingsGroup>
        ) : (
          <SettingsGroup label="REMINDERS">
            <SettingsRow
              label="Reminder sound"
              value={s.reminderSound === 'chime' ? 'voiceNest chime' : 'Phone’s default'}
              onPress={() => setSheet('sound')}
            />
            <SettingsRow label="Snooze for" value={minutes(s.snoozeMinutes)} onPress={() => setSheet('snooze')} />
            <SettingsRow label="Add to calendar" value={s.calendar?.title ?? 'Off'} onPress={() => setSheet('calendar')} last />
          </SettingsGroup>
        )}

        <SettingsGroup label="PRAYER TIMES">
          <SettingsRow label="Your governorate" value={governorate(s.governorate)?.name ?? 'Not set'} onPress={() => setSheet('governorate')} />
          <SettingsRow label="“After a prayer” means" value={offsetLabel(s.prayerOffset)} onPress={() => setSheet('offset')} last />
        </SettingsGroup>

        <SettingsGroup label="CAPTURE">
          <SettingsRow
            label="Typing only"
            hint="Hide the mic. You can still write notes."
            right={<Toggle label="Typing only" value={s.typingOnly} onChange={(v) => updateSettings({ typingOnly: v })} />}
          />
          <SettingsRow label="Split recordings" value={splitLabel(s.splitKeyword, s.splitAI)} onPress={() => setSheet('split')} last />
        </SettingsGroup>

        <SettingsGroup label="PRIVACY">
          <SettingsRow label="What leaves your phone" onPress={() => router.push({ pathname: '/welcome', params: { review: '1' } })} last />
        </SettingsGroup>

        <SettingsGroup label="HELP">
          <SettingsRow
            label="Show the tours again"
            hint="On Home and when you save a note"
            onPress={() => {
              void updateSettings({ homeTourDone: false, editTourDone: false });
              router.dismissTo('/');
            }}
            last
          />
        </SettingsGroup>
      </Page>

      {sheet === 'sound' ? (
        <ChoiceSheet
          title="Reminder sound"
          options={[
            { id: 'chime', label: 'voiceNest chime' },
            { id: 'phone', label: 'Phone’s default sound' },
          ]}
          selected={s.reminderSound}
          onPick={(v) => updateSettings({ reminderSound: v })}
          note="Alarms always ring with your phone’s alarm sound. The voiceNest chime plays in the installed app (not in Expo Go)."
          onClose={close}
        />
      ) : null}
      {sheet === 'snooze' ? (
        <ChoiceSheet
          title="Snooze for"
          sub="When you tap “Remind me again” on a reminder."
          options={SNOOZE.map((m) => ({ id: m, label: minutes(m) }))}
          selected={s.snoozeMinutes}
          onPick={(v) => updateSettings({ snoozeMinutes: v })}
          onClose={close}
        />
      ) : null}
      {sheet === 'offset' ? (
        <ChoiceSheet
          title="“After a prayer” means"
          sub="Used when you say “after Maghrib” without a time."
          options={OFFSETS.map((m) => ({ id: m, label: offsetLabel(m) }))}
          selected={s.prayerOffset}
          onPick={(v) => updateSettings({ prayerOffset: v })}
          onClose={close}
        />
      ) : null}
      {sheet === 'calendar' ? <CalendarSheet onClose={close} firstTime={!s.calendar} /> : null}
      {sheet === 'governorate' ? <GovernorateSheet onClose={close} /> : null}
      {sheet === 'split' ? <SplitSheet onClose={close} /> : null}
    </>
  );
}

const useSt = makeStyles((colors) => ({
  label: { fontFamily: fonts.semibold, fontSize: 10, letterSpacing: 0.4, color: colors.secondary, marginTop: 20, marginBottom: 8 },
  caption: { fontFamily: fonts.regular, fontSize: 12, color: colors.secondary, marginTop: 8 },
  segment: { flexDirection: 'row', backgroundColor: colors.muted, borderRadius: 10, padding: 4, gap: 4 },
  segBtn: { flex: 1, height: 40, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: colors.primary },
  segText: { fontFamily: fonts.medium, fontSize: 13, color: colors.text },
  themeCard: { width: 116, borderRadius: 12, borderWidth: 1, padding: 12, gap: 6 },
  themeOn: { borderWidth: 2, padding: 11 },
  preview: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  dot: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  chipSwatch: { height: 18, width: 36, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  chipDot: { width: 8, height: 8, borderRadius: 4 },
  lineSwatch: { height: 5, width: 70, borderRadius: 3 },
  themeName: { fontFamily: fonts.medium, fontSize: 12, marginTop: 4 },
  check: { position: 'absolute', top: 8, right: 8, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
}));
