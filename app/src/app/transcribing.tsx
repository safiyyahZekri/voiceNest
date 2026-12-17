// Figma 02b · Transcribing  (?noteId=<id>; the note is already saved as 'pending'). Owner: Person C.
//
// Calls transcribe(noteId) while showing the animated dots.
// - Success → /new-note?noteId= to review the text. If the user said the split keyword ("new note" /
//   "نوت جديدة") and Settings › Split recordings allows it → /split?noteId= (the first time, 03e asks first).
// - No internet / timeout → /saved-offline (the offline queue finishes it later; nothing is lost).
// - Any other error → "Try again" or "Type it instead" (which discards the recording).
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Animated, Text, View } from 'react-native';
import { SplitDialog } from '@/components/settings-sheets';
import { OutlineButton, Page, PrimaryButton, TopBar } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { discard, setSplit, splitByKeyword, transcribe } from '@/lib/notes-service';
import { getSettings } from '@/lib/settings';
import { fonts, lh, makeStyles } from '@/theme';

function Dot({ delay }: { delay: number }) {
  const st = useSt();
  const [v] = useState(() => new Animated.Value(0.35));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(v, {
          toValue: 1,
          duration: 350,
          useNativeDriver: true,
        }),
        Animated.timing(v, {
          toValue: 0.35,
          duration: 350,
          useNativeDriver: true,
        }),
        Animated.delay(400 - delay),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v, delay]);
  return <Animated.View style={[st.dot, { opacity: v }]} />;
}

export default function Transcribing() {
  const st = useSt();
  const { noteId } = useLocalSearchParams<{ noteId: string }>();
  const [failed, setFailed] = useState(false);
  const [askSplit, setAskSplit] = useState<string[] | null>(null); // first time a keyword split could happen

  const review = () => router.replace({ pathname: '/new-note', params: { noteId } });
  const goSplit = (parts: string[]) => {
    setSplit(noteId, parts, 'keyword');
    router.replace({ pathname: '/split', params: { noteId } });
  };

  const run = useCallback(() => {
    transcribe(noteId).then(
      (note) => {
        const parts = splitByKeyword(note.body);
        const s = getSettings();
        if (parts.length < 2 || (s.splitAsked && !s.splitKeyword)) return review();
        if (!s.splitAsked) return setAskSplit(parts);
        goSplit(parts);
      },
      (e) => {
        // No internet: the note is safe, the offline queue finishes it later.
        if (e instanceof ApiError && (e.code === 'network' || e.code === 'timeout')) {
          router.replace({ pathname: '/saved-offline', params: { noteId } });
        } else {
          setFailed(true);
        }
      },
    );
  }, [noteId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(run, [run]);

  if (failed) {
    return (
      <Page
        header={<TopBar title="Transcribing" back="/" />}
        actions={
          <>
            <View style={{ flexDirection: 'row' }}>
              <PrimaryButton
                label="Try again"
                onPress={() => {
                  setFailed(false);
                  run();
                }}
              />
            </View>
            <OutlineButton
              label="Type it instead"
              onPress={async () => {
                await discard(noteId); // otherwise the queue would transcribe it later and overwrite the typed text
                router.replace({
                  pathname: '/new-note',
                  params: { mode: 'typed' },
                });
              }}
            />
          </>
        }
      >
        <View style={st.center}>
          <Text style={st.title}>We couldn’t turn this into text.</Text>
          <Text style={st.sub}>Your recording is saved. Try again, or type the note instead.</Text>
        </View>
      </Page>
    );
  }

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
      {askSplit ? <SplitDialog onDone={({ keyword }) => (keyword ? goSplit(askSplit) : review())} /> : null}
    </Page>
  );
}

const useSt = makeStyles((colors) => ({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 60,
  },
  title: {
    fontFamily: fonts.medium,
    fontSize: 27,
    lineHeight: lh(27),
    color: colors.text,
    textAlign: 'center',
  },
  halo: {
    marginTop: 46,
    width: 228,
    height: 228,
    borderRadius: 114,
    backgroundColor: colors.halo,
    alignItems: 'center',
    justifyContent: 'center',
  },
  surface: {
    width: 184,
    height: 184,
    borderRadius: 92,
    backgroundColor: colors.chip,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  dot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: colors.secondary,
  },
  state: {
    fontFamily: fonts.medium,
    fontSize: 18,
    color: colors.text,
    marginTop: 20,
  },
  sub: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.secondary,
    marginTop: 4,
    textAlign: 'center',
  },
}));
