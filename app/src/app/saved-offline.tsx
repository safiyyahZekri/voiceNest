// Figma 14 · Saved offline
import { router } from 'expo-router';
import { StatusScreen } from '@/components/status-screen';

export default function SavedOffline() {
  return (
    <StatusScreen
      bar="Saved offline"
      icon="cloud-off"
      title="Your recording is safe"
      body="You’re offline. We kept the audio on your phone and will turn it into text when you’re back online."
      primary={{ label: 'Back to voiceNest', onPress: () => router.navigate('/') }}
    />
  );
}
