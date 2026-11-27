// Figma 13 · Mic not allowed
import { router } from 'expo-router';
import { Linking } from 'react-native';
import { StatusScreen } from '@/components/status-screen';
import { setDraft } from '@/data/store';

export default function MicError() {
  return (
    <StatusScreen
      bar="Microphone"
      icon="mic-off"
      title="We can’t hear you yet"
      body="voiceNest needs microphone access to record. You can turn it on in Settings, or type your note instead."
      primary={{ label: 'Open Settings', onPress: () => Linking.openSettings() }}
      secondary={{
        label: 'Write a note instead',
        onPress: () => {
          setDraft({ title: '', body: '', fromVoice: false });
          router.replace('/new-note?mode=typed');
        },
      }}
    />
  );
}
