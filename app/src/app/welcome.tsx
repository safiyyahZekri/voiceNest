// Figma 00b · Welcome and consent (round 3).
//
// Shown once, on first launch. Lists, in plain words, everything that leaves the phone and who gets it
// (voice → Cohere, note text + category names → Groq, note text + search words → Google, and two optional
// ones: governorate → AlAdhan for prayer times, reminders → the user's own calendar), and that notes
// are stored only on the phone. The user must tick "I agree" before either button works; tapping a button
// without it shows a short hint instead of doing nothing. Then it either asks for the microphone ("Allow
// microphone and continue") or turns on typing-only mode. The choice is saved with finishOnboarding() so
// this screen never comes back.
// ?review=1 (Settings › What leaves your phone): the same list, read-only, with a Done button.
// Web app (iPhone home screen): no calendar there, and reminders DO wait online (Upstash, then Apple's push
// service; see lib/reminders-service), so the calendar line becomes a reminders line and the last line says so.
import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Checkbox, H1, NestLogo, PrimaryButton, type IconName } from '@/components/ui';
import { finishOnboarding } from '@/lib/onboarding';
import { requestMicPermission } from '@/lib/use-voice-recorder';
import { fonts, lh, makeStyles, useTheme } from '@/theme';

const points: { icon: IconName; text: string; optional?: string }[] = [
  { icon: 'mic', text: 'Your voice is recorded only while the recording screen is open.' },
  { icon: 'activity', text: 'Your recording is sent to Cohere to be turned into text, then deleted.' },
  { icon: 'tag', text: 'Your note’s text and your category names are sent to Groq to suggest a category and a reminder.' },
  { icon: 'search', text: 'Your note’s text and your search words are sent to Google to find notes by meaning.' },
  {
    icon: 'map-pin',
    text: 'Your governorate (not your exact location) is sent to AlAdhan to get prayer times.',
    optional: 'Only if you use prayer-time reminders',
  },
  ...(Platform.OS === 'web'
    ? [
        {
          icon: 'bell' as const,
          text: 'A reminder’s title, the start of its note and its time wait with Upstash until it’s due, then go through Apple to show the notification. They’re deleted within 3 days after.',
          optional: 'Only if you set reminders',
        },
        { icon: 'smartphone' as const, text: 'Your notes are stored only on your phone. Only the reminders you set wait online until they’re sent.' },
      ]
    : [
        {
          icon: 'calendar' as const,
          text: 'Reminders you choose are added to your own calendar, like Google Calendar.',
          optional: 'Only if you turn it on in Settings',
        },
        { icon: 'smartphone' as const, text: 'Your notes are stored only on your phone. Nothing else is kept online.' },
      ]),
];

export default function Welcome() {
  const { review } = useLocalSearchParams<{ review?: string }>();
  const st = useSt();
  const colors = useTheme();
  const [agreed, setAgreed] = useState(false);
  const [nudge, setNudge] = useState(false);

  const finish = async (typingOnly: boolean) => {
    if (!agreed) return setNudge(true);
    // If they say no here, recording.tsx sends them to /mic-error next time they tap the mic.
    if (!typingOnly) await requestMicPermission();
    await finishOnboarding(typingOnly);
    router.replace('/');
  };

  return (
    <SafeAreaView style={st.page}>
      <ScrollView contentContainerStyle={{ paddingBottom: 16 }}>
        <View style={st.brand}>
          <NestLogo width={64} />
          <Text style={st.brandText}>voiceNest</Text>
        </View>
        <View style={{ marginTop: 28, marginBottom: 8 }}>
          <H1>Your thoughts, safely</H1>
        </View>
        <Text style={st.intro}>What leaves your phone, and why:</Text>
        {points.map((p) => (
          <View key={p.icon} style={st.point}>
            <Feather name={p.icon} size={22} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={st.pointText}>{p.text}</Text>
              {p.optional ? (
                <View style={st.optional}>
                  <Text style={st.optionalTag}>Optional</Text>
                  <Text style={st.optionalText}>{p.optional}</Text>
                </View>
              ) : null}
            </View>
          </View>
        ))}
        {review ? null : (
          <View style={{ marginTop: 8 }}>
            <Checkbox
              checked={agreed}
              label="I agree"
              onToggle={() => {
                setAgreed(!agreed);
                setNudge(false);
              }}
            />
          </View>
        )}
        {nudge ? <Text style={st.nudge}>Tick “I agree” first to continue.</Text> : null}
      </ScrollView>
      {review ? (
        <View style={{ flexDirection: 'row', marginBottom: 24 }}>
          <PrimaryButton label="Done" onPress={() => router.back()} />
        </View>
      ) : (
        <>
          <View style={[{ flexDirection: 'row' }, !agreed && { opacity: 0.45 }]}>
            <PrimaryButton label="Allow microphone and continue" onPress={() => finish(false)} />
          </View>
          <Pressable onPress={() => finish(true)} style={[{ paddingVertical: 20 }, !agreed && { opacity: 0.45 }]}>
            <Text style={st.link}>Use typing only</Text>
          </Pressable>
        </>
      )}
    </SafeAreaView>
  );
}

const useSt = makeStyles((colors) => ({
  page: { flex: 1, backgroundColor: colors.background, paddingHorizontal: 24, paddingTop: 32 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  brandText: { fontFamily: fonts.semibold, fontSize: 21, color: colors.secondary },
  intro: { fontFamily: fonts.regular, fontSize: 14, lineHeight: lh(14), color: colors.secondary, marginBottom: 14 },
  point: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    marginBottom: 10,
  },
  optional: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6, flexWrap: 'wrap' },
  optionalTag: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.accent,
    backgroundColor: colors.chip,
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  optionalText: { fontFamily: fonts.regular, fontSize: 11, color: colors.secondary },
  pointText: { fontFamily: fonts.regular, fontSize: 14, lineHeight: lh(14), color: colors.text },
  nudge: { fontFamily: fonts.medium, fontSize: 13, color: colors.accent, marginTop: 6 },
  link: { textAlign: 'center', fontFamily: fonts.medium, fontSize: 14, color: colors.secondary },
}));
