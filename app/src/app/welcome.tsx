// Figma 00 · Welcome and consent. Owner: Person C.
//
// Shown once, on first launch. Lists, in plain words, everything that leaves the phone and who gets it
// (voice → Cohere, note text + category names → Groq, note text + search words → Google), and that notes
// are stored only on the phone. The user must tick "I agree" before either button works; tapping a button
// without it shows a short hint instead of doing nothing. Then it either asks for the microphone ("Allow
// microphone and continue") or turns on typing-only mode. The choice is saved with finishOnboarding() so
// this screen never comes back.
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Checkbox, H1, PrimaryButton, nest, type IconName } from '@/components/ui';
import { finishOnboarding } from '@/lib/onboarding';
import { requestMicPermission } from '@/lib/use-voice-recorder';
import { colors, fonts, lh } from '@/theme';

const points: { icon: IconName; text: string }[] = [
  { icon: 'mic', text: 'Your voice is recorded only while the recording screen is open.' },
  { icon: 'activity', text: 'Your recording is sent to Cohere to be turned into text, then deleted.' },
  { icon: 'tag', text: 'Your note’s text and your category names are sent to Groq to suggest a category and a reminder.' },
  { icon: 'search', text: 'Your note’s text and your search words are sent to Google to find notes by meaning.' },
  { icon: 'smartphone', text: 'Your notes are stored only on your phone. Nothing is kept online.' },
];

export default function Welcome() {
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
          <Image source={nest} style={{ width: 64, height: 40 }} resizeMode="contain" />
          <Text style={st.brandText}>voiceNest</Text>
        </View>
        <View style={{ marginTop: 28, marginBottom: 8 }}>
          <H1>Your thoughts, safely</H1>
        </View>
        <Text style={st.intro}>What leaves your phone, and why:</Text>
        {points.map((p) => (
          <View key={p.icon} style={st.point}>
            <Feather name={p.icon} size={22} color={colors.primary} />
            <Text style={st.pointText}>{p.text}</Text>
          </View>
        ))}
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
        {nudge ? <Text style={st.nudge}>Tick “I agree” first to continue.</Text> : null}
      </ScrollView>
      <View style={[{ flexDirection: 'row' }, !agreed && { opacity: 0.45 }]}>
        <PrimaryButton label="Allow microphone and continue" onPress={() => finish(false)} />
      </View>
      <Pressable onPress={() => finish(true)} style={[{ paddingVertical: 20 }, !agreed && { opacity: 0.45 }]}>
        <Text style={st.link}>Use typing only</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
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
  pointText: { flex: 1, fontFamily: fonts.regular, fontSize: 14, lineHeight: lh(14), color: colors.text },
  nudge: { fontFamily: fonts.medium, fontSize: 13, color: colors.accent, marginTop: 6 },
  link: { textAlign: 'center', fontFamily: fonts.medium, fontSize: 14, color: colors.secondary },
});
