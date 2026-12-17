// Microphone recording with expo-audio: start, pause / resume, stop, live level. Owner: Person C.
// Pause keeps the same file: on Android, record() after pause() resumes it (expo-audio 58).
// Web (iPhone home-screen app): records with the browser's MediaRecorder, mp4 on Safari.
// `seconds` is recorded time only (it doesn't grow while paused), so the 60 s limit counts speech, not waiting.
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
  type RecordingOptions,
} from 'expo-audio';
import { useCallback, useState } from 'react';
import { Platform } from 'react-native';
import { MAX_RECORDING_SECONDS } from './config';

/** Web: Safari (every iPhone browser) records AAC in mp4, the same audio as our m4a, so the server's
 *  ffmpeg step works unchanged. Other browsers fall back to webm (ffmpeg reads that too). */
function webMimeType(): string {
  const canAsk = typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function';
  return canAsk && MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : 'audio/webm';
}

const OPTIONS: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY, // .m4a (AAC) on Android and iOS
  numberOfChannels: 1, // speech: mono is enough and halves the upload
  bitRate: 64000,
  isMeteringEnabled: true, // live level for the bars
  // 'document', not the default 'cache': a note saved offline keeps its audio until it's transcribed.
  directory: 'document',
  web: { mimeType: Platform.OS === 'web' ? webMimeType() : 'audio/webm', bitsPerSecond: 64000 },
};

export type StartResult = 'recording' | 'denied';

/** Shows the system mic prompt (only the first time; later it just returns the saved answer). */
export async function requestMicPermission(): Promise<boolean> {
  try {
    return (await requestRecordingPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

export function useVoiceRecorder() {
  const recorder = useAudioRecorder(OPTIONS);
  const state = useAudioRecorderState(recorder, 100);
  const [isPaused, setPaused] = useState(false);

  /** Asks for the mic if needed, then starts. Returns 'denied' if the user refused. */
  const start = useCallback(async (): Promise<StartResult> => {
    const permission = await requestRecordingPermissionsAsync();
    if (!permission.granted) return 'denied';
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    setPaused(false);
    return 'recording';
  }, [recorder]);

  const pause = useCallback(() => {
    if (!recorder.isRecording) return;
    recorder.pause();
    setPaused(true);
  }, [recorder]);

  /** Continues into the same file. */
  const resume = useCallback(() => {
    if (recorder.isRecording) return;
    recorder.record();
    setPaused(false);
  }, [recorder]);

  /** Stops (also from paused) and returns the file uri (null if nothing was recorded). */
  const stop = useCallback(async (): Promise<string | null> => {
    try {
      await recorder.stop(); // works from recording or paused
    } catch {
      // already stopped: the file is still there
    }
    setPaused(false);
    await setAudioModeAsync({ allowsRecording: false });
    return recorder.uri;
  }, [recorder]);

  /** Recorded seconds right now, read from the recorder itself (for timers outside render). */
  const recordedSeconds = useCallback(() => recorder.currentTime, [recorder]);

  const seconds = Math.floor(state.durationMillis / 1000);
  return {
    start,
    pause,
    resume,
    stop,
    recordedSeconds,
    isRecording: state.isRecording,
    isPaused,
    seconds,
    secondsLeft: Math.max(0, MAX_RECORDING_SECONDS - seconds),
    /** 0 (silence) to 1 (loud). Metering is in dB, roughly -60 (quiet) to 0 (max). Flat while paused. */
    level: isPaused || state.metering === undefined ? 0 : Math.min(1, Math.max(0, (state.metering + 60) / 60)),
  };
}
