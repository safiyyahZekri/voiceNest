// Edit a saved note, including adding to it by voice.
import { useLocalSearchParams } from 'expo-router';
import { Go, Screen } from '@/components/screen';

export default function Note() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <Screen title={`Note ${id}`} note="Edit the text, change category or reminder, add a recording.">
      <Go to="/recording" label="Add recording" />
      <Go to="/categories" label="Done" secondary />
    </Screen>
  );
}
