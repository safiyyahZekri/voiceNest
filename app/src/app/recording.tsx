// Figma 02 · Recording  /  10 · Add recording to a saved note (?append=<noteId>). Owner: Person C.
//
// Starts the mic as soon as the screen opens (permission denied → /mic-error). Bars follow the voice
// level. Pause / Resume keeps one recording; while paused the bars go flat and the timer stops.
// Recording stops by itself after MAX_RECORDING_SECONDS of recorded time (pauses don't count).
// Finish works from paused too.
// - New note: the audio is saved as a 'pending' note FIRST (captureVoice), then → /transcribing.
//   "Save offline" skips transcription for now → /saved-offline.
// - Append mode: transcribes right away and adds the text to the end of that note, then goes back.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { OutlineButton, Page, PrimaryButton, TopBar } from '@/components/ui';
import { deleteAudio } from '@/lib/audio-files';
import { MAX_RECORDING_SECONDS } from '@/lib/config';
import { appendRecording, captureVoice } from '@/lib/notes-service';
import { useVoiceRecorder } from '@/lib/use-voice-recorder';
import { fonts, lh, makeStyles, useTheme } from '@/theme';

const BAR_HEIGHTS = [18, 34, 54, 74, 48, 28, 42, 20];
const BAR_WEIGHTS = [0.6, 0.9, 1.1, 1.3, 1.0, 0.8, 1.05, 0.7]; // so the bars don't move in lockstep

type Phase = 'starting' | 'recording' | 'saving' | 'appendFailed';

export default function Recording() {
  const st = useSt();
  const colors = useTheme();
  const { append } = useLocalSearchParams<{ append?: string }>();
  const mic = useVoiceRecorder();
  const [phase, setPhase] = useState<Phase>('starting');
  const [appendUri, setAppendUri] = useState<string | null>(null);
  const busy = useRef(false); // blocks a double tap from saving twice

  const appendTo = async (noteId: string, uri: string) => {
    setPhase('saving');
    try {
      await appendRecording(noteId, uri);
      router.back();
    } catch {
      setAppendUri(uri);
      setPhase('appendFailed');
    }
  };

  /** offline = the user chose "Save offline": keep the recording, transcribe later. */
  const finish = async (offline = false) => {
    if (busy.current) return;
    busy.current = true;
    const uri = await mic.stop();
    if (!uri) return router.back();
    if (append) return appendTo(append, uri);
    setPhase('saving');
    const note = await captureVoice(uri); // saved before any network call
    router.replace({ pathname: offline ? '/saved-offline' : '/transcribing', params: { noteId: note.id } });
  };

  // Start once on open; stop on its own when the recorded time (pauses don't count) reaches the limit.
  useEffect(() => {
    let alive = true;
    let limit: ReturnType<typeof setInterval> | undefined;
    mic
      .start()
      .then((r) => {
        if (!alive) return;
        if (r === 'denied') return router.replace('/mic-error');
        setPhase('recording');
        limit = setInterval(() => {
          if (mic.recordedSeconds() >= MAX_RECORDING_SECONDS) {
            clearInterval(limit);
            finish();
          }
        }, 250);
      })
      .catch(() => alive && router.replace('/mic-error'));
    return () => {
      alive = false;
      clearInterval(limit);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const mmss = `${String(Math.floor(mic.seconds / 60)).padStart(2, '0')}:${String(mic.seconds % 60).padStart(2, '0')}`;
  const live = phase === 'recording';
  const paused = live && mic.isPaused;
  const togglePause = () => {
    if (!live) return;
    if (mic.isPaused) mic.resume();
    else mic.pause();
  };

  if (phase === 'appendFailed' && append && appendUri) {
    return (
      <Page
        header={<TopBar title="Add to note" />}
        actions={
          <>
            <View style={{ flexDirection: 'row' }}>
              <PrimaryButton label="Try again" onPress={() => appendTo(append, appendUri)} />
            </View>
            <OutlineButton
              label="Type it instead"
              onPress={() => {
                deleteAudio(appendUri);
                router.back();
              }}
            />
          </>
        }
      >
        <View style={st.center}>
          <Text style={st.title}>We couldn’t turn this into text.</Text>
          <Text style={st.body}>Check your internet and try again, or go back and type it.</Text>
        </View>
      </Page>
    );
  }

  return (
    <Page
      header={<TopBar title={append ? 'Add to note' : 'Recording'} />}
      actions={
        <>
          <View style={st.buttons}>
            <View style={{ flex: 1 }}>
              <OutlineButton label={paused ? 'Resume' : 'Pause'} onPress={togglePause} />
            </View>
            <PrimaryButton
              label={phase === 'saving' ? 'Saving…' : 'Finish recording'}
              onPress={() => live && finish()}
              style={{ flex: 2 }}
            />
          </View>
          <View style={st.links}>
            <Pressable onPress={() => router.replace('/mic-error')} hitSlop={8}>
              <Text style={st.link}>Mic not working?</Text>
            </Pressable>
            {append ? null : (
              <Pressable onPress={() => live && finish(true)} hitSlop={8}>
                <Text style={st.link}>Save offline</Text>
              </Pressable>
            )}
          </View>
        </>
      }
    >
      <View style={st.center}>
        <Text style={st.title}>A little space to think.</Text>
        <Pressable onPress={() => live && finish()} style={st.halo} accessibilityLabel="Finish recording">
          <View style={st.ring}>
            <View style={st.button}>
              {BAR_HEIGHTS.map((h, i) => (
                <View
                  key={i}
                  style={[st.bar, { height: live ? h * (0.25 + 0.75 * Math.min(1, mic.level * BAR_WEIGHTS[i])) : h * 0.25 }]}
                />
              ))}
            </View>
          </View>
        </Pressable>
        <Text style={st.state}>
          {phase === 'starting' ? 'Starting…' : phase === 'saving' ? 'Saving…' : paused ? 'Paused' : 'Recording…'}
        </Text>
        <Text style={[st.time, live && mic.secondsLeft <= 10 && { color: colors.accent }]}>
          {live && mic.secondsLeft <= 10 ? `${mmss} · ${mic.secondsLeft} s left` : mmss}
        </Text>
      </View>
    </Page>
  );
}

const useSt = makeStyles((colors) => ({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: fonts.medium, fontSize: 27, lineHeight: lh(27), color: colors.text, textAlign: 'center' },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: lh(14), color: colors.secondary, marginTop: 8, textAlign: 'center' },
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
  buttons: { flexDirection: 'row', gap: 10 },
  links: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  link: { fontFamily: fonts.regular, fontSize: 12, color: colors.secondary },
}));
