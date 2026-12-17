// Figma 02 · Recording  /  10 · Add recording to a saved note (?append=<noteId>). Owner: Person C.
//
// Starts the mic as soon as the screen opens (permission denied → /mic-error). Bars follow the voice
// level. Pause / Resume keeps one recording; while paused the bars go flat and the timer stops.
// Recording stops by itself after MAX_RECORDING_SECONDS of recorded time (pauses don't count).
// Finish works from paused too.
// Discard (trash, Figma 02c/02e/02f): no "are you sure?" — the recording stops at once, the screen goes
// back to "Tap to record", and a toast offers Undo for 10 s. The file is deleted only when the toast
// runs out (or a new recording starts). Undo brings the recording back so it can still be saved.
// - New note: the audio is saved as a 'pending' note FIRST (captureVoice), then → /transcribing.
//   "Save offline" skips transcription for now → /saved-offline.
//   From a category page (?categoryId=) or Favourites (?favorite=1) the note starts there / starred.
// - Append mode: transcribes right away and adds the text to the end of that note, then goes back.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Feather } from '@expo/vector-icons';
import { Pressable, Text, View } from 'react-native';
import { IconSquare, OutlineButton, Page, PrimaryButton, Toast, TopBar } from '@/components/ui';
import { deleteAudio } from '@/lib/audio-files';
import { MAX_RECORDING_SECONDS } from '@/lib/config';
import { appendRecording, captureVoice } from '@/lib/notes-service';
import { useVoiceRecorder } from '@/lib/use-voice-recorder';
import { fonts, lh, makeStyles, useTheme } from '@/theme';

const BAR_HEIGHTS = [18, 34, 54, 74, 48, 28, 42, 20];
const BAR_WEIGHTS = [0.6, 0.9, 1.1, 1.3, 1.0, 0.8, 1.05, 0.7]; // so the bars don't move in lockstep

/** idle = discarded, waiting for a tap; kept = stopped but brought back by Undo (can only be saved). */
type Phase = 'starting' | 'recording' | 'idle' | 'kept' | 'saving' | 'appendFailed';

export default function Recording() {
  const st = useSt();
  const colors = useTheme();
  const { append, categoryId, favorite } = useLocalSearchParams<{
    append?: string;
    categoryId?: string;
    favorite?: string;
  }>();
  const mic = useVoiceRecorder();
  const [phase, setPhase] = useState<Phase>('starting');
  const [appendUri, setAppendUri] = useState<string | null>(null);
  const busy = useRef(false); // blocks a double tap from saving twice
  const [discarded, setDiscarded] = useState<{
    uri: string;
    seconds: number;
  } | null>(null); // waiting for Undo
  const [kept, setKept] = useState<{ uri: string; seconds: number } | null>(null); // brought back by Undo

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
    const uri = phase === 'kept' && kept ? kept.uri : await mic.stop();
    if (!uri) return router.back();
    if (append) return appendTo(append, uri);
    setPhase('saving');
    const note = await captureVoice(uri, {
      categoryId,
      isFavorite: favorite === '1',
    }); // saved before any network call
    router.replace({
      pathname: offline ? '/saved-offline' : '/transcribing',
      params: { noteId: note.id },
    });
  };

  /** Asks for the mic (first time) and starts a new recording. */
  const begin = () =>
    mic
      .start()
      .then((r) => {
        if (r === 'denied') return router.replace('/mic-error');
        setPhase('recording');
      })
      .catch(() => router.replace('/mic-error'));

  // Start once on open.
  useEffect(() => {
    begin();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Stop on its own when the recorded time (pauses don't count) reaches the limit.
  useEffect(() => {
    if (phase !== 'recording') return;
    const limit = setInterval(() => {
      if (mic.recordedSeconds() >= MAX_RECORDING_SECONDS) {
        clearInterval(limit);
        finish();
      }
    }, 250);
    return () => clearInterval(limit);
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Trash: stop and keep the file for 10 s in case of Undo. */
  const discard = async () => {
    if (phase === 'kept' && kept) {
      setDiscarded(kept);
      setKept(null);
      setPhase('idle');
      return;
    }
    if (phase !== 'recording') return;
    const seconds = mic.seconds;
    const uri = await mic.stop();
    setPhase('idle');
    if (uri) setDiscarded({ uri, seconds });
  };

  const undo = () => {
    if (!discarded) return;
    setKept(discarded);
    setDiscarded(null);
    setPhase('kept');
  };

  /** The toast ran out (or a new recording replaced it): now the file really goes. */
  const forget = () => {
    if (discarded) deleteAudio(discarded.uri);
    setDiscarded(null);
  };

  const tapMic = () => {
    if (phase === 'idle') {
      forget();
      setPhase('starting');
      begin();
    } else if (phase === 'recording' || phase === 'kept') finish();
  };

  // Leaving the screen while Undo is still offered: the recording was discarded, so delete it.
  const pendingDelete = useRef<string | null>(null);
  useEffect(() => {
    pendingDelete.current = discarded?.uri ?? null;
  }, [discarded]);
  useEffect(() => () => void (pendingDelete.current && deleteAudio(pendingDelete.current)), []);

  const shown = phase === 'kept' && kept ? kept.seconds : phase === 'idle' ? 0 : mic.seconds;
  const mmss = `${String(Math.floor(shown / 60)).padStart(2, '0')}:${String(shown % 60).padStart(2, '0')}`;
  const live = phase === 'recording';
  const canSave = live || phase === 'kept';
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

  const idle = phase === 'idle';
  return (
    <View style={{ flex: 1 }}>
      <Page
        header={<TopBar title={append ? 'Add to note' : 'Recording'} />}
        actions={
          <>
            <View style={st.buttons}>
              {idle ? null : <IconSquare icon="trash-2" label="Discard recording" onPress={discard} />}
              {phase === 'kept' || idle ? null : (
                <View style={{ flex: 1 }}>
                  <OutlineButton label={paused ? 'Resume' : 'Pause'} onPress={togglePause} />
                </View>
              )}
              {idle ? (
                <PrimaryButton label="Start recording" onPress={tapMic} style={{ flex: 1 }} />
              ) : (
                <PrimaryButton
                  label={phase === 'saving' ? 'Saving…' : 'Finish recording'}
                  onPress={() => canSave && finish()}
                  style={{ flex: 2 }}
                />
              )}
            </View>
            <View style={st.links}>
              <Pressable onPress={() => router.replace('/mic-error')} hitSlop={8}>
                <Text style={st.link}>Mic not working?</Text>
              </Pressable>
              {append || idle ? null : (
                <Pressable onPress={() => canSave && finish(true)} hitSlop={8}>
                  <Text style={st.link}>Save offline</Text>
                </Pressable>
              )}
            </View>
          </>
        }
      >
        <View style={st.center}>
          <Text style={st.title}>A little space to think.</Text>
          <Pressable onPress={tapMic} style={st.halo} accessibilityLabel={idle ? 'Start recording' : 'Finish recording'}>
            <View style={st.ring}>
              <View style={st.button}>
                {idle ? (
                  <Feather name="mic" size={56} color={colors.card} />
                ) : (
                  BAR_HEIGHTS.map((h, i) => (
                    <View
                      key={i}
                      style={[
                        st.bar,
                        {
                          height: live ? h * (0.25 + 0.75 * Math.min(1, mic.level * BAR_WEIGHTS[i])) : h * 0.25,
                        },
                      ]}
                    />
                  ))
                )}
              </View>
            </View>
          </Pressable>
          <Text style={st.state}>
            {phase === 'starting'
              ? 'Starting…'
              : phase === 'saving'
                ? 'Saving…'
                : idle
                  ? 'Tap to record'
                  : phase === 'kept'
                    ? 'Recording kept'
                    : paused
                      ? 'Paused'
                      : 'Recording…'}
          </Text>
          {idle ? (
            <Text style={st.hint}>Recording discarded. Tap the button to start again.</Text>
          ) : (
            <Text style={[st.time, live && mic.secondsLeft <= 10 && { color: colors.accent }]}>
              {live && mic.secondsLeft <= 10 ? `${mmss} · ${mic.secondsLeft} s left` : mmss}
            </Text>
          )}
        </View>
      </Page>
      {discarded ? (
        <Toast text="Recording discarded" icon="trash-2" action="Undo" onAction={undo} seconds={10} onTimeout={forget} />
      ) : null}
    </View>
  );
}

const useSt = makeStyles((colors) => ({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  title: {
    fontFamily: fonts.medium,
    fontSize: 27,
    lineHeight: lh(27),
    color: colors.text,
    textAlign: 'center',
  },
  body: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: lh(14),
    color: colors.secondary,
    marginTop: 8,
    textAlign: 'center',
  },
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
  ring: {
    width: 208,
    height: 208,
    borderRadius: 104,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
  state: {
    fontFamily: fonts.medium,
    fontSize: 19,
    color: colors.text,
    marginTop: 20,
  },
  time: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.secondary,
    marginTop: 4,
  },
  hint: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: lh(13),
    color: colors.secondary,
    marginTop: 6,
    textAlign: 'center',
    maxWidth: 260,
  },
  buttons: { flexDirection: 'row', gap: 10 },
  links: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  link: { fontFamily: fonts.regular, fontSize: 12, color: colors.secondary },
}));
