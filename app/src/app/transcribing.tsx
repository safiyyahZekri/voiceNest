// Figma 02b · Transcribing  (waits 2 s to mimic the API call)
import { router, useLocalSearchParams } from 'expo-router';
import { updateNote, useStore } from '@/data/store';
import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { Page, TopBar } from '@/components/ui';
import { colors, fonts, lh } from '@/theme';

function Dot({ delay }: { delay: number }) {
  const v = useRef(new Animated.Value(0.35)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(v, { toValue: 1, duration: 350, useNativeDriver: true }),
        Animated.timing(v, { toValue: 0.35, duration: 350, useNativeDriver: true }),
        Animated.delay(400 - delay),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v, delay]);
  return <Animated.View style={[st.dot, { opacity: v }]} />;
}

export default function Transcribing() {
  const { append } = useLocalSearchParams<{ append?: string }>();
  const { notes } = useStore();
  useEffect(() => {
    // TODO: replace with the real /api/transcribe call
    const t = setTimeout(() => {
      const note = append ? notes.find((n) => n.id === append) : undefined;
      if (note) {
        updateNote(note.id, { body: `${note.body}\n\nAlso: bring the printed slides.` });
        router.back(); // back to the note editor
      } else {
        router.replace('/new-note');
      }
    }, 2000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Page header={<TopBar title="Transcribing" back="/" />}>
      <View style={st.center}>
        <Text style={st.title}>A little space to think.</Text>
        <View style={st.halo}>
          <View style={st.surface}>
            <Dot delay={0} />
            <Dot delay={130} />
            <Dot delay={260} />
          </View>
        </View>
        <Text style={st.state}>Turning your voice into text…</Text>
        <Text style={st.sub}>Just a moment</Text>
      </View>
    </Page>
  );
}

const st = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 60 },
  title: { fontFamily: fonts.medium, fontSize: 27, lineHeight: lh(27), color: colors.text, textAlign: 'center' },
  halo: { marginTop: 46, width: 228, height: 228, borderRadius: 114, backgroundColor: colors.halo, alignItems: 'center', justifyContent: 'center' },
  surface: { width: 184, height: 184, borderRadius: 92, backgroundColor: colors.chip, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14 },
  dot: { width: 14, height: 14, borderRadius: 7, backgroundColor: '#B7B49A' },
  state: { fontFamily: fonts.medium, fontSize: 18, color: colors.text, marginTop: 20 },
  sub: { fontFamily: fonts.medium, fontSize: 14, color: colors.secondary, marginTop: 4 },
});
