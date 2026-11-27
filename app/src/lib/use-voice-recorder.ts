// Microphone recording with expo-audio. Owner: Person C.
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
  type RecordingOptions,
} from 'expo-audio';
import { useCallback } from 'react';
import { MAX_RECORDING_SECONDS } from './config';

const OPTIONS: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY, // .m4a (AAC) on Android and iOS
  numberOfChannels: 1, // speech: mono is enough and halves the upload
  bitRate: 64000,
  isMeteringEnabled: true, // live level for the bars
  // 'document', not the default 'cache': a note saved offline keeps its audio until it's transcribed.
  directory: 'document',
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

  /** Asks for the mic if needed, then starts. Returns 'denied' if the user refused. */
  const start = useCallback(async (): Promise<StartResult> => {
    const permission = await requestRecordingPermissionsAsync();
    if (!permission.granted) return 'denied';
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    return 'recording';
  }, [recorder]);

  /** Stops and returns the file uri (null if nothing was recorded). */
  const stop = useCallback(async (): Promise<string | null> => {
    if (recorder.isRecording) await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false });
    return recorder.uri;
  }, [recorder]);

  const seconds = Math.floor(state.durationMillis / 1000);
  return {
    start,
    stop,
    isRecording: state.isRecording,
    seconds,
    secondsLeft: Math.max(0, MAX_RECORDING_SECONDS - seconds),
    /** 0 (silence) to 1 (loud). Metering is in dB, roughly -60 (quiet) to 0 (max). */
    level: state.metering === undefined ? 0 : Math.min(1, Math.max(0, (state.metering + 60) / 60)),
  };
}
