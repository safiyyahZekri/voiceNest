// Figma 00 · Welcome and consent. Owner: Person C.
//
// Shown once, on first launch. Explains what happens to the user's voice, then either asks for the
// microphone ("Allow microphone and continue") or turns on typing-only mode. The choice is saved with
// finishOnboarding() so this screen never comes back.
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { H1, PrimaryButton, nest, type IconName } from '@/components/ui';
import { finishOnboarding } from '@/lib/onboarding';
import { requestMicPermission } from '@/lib/use-voice-recorder';
import { colors, fonts, lh } from '@/theme';

const points: { icon: IconName; text: string }[] = [
  { icon: 'mic', text: 'Your voice is recorded only while you hold or tap the mic.' },
  { icon: 'activity', text: 'Audio is sent to be turned into text, then deleted.' },
  { icon: 'smartphone', text: 'Notes stay on your phone.' },
];

export default function Welcome() {
  const finish = async (typingOnly: boolean) => {
    // If they say no here, recording.tsx sends them to /mic-error next time they tap the mic.
    if (!typingOnly) await requestMicPermission();
    await finishOnboarding(typingOnly);
    router.replace('/');
  };

  return (
    <SafeAreaView style={st.page}>
      <View style={st.brand}>
        <Image source={nest} style={{ width: 64, height: 40 }} resizeMode="contain" />
        <Text style={st.brandText}>voiceNest</Text>
      </View>
      <View style={{ marginTop: 40, marginBottom: 46 }}>
        <H1>Your thoughts, safely</H1>
      </View>
      {points.map((p) => (
        <View key={p.icon} style={st.point}>
          <Feather name={p.icon} size={24} color={colors.primary} />
          <Text style={st.pointText}>{p.text}</Text>
        </View>
      ))}
      <View style={{ flex: 1 }} />
      <View style={{ flexDirection: 'row' }}>
        <PrimaryButton label="Allow microphone and continue" onPress={() => finish(false)} />
      </View>
      <Pressable onPress={() => finish(true)} style={{ paddingVertical: 20 }}>
        <Text style={st.link}>Use typing only</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background, paddingHorizontal: 24, paddingTop: 40 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  brandText: { fontFamily: fonts.semibold, fontSize: 21, color: colors.secondary },
  point: {
    height: 84,
    flexDirection: 'row',
    gap: 20,
    paddingHorizontal: 17,
    paddingTop: 20,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    marginBottom: 16,
  },
  pointText: { flex: 1, fontFamily: fonts.regular, fontSize: 14, lineHeight: lh(14), color: colors.text, marginTop: -3 },
  link: { textAlign: 'center', fontFamily: fonts.medium, fontSize: 14, color: colors.secondary },
});
