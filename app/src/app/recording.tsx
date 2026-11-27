// Figma 02 · Recording  (no real audio yet: the timer and bars are simulated)
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { Page, PrimaryButton, TopBar } from '@/components/ui';
import { SAMPLE_TRANSCRIPT, setDraft } from '@/data/store';
import { colors, fonts, lh } from '@/theme';

const BAR_HEIGHTS = [18, 34, 54, 74, 48, 28, 42, 20];

function Bar({ h, i }: { h: number; i: number }) {
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 0.45, duration: 380 + i * 40, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(v, { toValue: 1, duration: 380 + i * 40, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v, i]);
  return <Animated.View style={[st.bar, { height: h, transform: [{ scaleY: v }] }]} />;
}

export default function Recording() {
  const { append } = useLocalSearchParams<{ append?: string }>(); // set when adding audio to a saved note (Figma 10)
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSecs((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const mmss = `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;

  const finish = () => {
    // TODO: stop expo-audio recording, send file to /api/transcribe
    if (append) return router.replace(`/transcribing?append=${append}`);
    setDraft({ title: 'Lecture review', body: SAMPLE_TRANSCRIPT, fromVoice: true });
    router.replace('/transcribing');
  };

  return (
    <Page
      header={<TopBar title={append ? 'Add to note' : 'Recording'} />}
      actions={
        <>
          <View style={{ flexDirection: 'row' }}>
            <PrimaryButton label="Finish recording" onPress={finish} />
          </View>
          <View style={st.links}>
            <Pressable onPress={() => router.replace('/mic-error')} hitSlop={8}>
              <Text style={st.link}>Mic not working?</Text>
            </Pressable>
            <Pressable onPress={() => router.replace('/saved-offline')} hitSlop={8}>
              <Text style={st.link}>Save offline</Text>
            </Pressable>
          </View>
        </>
      }
    >
      <View style={st.center}>
        <Text style={st.title}>A little space to think.</Text>
        <Pressable onPress={finish} style={st.halo} accessibilityLabel="Finish recording">
          <View style={st.ring}>
            <View style={st.button}>
              {BAR_HEIGHTS.map((h, i) => (
                <Bar key={i} h={h} i={i} />
              ))}
            </View>
          </View>
        </Pressable>
        <Text style={st.state}>Recording..</Text>
        <Text style={st.time}>{mmss}</Text>
      </View>
    </Page>
  );
}

const st = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: fonts.medium, fontSize: 27, lineHeight: lh(27), color: colors.text, textAlign: 'center' },
  halo: {
    marginTop: 46,
    width: 228,
    height: 228,
    borderRadius: 114,
    borderWidth: 1,
    borderColor: colors.halo,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: { width: 208, height: 208, borderRadius: 104, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  button: {
    width: 184,
    height: 184,
    borderRadius: 92,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  bar: { width: 4, borderRadius: 2, backgroundColor: colors.card },
  state: { fontFamily: fonts.medium, fontSize: 19, color: colors.text, marginTop: 20 },
  time: { fontFamily: fonts.medium, fontSize: 14, color: colors.secondary, marginTop: 4 },
  links: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  link: { fontFamily: fonts.regular, fontSize: 12, color: colors.secondary },
});
